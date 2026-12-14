import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Hermetic git: no user config, fixed identity. Set before server.js captures process.env.
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com',
});
const { start } = await import('../server.js');

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const lines = (n, edit = {}) => Array.from({ length: n }, (_, i) => edit[i] ?? `line ${i}`).join('\n') + '\n';
function newRepo(commit = true) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-api-')));
  sh(dir, 'init', '-q', '-b', 'main');
  if (commit) {
    fs.writeFileSync(path.join(dir, 'f.txt'), lines(30));
    sh(dir, 'add', '.');
    sh(dir, 'commit', '-q', '-m', 'init');
  }
  return dir;
}

let srv;
before(async () => { srv = await start({ token: 'secret' }); });
after(() => srv.close());

async function api(op, body, token = 'secret') {
  const res = await fetch(`${srv.url}/api/${op}`, { method: 'POST', headers: { 'x-token': token, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  if (res.status !== 200) throw Object.assign(new Error(json.error), { status: res.status });
  return json;
}

test('rejects requests without the token and bad inputs', async () => {
  const repo = newRepo();
  await assert.rejects(api('status', { repo }, 'nope'), { status: 403 });
  await assert.rejects(api('status', { repo: 'relative' }), { status: 400 });
  await assert.rejects(api('diff', { repo, path: '../etc/passwd' }), { status: 400 });
  await assert.rejects(api('diff', { repo, path: '/etc/passwd' }), { status: 400 });
  await assert.rejects(api('checkout', { repo, name: '-f' }), { status: 400 });
  await assert.rejects(api('commitDetails', { repo, hash: 'HEAD' }), { status: 400 });
  assert.equal((await fetch(`${srv.url}/..%2fserver.js`)).status, 404);
  assert.equal((await fetch(`${srv.url}/graph.js`)).status, 200);
});

test('commits one of two hunks and keeps the other in the worktree', async () => {
  const repo = newRepo();
  fs.writeFileSync(path.join(repo, 'f.txt'), lines(30, { 1: 'FIRST', 28: 'SECOND' }));
  assert.deepEqual(await api('status', { repo }), [{ path: 'f.txt', kind: 'M' }]);
  const d = await api('diff', { repo, path: 'f.txt' });
  assert.equal(d.hunks.length, 2);
  await api('commit', { repo, message: 'only second', files: [{ path: 'f.txt', hunks: [d.hunks[1]] }] });
  const shown = sh(repo, 'show', 'HEAD');
  assert.match(shown, /\+SECOND/);
  assert.doesNotMatch(shown, /FIRST/);
  assert.match(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), /FIRST[\s\S]*SECOND/);
  assert.match(sh(repo, 'diff', 'HEAD'), /\+FIRST/);
  const [top] = await api('log', { repo });
  assert.equal(top.subject, 'only second');
  // A stale hunk is refused rather than committed.
  await assert.rejects(api('commit', { repo, message: 'x', files: [{ path: 'f.txt', hunks: [d.hunks[1]] }] }), /file changed, refresh/);
});

test('commits an untracked file in an unborn repo, then amends', async () => {
  const repo = newRepo(false);
  assert.deepEqual(await api('log', { repo }), []);
  fs.writeFileSync(path.join(repo, 'new.txt'), 'hello\n');
  fs.writeFileSync(path.join(repo, 'skip.txt'), 'not me\n');
  assert.deepEqual(await api('status', { repo }), [{ path: 'new.txt', kind: '?' }, { path: 'skip.txt', kind: '?' }]);
  assert.equal((await api('diff', { repo, path: 'new.txt' })).hunks[0], '@@ -0,0 +1 @@\n+hello\n');
  await api('commit', { repo, message: 'first', files: [{ path: 'new.txt' }] });
  assert.equal(sh(repo, 'ls-tree', '--name-only', 'HEAD'), 'new.txt\n');

  assert.equal(await api('headMessage', { repo }), 'first');
  await assert.rejects(api('commit', { repo, message: 'x', files: [] }), /no files selected/);
  await api('commit', { repo, message: 'first, amended', amend: true, files: [{ path: 'skip.txt' }] });
  assert.equal(sh(repo, 'rev-list', '--count', 'HEAD'), '1\n');
  assert.equal(sh(repo, 'log', '-1', '--format=%s'), 'first, amended\n');
  assert.equal(sh(repo, 'ls-tree', '--name-only', 'HEAD'), 'new.txt\nskip.txt\n');
  const details = await api('commitDetails', { repo, hash: sh(repo, 'rev-parse', 'HEAD').trim() });
  assert.deepEqual(details.files, [{ path: 'new.txt', kind: 'A' }, { path: 'skip.txt', kind: 'A' }]);
  assert.match((await api('commitDiff', { repo, hash: details.hash, path: 'new.txt' })).hunks[0], /\+hello/);
});

test('refuses to commit during a merge and keeps MERGE_HEAD', async () => {
  const repo = newRepo();
  sh(repo, 'switch', '-q', '-c', 'other');
  fs.writeFileSync(path.join(repo, 'f.txt'), lines(30, { 3: 'OTHER' }));
  sh(repo, 'commit', '-q', '-am', 'other');
  sh(repo, 'switch', '-q', 'main');
  fs.writeFileSync(path.join(repo, 'f.txt'), lines(30, { 3: 'MAIN' }));
  sh(repo, 'commit', '-q', '-am', 'main');
  assert.throws(() => sh(repo, 'merge', 'other'));
  await assert.rejects(api('commit', { repo, message: 'merge', files: [{ path: 'f.txt' }] }), { status: 400, message: 'merge/rebase in progress: finish it in the terminal' });
  assert.ok(fs.existsSync(path.join(repo, '.git', 'MERGE_HEAD')));
});

test('rollback restores checked tracked files only', async () => {
  const repo = newRepo();
  fs.writeFileSync(path.join(repo, 'f.txt'), 'changed\n');
  fs.writeFileSync(path.join(repo, 'u.txt'), 'untracked\n');
  await api('rollback', { repo, paths: ['f.txt'] });
  assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), lines(30));
  assert.deepEqual(await api('status', { repo }), [{ path: 'u.txt', kind: '?' }]);
});

