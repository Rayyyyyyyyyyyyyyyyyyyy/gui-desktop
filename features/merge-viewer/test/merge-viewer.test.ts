import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { MergeVersions } from '../server.ts';
import { conflictRepo, mergeConflict, LINES, MAIN, OTHER } from './repos.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const versions = (repo: string, p?: string) => callOp<MergeVersions>('mergeVersions', { repo, path: p });
const bad = (error: string) => ({ status: 400, body: { error } });
const read = (repo: string, f: string) => fs.readFileSync(path.join(repo, f), 'utf8');
const unmerged = (repo: string) => git(repo, 'ls-files', '-u');

test('mergeVersions: both modified', async () => {
  const repo = mergeConflict();
  const { status, body } = await versions(repo, 'f.txt');
  assert.equal(status, 200);
  assert.equal(body.yours, git(repo, 'show', 'main:f.txt'));
  assert.equal(body.theirs, git(repo, 'show', 'other:f.txt'));
  assert.equal(body.base, git(repo, 'show', `${git(repo, 'merge-base', 'main', 'other').trim()}:f.txt`));
  assert.deepEqual([body.yoursHunks, body.theirsHunks], [[[2, 1, 2, 1], [5, 1, 5, 1]], [[5, 1, 5, 1], [8, 1, 8, 1]]]);
});

test('mergeVersions: both added has an empty base', async () => {
  const repo = conflictRepo({ 'n.txt': [null, 'a\n', 'b\nc\n'] });
  assert.deepEqual(await versions(repo, 'n.txt'), { status: 200, body: { base: '', yours: 'a\n', theirs: 'b\nc\n', yoursHunks: [[0, 0, 1, 1]], theirsHunks: [[0, 0, 1, 2]] } });
});

test('mergeVersions: sides swap during a rebase', async () => {
  const repo = conflictRepo({ 'f.txt': [LINES, MAIN, OTHER] }, { rebase: true });
  const { body } = await versions(repo, 'f.txt');
  assert.deepEqual([body.yours, body.theirs, body.base], [OTHER, MAIN, LINES]);
});

test('mergeVersions refuses what it cannot merge', async () => {
  const repo = conflictRepo({ 'g.txt': ['base\n', 'main\n', null], 'b.bin': ['a\0b', 'a\0c', 'a\0d'], 'l.txt': ['é\n', 'à\n', 'ü\n'].map((s) => Buffer.from(s, 'latin1')) });
  assert.deepEqual(await versions(repo, 'h.txt'), bad('not in conflict: h.txt'));
  assert.deepEqual(await versions(repo, 'g.txt'), bad('cannot merge: g.txt was deleted on one side'));
  assert.deepEqual(await versions(repo, 'b.bin'), bad('cannot merge binary file: b.bin'));
  assert.deepEqual(await versions(repo, 'l.txt'), bad('cannot merge binary file: l.txt')); // not UTF-8
  assert.deepEqual(await versions(repo, '../x'), bad('invalid path: ../x'));
  assert.deepEqual(await versions(repo), bad('invalid path: undefined'));
});

test('mergeVersions and mergeSave refuse a symlink conflict', async () => {
  const repo = tempRepo(({ git: g, write }) => { write('a', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'init'); });
  const blob = (s: string) => execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: repo, input: s, encoding: 'utf8' }).trim();
  const info = ['x', 'y', 'z'].map((t, i) => `120000 ${blob(t)} ${i + 1}\tlink`).join('\n');
  execFileSync('git', ['update-index', '--index-info'], { cwd: repo, input: `${info}\n` });
  assert.deepEqual(await versions(repo, 'link'), bad('cannot merge: link is not a regular file'));
  assert.deepEqual(await callOp('mergeSave', { repo, path: 'link', text: 'x' }), bad('cannot merge: link is not a regular file'));
  assert.equal(fs.existsSync(path.join(repo, 'link')), false);
});

test('mergeSave writes the text and stages it', async () => {
  const repo = mergeConflict();
  assert.deepEqual(await callOp('mergeSave', { repo, path: 'f.txt', text: 'merged\r\n' }), { status: 200, body: {} });
  assert.equal(read(repo, 'f.txt'), 'merged\r\n');
  assert.equal(unmerged(repo), '');
  assert.equal(git(repo, 'show', ':f.txt'), 'merged\r\n');
});

test('mergeSave validates and leaves a file resolved elsewhere alone', async () => {
  const repo = mergeConflict();
  assert.deepEqual(await callOp('mergeSave', { repo, path: '../x', text: '' }), bad('invalid path: ../x'));
  assert.deepEqual(await callOp('mergeSave', { repo, path: 'f.txt', text: 1 }), bad('text must be a string'));
  assert.deepEqual(await callOp('mergeSave', { repo, path: 'h.txt', text: '' }), bad('not in conflict: h.txt'));
  git(repo, 'checkout', '--theirs', '--', 'f.txt');
  git(repo, 'add', '--', 'f.txt');
  assert.deepEqual(await callOp('mergeSave', { repo, path: 'f.txt', text: 'mine\n' }), bad('not in conflict: f.txt'));
  assert.equal(read(repo, 'f.txt'), OTHER);
});
