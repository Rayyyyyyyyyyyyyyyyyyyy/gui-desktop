import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const temp = (p: string) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));
const commit = (repo: string, msg: string, file = msg, text = `${msg}\n`) => { fs.writeFileSync(path.join(repo, file), text); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', msg); };
const rev = (repo: string, r = 'HEAD') => git(repo, 'rev-parse', r).trim();
const subjects = (repo: string, n: number) => git(repo, 'log', '--format=%s', `-${n}`).trim().split('\n');
const exists = (repo: string, name: string) => fs.existsSync(path.join(repo, '.git', name));
const ok = { status: 200, body: {} };

// A local bare remote and a clone of it whose main tracks origin/main at commit `base` (f = 1). Nothing talks to a real remote.
function cloned() {
  const remote = temp('gui-bare-');
  git(remote, 'init', '-q', '--bare', '-b', 'main');
  tempRepo(({ git: g, write }) => { write('f', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'base'); g('push', '-q', remote, 'main'); });
  const clone = () => { const dir = temp('gui-clone-'); git(dir, 'clone', '-q', remote, '.'); return dir; };
  const repo = clone();
  // pushes a commit to origin/main from another clone
  const upstream = (msg: string, file?: string, text?: string) => { const other = clone(); commit(other, msg, file, text); git(other, 'push', '-q'); };
  return { repo, upstream };
}

test('dialogPull: --ff-only fast-forwards, refuses diverged branches, --rebase replays, a conflict leaves MERGE_HEAD', async () => {
  let { repo, upstream } = cloned();
  upstream('R');
  assert.deepEqual(await callOp('dialogPull', { repo, remote: 'origin', branch: 'main', mode: 'ff-only' }), ok);
  assert.equal(rev(repo), rev(repo, 'origin/main'));
  assert.equal(subjects(repo, 1)[0], 'R');

  ({ repo, upstream } = cloned());
  upstream('R');
  commit(repo, 'L');
  const head = rev(repo);
  const res = await callOp<{ error: string }>('dialogPull', { repo, remote: 'origin', branch: 'main', mode: 'ff-only' });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /fatal: Not possible to fast-forward, aborting\./);
  assert.equal(rev(repo), head);

  assert.deepEqual(await callOp('dialogPull', { repo, remote: 'origin', branch: 'main', mode: 'rebase' }), ok);
  assert.deepEqual(subjects(repo, 2), ['L', 'R']);
  assert.equal(git(repo, 'rev-list', '--merges', 'HEAD').trim(), '');

  ({ repo, upstream } = cloned());
  upstream('R', 'f', '2\n');
  commit(repo, 'L', 'f', '3\n');
  const conflict = await callOp<{ error: string }>('dialogPull', { repo, remote: 'origin', branch: 'main' });
  assert.equal(conflict.status, 400);
  assert.match(conflict.body.error, /CONFLICT \(content\): Merge conflict in f/);
  assert.ok(exists(repo, 'MERGE_HEAD'));
});

test('dialogPull validates mode, branch and remote before fetching', async () => {
  const { repo, upstream } = cloned();
  upstream('R');
  const before = rev(repo, 'origin/main');
  assert.deepEqual(await callOp('dialogPull', { repo, remote: 'origin', branch: '' }), { status: 400, body: { error: 'Specify branch' } });
  assert.deepEqual(await callOp('dialogPull', { repo, remote: '--upload-pack=x', branch: 'main' }), { status: 400, body: { error: 'invalid ref: --upload-pack=x' } });
  assert.deepEqual(await callOp('dialogPull', { repo, remote: '/tmp/elsewhere.git', branch: 'main' }), { status: 400, body: { error: 'unknown remote: /tmp/elsewhere.git' } });
  assert.deepEqual(await callOp('dialogPull', { repo, remote: 'origin', branch: 'main', mode: 'octopus' }), { status: 400, body: { error: 'invalid pull mode: octopus' } });
  assert.equal(rev(repo, 'origin/main'), before);
});

function sided(sideText = 's\n', mainText?: string) {
  return tempRepo(({ git: g, write }) => {
    write('f', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'base');
    g('switch', '-q', '-c', 'side'); write('f', sideText); g('commit', '-q', '-am', 'side work');
    g('switch', '-q', 'main');
    if (mainText) { write('f', mainText); g('commit', '-q', '-am', 'main work'); }
  });
}

