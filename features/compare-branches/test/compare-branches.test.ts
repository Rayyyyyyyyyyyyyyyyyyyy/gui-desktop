import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo, startServer, callOp } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { Commit, FileDiff } from '../../../git.ts';

let srv: RunningServer, repo: string;
before(async () => {
  srv = await startServer();
  // main: M1, M2 (adds m.txt). feature from M1: F1 (adds f.txt), F2. m.txt is edited in the working tree.
  repo = tempRepo(({ git, write }) => {
    write('a.txt', 'a\n'); git('add', '.'); git('commit', '-q', '-m', 'M1');
    git('switch', '-q', '-c', 'feature');
    write('f.txt', 'f\n'); git('add', '.'); git('commit', '-q', '-m', 'F1');
    write('f.txt', 'f\nf2\n'); git('commit', '-q', '-am', 'F2');
    git('switch', '-q', 'main');
    write('m.txt', 'm\n'); git('add', '.'); git('commit', '-q', '-m', 'M2');
    write('m.txt', 'm\nlocal\n');
  });
});
after(() => srv.close());

test('compareBranchesCommits lists the commits only on one side, newest first', async () => {
  const { status, body } = await callOp<Commit[]>('compareBranchesCommits', { repo, from: 'main', to: 'feature' });
  assert.equal(status, 200);
  assert.deepEqual(body.map((c) => c.subject), ['F2', 'F1']);
  assert.deepEqual((await callOp<Commit[]>('compareBranchesCommits', { repo, from: 'feature', to: 'main' })).body.map((c) => c.subject), ['M2']);
});

test('compareBranchesFiles compares two tips, or a ref with the working tree', async () => {
  assert.deepEqual((await callOp('compareBranchesFiles', { repo, from: 'main', to: 'feature' })).body, [{ path: 'f.txt', kind: 'A' }, { path: 'm.txt', kind: 'D' }]);
  assert.deepEqual((await callOp('compareBranchesFiles', { repo, from: 'feature' })).body, [{ path: 'f.txt', kind: 'D' }, { path: 'm.txt', kind: 'A' }]);
});

test('compareBranchesDiff shows one file between tips or against the working tree', async () => {
  const tips = (await callOp<FileDiff>('compareBranchesDiff', { repo, from: 'main', to: 'feature', path: 'f.txt' })).body;
  assert.deepEqual(tips.hunks, ['@@ -0,0 +1,2 @@\n+f\n+f2\n']);
  const local = (await callOp<FileDiff>('compareBranchesDiff', { repo, from: 'feature', path: 'm.txt' })).body;
  assert.deepEqual(local.hunks, ['@@ -0,0 +1,2 @@\n+m\n+local\n']);
});

test('compare ops validate refs and paths', async () => {
  assert.deepEqual(await callOp('compareBranchesCommits', { repo, from: 'main', to: '--all' }), { status: 400, body: { error: 'invalid ref: --all' } });
  assert.deepEqual(await callOp('compareBranchesFiles', { repo, from: '' }), { status: 400, body: { error: 'invalid ref: ' } });
  const nope = await callOp<{ error: string }>('compareBranchesFiles', { repo, from: 'nope' });
  assert.equal(nope.status, 400);
  assert.match(nope.body.error, /nope/);
  assert.deepEqual(await callOp('compareBranchesDiff', { repo, from: 'main', path: '../x' }), { status: 400, body: { error: 'invalid path: ../x' } });
});
