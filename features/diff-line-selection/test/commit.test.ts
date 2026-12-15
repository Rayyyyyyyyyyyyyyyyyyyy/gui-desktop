import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { splitDiff } from '../../../git.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

// A repo with `head` committed as f and `work` written over it.
const repo = (head: string, work: string, f = 'a.txt') => tempRepo(({ git: g, write }) => {
  write(f, head);
  g('add', '.'); g('commit', '-q', '-m', 'init');
  write(f, work);
});
const hunksOf = (dir: string, f = 'a.txt') => splitDiff(git(dir, 'diff', '--no-color', 'HEAD', '--', f)).hunks;
// { hunk, lines } keeping the body lines of hunk whose text (with its +/- sign) is in keep.
const pick = (hunk: string, keep: string[]) => ({ hunk, lines: hunk.split('\n').slice(1).flatMap((l, i) => (keep.includes(l) ? [i] : [])) });
const commit = (dir: string, hunks: unknown[], f = 'a.txt') => callOp<{ error: string }>('commit', { repo: dir, message: 'm', files: [{ path: f, hunks }] });
const read = (dir: string, f = 'a.txt') => fs.readFileSync(path.join(dir, f), 'utf8');

test('commit one of two added lines', async () => {
  const dir = repo('one\n', 'one\ntwo\nthree\n');
  const [h] = hunksOf(dir);
  assert.deepEqual(await commit(dir, [pick(h, ['+two'])]), { status: 200, body: {} });
  assert.equal(git(dir, 'show', 'HEAD:a.txt'), 'one\ntwo\n');
  assert.equal(read(dir), 'one\ntwo\nthree\n');
  assert.deepEqual(git(dir, 'diff', '--', 'a.txt').split('\n').filter((l) => /^[+-][^+-]/.test(l)), ['+three']);
});

test('an excluded removed line stays in the commit', async () => {
  const dir = repo('one\ntwo\nthree\nfour\n', 'one\nthree\n');
  const [h] = hunksOf(dir);
  await commit(dir, [pick(h, ['-four'])]);
  assert.equal(git(dir, 'show', 'HEAD:a.txt'), 'one\ntwo\nthree\n');
  assert.equal(read(dir), 'one\nthree\n');
});

test('two partial hunks in one file', async () => {
  const forty = (extra: Record<number, string[]> = {}) => Array.from({ length: 40 }, (_, i) => [`l${i + 1}`, ...(extra[i + 1] ?? [])]).flat().join('\n') + '\n';
  const dir = repo(forty(), forty({ 5: ['x1', 'x2'], 35: ['y1', 'y2'] }), 'f.txt');
  const [h1, h2] = hunksOf(dir, 'f.txt');
  await commit(dir, [pick(h1, ['+x1']), pick(h2, ['+y2'])], 'f.txt');
  assert.equal(git(dir, 'show', 'HEAD:f.txt'), forty({ 5: ['x1'], 35: ['y2'] }));
});

test('no newline at end of file', async () => {
  const dir = repo('a', 'a\nb\nc');
  const [h] = hunksOf(dir);
  await commit(dir, [pick(h, ['-a', '+a', '+b'])]);
  assert.equal(git(dir, 'show', 'HEAD:a.txt'), 'a\nb\n');
});

test('invalid line selections fail before any commit', async () => {
  const dir = repo('one\n', 'one\ntwo\nthree\n');
  const [h] = hunksOf(dir), head = git(dir, 'log', '-1', '--format=%H');
  for (const lines of [[0], [], [1.5], ['1'], [9]]) {
    assert.deepEqual(await commit(dir, [{ hunk: h, lines }]), { status: 400, body: { error: 'invalid line selection: a.txt' } }, `lines ${JSON.stringify(lines)}`);
  }
  assert.equal(git(dir, 'log', '-1', '--format=%H'), head);
});

test('a stale hunk with a line selection fails with file changed', async () => {
  const dir = repo('one\n', 'one\ntwo\nthree\n');
  const [h] = hunksOf(dir), head = git(dir, 'log', '-1', '--format=%H');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\nTHREE\n');
  assert.deepEqual(await commit(dir, [pick(h, ['+two'])]), { status: 400, body: { error: 'a.txt: file changed, refresh' } });
  assert.equal(git(dir, 'log', '-1', '--format=%H'), head);
});

test('keeping a removed last line with no newline while adding after it commits both', async () => {
  const dir = repo('a\nb', 'a\nc\n');
  const [h] = hunksOf(dir);
  await commit(dir, [pick(h, ['+c'])]);
  assert.equal(git(dir, 'show', 'HEAD:a.txt'), 'a\nb\nc\n');
});

test('a patch git rejects surfaces its message and commits nothing', async () => {
  const dir = repo('one\n', 'one\ntwo \nthree\n'), head = git(dir, 'log', '-1', '--format=%H');
  git(dir, 'config', 'apply.whitespace', 'error');
  const [h] = hunksOf(dir);
  const res = await commit(dir, [pick(h, ['+two '])]);
  assert.equal(res.status, 400);
  assert.match(res.body.error, /trailing whitespace/);
  assert.equal(git(dir, 'log', '-1', '--format=%H'), head);
});