test('rollback of an added file unstages it and keeps it on disk', async () => {
  const repo = newRepo();
  fs.writeFileSync(path.join(repo, 'new.txt'), 'new\n');
  sh(repo, 'add', 'new.txt');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'changed\n');
  assert.deepEqual(await api('status', { repo }), [{ path: 'f.txt', kind: 'M' }, { path: 'new.txt', kind: 'A' }]);
  await api('rollback', { repo, paths: ['f.txt', 'new.txt'] });
  assert.equal(fs.readFileSync(path.join(repo, 'new.txt'), 'utf8'), 'new\n');
  assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), lines(30));
  assert.deepEqual(await api('status', { repo }), [{ path: 'new.txt', kind: '?' }]);
});

test('checks out a new branch and lists branches', async () => {
  const repo = newRepo();
  await api('checkout', { repo, name: 'feature', create: true });
  const { branches, current } = await api('branches', { repo });
  assert.equal(current, 'feature');
  assert.deepEqual(branches.map((b) => [b.name, b.current]), [['feature', true], ['main', false]]);
  await api('checkout', { repo, name: 'main' });
  assert.equal(sh(repo, 'branch', '--show-current'), 'main\n');
  assert.equal((await api('log', { repo, ref: 'feature' })).length, 1);
});

test('push without upstream sets it on the first remote; fetch and pull run', async () => {
  const repo = newRepo();
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), 'gui-remote-'));
  sh(remote, 'init', '-q', '--bare');
  sh(repo, 'remote', 'add', 'origin', remote);
  await api('push', { repo });
  assert.equal(sh(repo, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/main\n');
  await api('fetch', { repo });
  await api('pull', { repo });
  const { branches } = await api('branches', { repo });
  assert.deepEqual(branches.find((b) => b.remote), { name: 'origin/main', remote: true, current: false, upstream: '', track: '' });
});
