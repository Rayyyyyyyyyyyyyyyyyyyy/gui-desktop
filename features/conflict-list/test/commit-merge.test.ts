import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import { mergeConflict, cherryPickConflict } from './repos.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const mergeHead = (repo: string) => fs.existsSync(path.join(repo, '.git', 'MERGE_HEAD'));
const IN_PROGRESS = { status: 400, body: { error: 'merge/rebase in progress: finish it in the terminal' } };

test('commit finishes a resolved merge with two parents', async () => {
  const repo = mergeConflict();
  git(repo, 'checkout', '--theirs', '--', 'f.txt');
  git(repo, 'add', '--', 'f.txt');
  assert.deepEqual(await callOp('commit', { repo, message: 'merge other', files: [{ path: 'f.txt' }] }), { status: 200, body: {} });
  const [, second] = git(repo, 'log', '-1', '--format=%P').trim().split(' ');
  assert.equal(second, git(repo, 'rev-parse', 'other').trim());
  assert.equal(mergeHead(repo), false);
  assert.equal(git(repo, 'status', '--porcelain'), '');
  assert.equal(git(repo, 'show', 'HEAD:h.txt'), 'clean\n'); // the cleanly merged file is in the merge commit
});

test('commit accepts an empty selection once the merge is resolved', async () => {
  const repo = mergeConflict();
  git(repo, 'checkout', '--ours', '--', 'f.txt');
  git(repo, 'add', '--', 'f.txt');
  assert.equal((await callOp('commit', { repo, message: 'merge other', files: [] })).status, 200);
  assert.equal(git(repo, 'log', '-1', '--format=%P').trim().split(' ').length, 2);
});

test('commit refuses an unresolved merge, hunks and amend, keeping MERGE_HEAD', async () => {
  const repo = mergeConflict();
  assert.deepEqual(await callOp('commit', { repo, message: 'm', files: [{ path: 'f.txt' }] }), IN_PROGRESS);
  assert.ok(mergeHead(repo));
  git(repo, 'checkout', '--theirs', '--', 'f.txt');
  git(repo, 'add', '--', 'f.txt');
  assert.deepEqual(await callOp('commit', { repo, message: 'm', files: [{ path: 'f.txt', hunks: ['@@ -1 +1 @@\n-base\n+theirs\n'] }] }),
    { status: 400, body: { error: 'partial commit is not possible during a merge' } });
  assert.ok(mergeHead(repo));
  assert.deepEqual(await callOp('commit', { repo, message: 'm', amend: true, files: [] }), { status: 400, body: { error: 'cannot amend during a merge' } });
  assert.ok(mergeHead(repo));
});

test('commit keeps refusing a resolved cherry-pick', async () => {
  const repo = cherryPickConflict();
  git(repo, 'add', '--', 'f.txt');
  assert.deepEqual(await callOp('commit', { repo, message: 'm', files: [{ path: 'f.txt' }] }), IN_PROGRESS);
  assert.ok(fs.existsSync(path.join(repo, '.git', 'CHERRY_PICK_HEAD')));
});
