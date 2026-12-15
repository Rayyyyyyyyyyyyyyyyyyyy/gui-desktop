import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RepoSetup } from '../../../test/helpers.ts';
import type { FileDiff } from '../../../git.ts';
import type { RunningServer } from '../../../server.ts';
import type { Stash } from '../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const base = (setup?: (r: RepoSetup) => unknown) => tempRepo((r) => { r.write('f.txt', 'a\n'); r.write('g.txt', 'g\n'); r.git('add', '.'); r.git('commit', '-q', '-m', 'init'); setup?.(r); });
const read = (repo: string, f: string) => fs.readFileSync(path.join(repo, f), 'utf8');
const stashes = (repo: string) => git(repo, 'stash', 'list', '--format=%gs').split('\n').filter(Boolean);
const ok = async <T = unknown>(op: string, body: Record<string, unknown>) => { const r = await callOp<T>(op, body); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
// Two stashes on main: stash@{1} 'first' changes f.txt, stash@{0} 'second' changes g.txt.
const two = () => base(({ git: g, write }) => { write('f.txt', 'first\n'); g('stash', 'push', '-q', '-m', 'first'); write('g.txt', 'second\n'); g('stash', 'push', '-q', '-m', 'second'); });

test('stashList returns stashes newest first, or [] without refs/stash', async () => {
  const repo = two();
  const list = await ok<Stash[]>('stashList', { repo });
  assert.deepEqual(list.map(({ ref, branch, message }) => ({ ref, branch, message })), [
    { ref: 'stash@{0}', branch: 'main', message: 'second' },
    { ref: 'stash@{1}', branch: 'main', message: 'first' },
  ]);
  assert.match(list[0].hash, /^[0-9a-f]{40}$/);
  assert.ok(Number.isInteger(list[0].time) && list[0].time > 0);
  assert.deepEqual(await ok('stashList', { repo: base() }), []);
});

test('stashPush stashes with a message, keeps the index on request, and refuses untracked-only', async () => {
  const repo = base(({ write }) => write('f.txt', 'b\n'));
  await ok('stashPush', { repo, message: 'wip' });
  assert.equal(read(repo, 'f.txt'), git(repo, 'show', 'HEAD:f.txt'));
  assert.equal(git(repo, 'stash', 'list'), 'stash@{0}: On main: wip\n');

  fs.writeFileSync(path.join(repo, 'f.txt'), 'c\n');
  git(repo, 'add', 'f.txt');
  await ok('stashPush', { repo, keepIndex: true });
  assert.equal(read(repo, 'f.txt'), 'c\n');
  assert.match(stashes(repo)[0], /^WIP on main: /);
  assert.equal((await ok<Stash[]>('stashList', { repo }))[0].branch, 'main');

  const untracked = base(({ write }) => write('u.txt', 'u\n'));
  assert.deepEqual(await callOp('stashPush', { repo: untracked }), { status: 400, body: { error: 'No local changes to save' } });
  assert.equal(read(untracked, 'u.txt'), 'u\n');
  assert.deepEqual(await callOp('stashPush', { repo: untracked, message: 1 }), { status: 400, body: { error: 'message must be a string' } });
});

test('stashUnstash applies, pops, and branches', async () => {
  const stashed = () => base(({ git: g, write }) => { write('f.txt', 'b\n'); g('stash', 'push', '-q', '-m', 'wip'); });
  let repo = stashed();
  await ok('stashUnstash', { repo, ref: 'stash@{0}' });
  assert.equal(read(repo, 'f.txt'), 'b\n');
  assert.equal(stashes(repo).length, 1);

  repo = stashed();
  await ok('stashUnstash', { repo, ref: 'stash@{0}', pop: true });
  assert.equal(read(repo, 'f.txt'), 'b\n');
  assert.deepEqual(stashes(repo), []);

  repo = base(({ git: g, write }) => { write('f.txt', 'b\n'); g('add', 'f.txt'); g('stash', 'push', '-q'); });
  await ok('stashUnstash', { repo, ref: 'stash@{0}', index: true });
  assert.equal(git(repo, 'diff', '--cached', '--name-only'), 'f.txt\n');

  repo = stashed();
  await ok('stashUnstash', { repo, ref: 'stash@{0}', branch: 'rescue', pop: false });
  assert.equal(git(repo, 'branch', '--show-current'), 'rescue\n');
  assert.equal(read(repo, 'f.txt'), 'b\n');
  assert.deepEqual(stashes(repo), []);
});

test('stashUnstash: a conflicting pop keeps the stash; local changes block the apply', async () => {
  let repo = base(({ git: g, write }) => { write('f.txt', 'b\n'); g('stash', 'push', '-q'); write('f.txt', 'c\n'); g('commit', '-q', '-am', 'c'); });
  const r = await callOp<{ error: string }>('stashUnstash', { repo, ref: 'stash@{0}', pop: true });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /CONFLICT/);
  assert.match(git(repo, 'status', '--porcelain'), /^UU f\.txt$/m);
  assert.equal(stashes(repo).length, 1);

  repo = base(({ git: g, write }) => { write('f.txt', 'b\n'); g('stash', 'push', '-q'); write('f.txt', 'local\n'); });
  const blocked = await callOp<{ error: string }>('stashUnstash', { repo, ref: 'stash@{0}' });
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.error, /would be overwritten/);
  assert.equal(read(repo, 'f.txt'), 'local\n');
});