test('dialogMerge: --no-ff with a message, --squash, conflict, unknown branch, validation', async () => {
  let repo = sided();
  assert.deepEqual(await callOp('dialogMerge', { repo, name: 'side', mode: 'no-ff', message: 'Merge side' }), ok);
  assert.equal(git(repo, 'log', '-1', '--format=%P').trim().split(' ').length, 2);
  assert.equal(subjects(repo, 1)[0], 'Merge side');

  repo = sided();
  const head = rev(repo);
  assert.deepEqual(await callOp('dialogMerge', { repo, name: 'side', mode: 'squash', message: '' }), ok);
  assert.equal(rev(repo), head);
  assert.equal(git(repo, 'status', '--porcelain').trim(), 'M  f');
  assert.ok(!exists(repo, 'MERGE_HEAD'));

  repo = sided('s\n', 'm\n');
  const conflict = await callOp<{ error: string }>('dialogMerge', { repo, name: 'side' });
  assert.equal(conflict.status, 400);
  assert.match(conflict.body.error, /CONFLICT \(content\): Merge conflict in f/);
  assert.ok(exists(repo, 'MERGE_HEAD'));

  repo = sided();
  const nope = await callOp<{ error: string }>('dialogMerge', { repo, name: 'nope' });
  assert.equal(nope.status, 400);
  assert.match(nope.body.error, /merge: nope - not something we can merge/);
  assert.deepEqual(await callOp('dialogMerge', { repo, name: '--orphan' }), { status: 400, body: { error: 'invalid ref: --orphan' } });
  assert.deepEqual(await callOp('dialogMerge', { repo, name: 'side', mode: 'octopus' }), { status: 400, body: { error: 'invalid merge mode: octopus' } });
  assert.deepEqual(await callOp('dialogMerge', { repo, name: '' }), { status: 400, body: { error: 'Specify branch' } });
  assert.deepEqual(await callOp('dialogMerge', { repo, name: 'side', message: 7 }), { status: 400, body: { error: 'invalid message' } });
});

test('core rebase: the current branch, and another branch onto main', async () => {
  let repo = sided('s\n', undefined);
  commit(repo, 'main work', 'g');
  git(repo, 'switch', '-q', 'side');
  assert.deepEqual(await callOp('rebase', { repo, onto: 'main' }), ok);
  git(repo, 'merge-base', '--is-ancestor', 'main', 'side');

  repo = sided();
  commit(repo, 'main work', 'g');
  assert.deepEqual(await callOp('rebase', { repo, onto: 'main', branch: 'side' }), ok);
  assert.equal(git(repo, 'branch', '--show-current').trim(), 'side');
  git(repo, 'merge-base', '--is-ancestor', 'main', 'side');
});

test('dialogReset: mixed to HEAD~1, hard, unknown commit, mode validation', async () => {
  const repo = tempRepo(({ write, git: g }) => { write('a.txt', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'one'); write('a.txt', 'b\n'); g('commit', '-q', '-am', 'two'); });
  const parent = rev(repo, 'HEAD~1');
  assert.deepEqual(await callOp('dialogReset', { repo, ref: 'HEAD~1', mode: 'mixed' }), ok);
  assert.equal(rev(repo), parent);
  assert.equal(git(repo, 'status', '--porcelain').trim(), 'M a.txt');

  assert.deepEqual(await callOp('dialogReset', { repo, ref: 'HEAD', mode: 'hard' }), ok);
  assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'a\n');

  const bad = { status: 400, body: { error: 'The specified commit expression did not pass validation.' } };
  assert.deepEqual(await callOp('dialogReset', { repo, ref: 'nope', mode: 'mixed' }), bad);
  // a tree is not a commit
  assert.deepEqual(await callOp('dialogReset', { repo, ref: 'HEAD^{tree}', mode: 'mixed' }), bad);
  assert.deepEqual(await callOp('dialogReset', { repo, ref: '--hard', mode: 'mixed' }), { status: 400, body: { error: 'invalid ref: --hard' } });
  assert.deepEqual(await callOp('dialogReset', { repo, ref: 'HEAD', mode: 'merge' }), { status: 400, body: { error: 'invalid reset mode: merge' } });
  assert.equal(rev(repo), parent);
});
