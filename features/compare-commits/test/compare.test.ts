import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { Commit, FileDiff } from '../../../git.ts';

let srv: RunningServer, repo: string, c1: string, c3: string;
before(async () => {
  srv = await startServer();
  repo = tempRepo(({ git, write }) => {
    write('a.txt', '1\n'); git('add', '.'); git('commit', '-q', '-m', 'C1');
    write('b.txt', 'b\n'); git('add', '.'); git('commit', '-q', '-m', 'C2');
    write('a.txt', '3\n'); git('commit', '-q', '-am', 'C3');
    write('a.txt', 'L\n'); write('new.txt', 'n\n');
  });
  [c3, , c1] = git(repo, 'rev-list', 'HEAD').trim().split('\n');
});
after(() => srv.close());

test('compareCommitsFiles between two commits, against the working tree, and limited to paths', async () => {
  assert.deepEqual(await callOp('compareCommitsFiles', { repo, from: c1, to: c3 }), { status: 200, body: [{ path: 'a.txt', kind: 'M' }, { path: 'b.txt', kind: 'A' }] });
  assert.deepEqual((await callOp('compareCommitsFiles', { repo, from: c1 })).body, [{ path: 'a.txt', kind: 'M' }, { path: 'b.txt', kind: 'A' }]);
  assert.deepEqual((await callOp('compareCommitsFiles', { repo, from: c1, to: null, paths: ['a.txt'] })).body, [{ path: 'a.txt', kind: 'M' }]);
  assert.deepEqual((await callOp('compareCommitsFiles', { repo, from: 'HEAD', to: 'HEAD' })).body, []);
});

test('compareCommitsDiff of one file', async () => {
  const { status, body } = await callOp<FileDiff>('compareCommitsDiff', { repo, from: c1, to: c3, path: 'a.txt' });
  assert.equal(status, 200);
  assert.equal(body.hunks.length, 1);
  assert.match(body.hunks[0], /^-1\n\+3\n/m);
  assert.match((await callOp<FileDiff>('compareCommitsDiff', { repo, from: c1, path: 'a.txt' })).body.hunks[0], /^-1\n\+L\n/m);
});

test('compareCommitsRevisions lists the commits that touched a file, newest first', async () => {
  const { status, body } = await callOp<Commit[]>('compareCommitsRevisions', { repo, path: 'a.txt' });
  assert.equal(status, 200);
  assert.deepEqual(body.map((r) => [r.hash, r.subject]), [[c3, 'C3'], [c1, 'C1']]);
  assert.equal(typeof body[0].time, 'number');
  assert.ok(body[0].author);
});

test('compare ops validate refs and paths', async () => {
  assert.deepEqual(await callOp('compareCommitsFiles', { repo, from: '-x' }), { status: 400, body: { error: 'invalid ref: -x' } });
  assert.deepEqual(await callOp('compareCommitsDiff', { repo, from: c1, to: '-x', path: 'a.txt' }), { status: 400, body: { error: 'invalid ref: -x' } });
  const { status, body } = await callOp<{ error: string }>('compareCommitsFiles', { repo, from: 'nope' });
  assert.equal(status, 400);
  assert.match(body.error, /nope/);
  assert.deepEqual(await callOp('compareCommitsFiles', { repo, from: c1, paths: ['../x'] }), { status: 400, body: { error: 'invalid path: ../x' } });
  assert.deepEqual(await callOp('compareCommitsFiles', { repo, from: c1, paths: 'a.txt' }), { status: 400, body: { error: 'paths must be an array' } });
  assert.deepEqual(await callOp('compareCommitsDiff', { repo, from: c1, path: '../x' }), { status: 400, body: { error: 'invalid path: ../x' } });
  assert.deepEqual(await callOp('compareCommitsRevisions', { repo, path: '../x' }), { status: 400, body: { error: 'invalid path: ../x' } });
});
