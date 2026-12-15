import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import { mergeConflict, deletedByThem, rebaseConflict } from './repos.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const list = async (repo: string) => (await callOp('conflictList', { repo })).body;
const read = (repo: string, f: string) => fs.readFileSync(path.join(repo, f), 'utf8');

test('conflictList: both modified, sorted', async () => {
  assert.deepEqual(await list(mergeConflict({ both: true })), [
    { path: 'f.txt', yours: 'Modified', theirs: 'Modified' },
    { path: 'g.txt', yours: 'Modified', theirs: 'Modified' },
  ]);
});

test('conflictList: deleted by them', async () => {
  assert.deepEqual(await list(deletedByThem()), [{ path: 'g.txt', yours: 'Modified', theirs: 'Deleted' }]);
});

test('conflictList: sides swap during a rebase', async () => {
  assert.deepEqual(await list(rebaseConflict()), [
    { path: 'f.txt', yours: 'Modified', theirs: 'Modified' },
    { path: 'g.txt', yours: 'Deleted', theirs: 'Modified' },
  ]);
});

test('conflictList: empty without conflicts', async () => {
  assert.deepEqual(await callOp('conflictList', { repo: tempRepo() }), { status: 200, body: [] });
});

test('conflictAccept yours and theirs write that side and stage it', async () => {
  const repo = mergeConflict({ both: true });
  assert.deepEqual(await callOp('conflictAccept', { repo, paths: ['f.txt'], side: 'yours' }), { status: 200, body: {} });
  assert.equal(read(repo, 'f.txt'), git(repo, 'show', 'main:f.txt'));
  assert.deepEqual(await list(repo), [{ path: 'g.txt', yours: 'Modified', theirs: 'Modified' }]);
  await callOp('conflictAccept', { repo, paths: ['g.txt'], side: 'theirs' });
  assert.equal(read(repo, 'g.txt'), git(repo, 'show', 'other:g.txt'));
  assert.equal(git(repo, 'ls-files', '-u'), '');
});

test('conflictAccept on the deleting side removes the file', async () => {
  const repo = deletedByThem();
  await callOp('conflictAccept', { repo, paths: ['g.txt'], side: 'theirs' });
  assert.equal(fs.existsSync(path.join(repo, 'g.txt')), false);
  assert.equal(git(repo, 'ls-files'), '');
});

test('conflictAccept yours during a rebase keeps the rebased commit', async () => {
  const repo = rebaseConflict();
  await callOp('conflictAccept', { repo, paths: ['f.txt'], side: 'yours' });
  assert.equal(read(repo, 'f.txt'), git(repo, 'show', 'topic:f.txt'));
  await callOp('conflictAccept', { repo, paths: ['g.txt'], side: 'yours' }); // topic deleted it
  assert.equal(fs.existsSync(path.join(repo, 'g.txt')), false);
  assert.equal(git(repo, 'ls-files', '-u'), '');
});

test('conflictAccept validates side, paths and conflict state', async () => {
  const repo = mergeConflict();
  const err = (error: string) => ({ status: 400, body: { error } });
  assert.deepEqual(await callOp('conflictAccept', { repo, paths: ['f.txt'], side: 'both' }), err('invalid side: both'));
  assert.deepEqual(await callOp('conflictAccept', { repo, paths: ['../x'], side: 'yours' }), err('invalid path: ../x'));
  assert.deepEqual(await callOp('conflictAccept', { repo, paths: 'f.txt', side: 'yours' }), err('paths must be an array'));
  assert.deepEqual(await callOp('conflictAccept', { repo, paths: ['h.txt'], side: 'yours' }), err('not in conflict: h.txt'));
  assert.equal(git(repo, 'ls-files', '-u').split('\n').filter(Boolean).length, 3); // nothing changed
});
