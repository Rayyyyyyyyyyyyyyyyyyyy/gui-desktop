import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { diverged, mergeConflict, cherryPickConflict, revertConflict, rebaseConflict, fails } from './repos.ts';
import type { RepoState } from '../ui/states.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const state = async (repo: string) => { const r = await callOp<RepoState>('repoState', { repo }); assert.equal(r.status, 200); return r.body; };
const has = (repo: string, p: string) => fs.existsSync(path.resolve(repo, git(repo, 'rev-parse', '--git-path', p).trim()));
const head = (repo: string) => git(repo, 'rev-parse', 'HEAD').trim();

test('repoState: clean, merge, cherry-pick, revert, rebase with stopped commit, detached', async () => {
  assert.deepEqual(await state(diverged()), { op: null });
  assert.deepEqual(await state(mergeConflict()), { op: 'merge', branch: 'main' });
  assert.deepEqual(await state(cherryPickConflict()), { op: 'cherry-pick', branch: 'main' });
  assert.deepEqual(await state(revertConflict()), { op: 'revert', branch: 'main' });
  const rebase = rebaseConflict();
  assert.equal(git(rebase, 'branch', '--show-current'), ''); // HEAD is detached during the rebase
  assert.deepEqual(await state(rebase), { op: 'rebase', branch: 'topic', stopped: { hash: git(rebase, 'rev-parse', '--short', 'topic').trim(), subject: 't1' } });
  const detached = diverged();
  git(detached, 'switch', '-q', '--detach', 'other');
  fails(detached, 'merge', 'main');
  assert.deepEqual(await state(detached), { op: 'merge', branch: git(detached, 'rev-parse', '--short=8', 'HEAD').trim() });
});

test('repoState: a merge in a linked worktree is reported there only', async () => {
  const repo = diverged();
  const wt = `${repo}-wt`;
  git(repo, 'worktree', 'add', '-q', '-b', 'w', wt, 'main');
  fails(wt, 'merge', 'other');
  assert.deepEqual(await state(wt), { op: 'merge', branch: 'w' });
  assert.deepEqual(await state(repo), { op: null });
});

test('repoStateAbort: each operation, validation, and nothing in progress', async () => {
  assert.deepEqual(await callOp('repoStateAbort', { repo: diverged(), op: '--hard' }), { status: 400, body: { error: 'invalid operation: --hard' } });
  assert.deepEqual(await callOp('repoStateAbort', { repo: diverged(), op: 'merge' }), { status: 400, body: { error: 'no merge in progress' } });
  assert.deepEqual(await callOp('repoStateAbort', { repo: mergeConflict(), op: 'rebase' }), { status: 400, body: { error: 'no rebase in progress' } });

  const merge = mergeConflict(), before = head(merge);
  assert.equal((await callOp('repoStateAbort', { repo: merge, op: 'merge' })).status, 200);
  assert.ok(!has(merge, 'MERGE_HEAD'));
  assert.equal(git(merge, 'status', '--porcelain'), '');
  assert.equal(head(merge), before);

  const rebase = rebaseConflict(), topic = git(rebase, 'rev-parse', 'topic').trim();
  assert.equal((await callOp('repoStateAbort', { repo: rebase, op: 'rebase' })).status, 200);
  assert.equal(git(rebase, 'branch', '--show-current'), 'topic\n');
  assert.equal(head(rebase), topic);

  for (const [make, op, file] of [[cherryPickConflict, 'cherry-pick', 'CHERRY_PICK_HEAD'], [revertConflict, 'revert', 'REVERT_HEAD']] as const) {
    const repo = make(), was = head(repo);
    assert.equal((await callOp('repoStateAbort', { repo, op })).status, 200);
    assert.ok(!has(repo, file));
    assert.equal(head(repo), was);
    assert.deepEqual(await state(repo), { op: null });
  }
});

test('repoStateContinue: 400 while unmerged, finishes after git add keeping the message', async () => {
  const repo = rebaseConflict();
  const r = await callOp<{ error: string }>('repoStateContinue', { repo });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /git add/);
  assert.equal((await state(repo)).op, 'rebase');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'resolved\n');
  git(repo, 'add', 'f.txt');
  assert.equal((await callOp('repoStateContinue', { repo })).status, 200);
  assert.deepEqual(await state(repo), { op: null });
  assert.equal(git(repo, 'log', '-1', '--format=%s'), 't1\n');
  assert.equal(git(repo, 'rev-parse', 'HEAD~1').trim(), git(repo, 'rev-parse', 'main').trim());
});

test('repoStateContinue: substitutes the message planned under gui-rebase-messages/', async () => {
  const repo = rebaseConflict();
  const done = fs.readFileSync(path.resolve(repo, git(repo, 'rev-parse', '--git-path', 'rebase-merge/done').trim()), 'utf8');
  const hash = done.trim().split('\n').at(-1)!.split(' ')[1]; // split always returns an element
  const dir = path.resolve(repo, git(repo, 'rev-parse', '--git-path', 'gui-rebase-messages').trim());
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, hash), 'reworded t1\n');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'resolved\n');
  git(repo, 'add', 'f.txt');
  assert.equal((await callOp('repoStateContinue', { repo })).status, 200);
  assert.equal(git(repo, 'log', '-1', '--format=%s'), 'reworded t1\n');
});

test('repoStateSkip drops the stopped commit and finishes', async () => {
  const repo = rebaseConflict();
  assert.equal((await callOp('repoStateSkip', { repo })).status, 200);
  assert.deepEqual(await state(repo), { op: null });
  assert.equal(git(repo, 'branch', '--show-current'), 'topic\n');
  assert.equal(head(repo), git(repo, 'rev-parse', 'main').trim());
});