test('stashDrop drops one stash and stashClear drops all', async () => {
  let repo = two();
  await ok('stashDrop', { repo, ref: 'stash@{1}' });
  assert.deepEqual(stashes(repo), ['On main: second']);
  repo = two();
  await ok('stashClear', { repo });
  assert.deepEqual(stashes(repo), []);
});

test('stashFiles and stashDiff cover tracked and untracked files', async () => {
  const repo = base(({ git: g, write }) => { write('f.txt', 'b\n'); write('d/u.txt', 'u\n'); g('rm', '-q', 'g.txt'); g('stash', 'push', '-q', '-u'); });
  assert.deepEqual(await ok('stashFiles', { repo, ref: 'stash@{0}' }), [{ path: 'f.txt', kind: 'M' }, { path: 'g.txt', kind: 'D' }, { path: 'd/u.txt', kind: 'A' }]);
  const tracked = await ok<FileDiff>('stashDiff', { repo, ref: 'stash@{0}', path: 'f.txt' });
  assert.deepEqual(tracked.hunks, ['@@ -1 +1 @@\n-a\n+b\n']);
  const untracked = await ok<FileDiff>('stashDiff', { repo, ref: 'stash@{0}', path: 'd/u.txt' });
  assert.deepEqual(untracked.hunks, ['@@ -0,0 +1 @@\n+u\n']);
  assert.deepEqual(await ok('stashFiles', { repo: two(), ref: 'stash@{0}' }), [{ path: 'g.txt', kind: 'M' }]);
});

test('stash ops validate stash refs, branch names and paths', async () => {
  const repo = two();
  const err = (error: string) => ({ status: 400, body: { error } });
  assert.deepEqual(await callOp('stashDrop', { repo, ref: '--all' }), err('invalid stash: --all'));
  for (const op of ['stashUnstash', 'stashFiles', 'stashDiff']) assert.deepEqual(await callOp(op, { repo, ref: 'HEAD' }), err('invalid stash: HEAD'));
  assert.deepEqual(await callOp('stashUnstash', { repo, ref: 'stash@{0}', branch: '-x' }), err('invalid ref: -x'));
  assert.deepEqual(await callOp('stashDiff', { repo, ref: 'stash@{0}', path: '/etc/passwd' }), err('invalid path: /etc/passwd'));
  assert.equal(stashes(repo).length, 2);
});
