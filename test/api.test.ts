import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { git as sh, tempRepo, startServer } from './helpers.ts';
import type { RunningServer } from '../server.ts';
import type { Branch } from '../git.ts';

const lines = (n: number, edit: Record<number, string> = {}) => Array.from({ length: n }, (_, i) => edit[i] ?? `line ${i}`).join('\n') + '\n';
const newRepo = (commit = true) => tempRepo(commit ? ({ write, git }) => { write('f.txt', lines(30)); git('add', '.'); git('commit', '-q', '-m', 'init'); } : undefined);

let srv: RunningServer;
before(async () => { srv = await startServer({ token: 'secret' }); });
after(() => srv.close());

async function api(op: string, body: Record<string, unknown>, token = 'secret') {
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
  assert.equal((await fetch(`${srv.url}/..%2fserver.ts`)).status, 404);
  assert.equal((await fetch(`${srv.url}/graph.ts`)).status, 200);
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
  const { branches, current }: { branches: Branch[]; current: string } = await api('branches', { repo });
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
  const { branches }: { branches: Branch[] } = await api('branches', { repo });
  assert.deepEqual(branches.find((b) => b.remote), { name: 'origin/main', remote: true, current: false, upstream: '', track: '' });
});

const rev = (repo: string, r = 'HEAD') => sh(repo, 'rev-parse', r).trim();
const commitFile = (repo: string, edit: Record<number, string>, msg: string) => { fs.writeFileSync(path.join(repo, 'f.txt'), lines(30, edit)); sh(repo, 'commit', '-q', '-am', msg); return rev(repo); };

test('branches reports HEAD and remotes', async () => {
  const repo = newRepo();
  sh(repo, 'remote', 'add', 'origin', 'git@github.com:me/repo.git');
  const { head, remotes } = await api('branches', { repo });
  assert.equal(head, rev(repo));
  assert.deepEqual(remotes, [{ name: 'origin', url: 'git@github.com:me/repo.git' }]);
  assert.equal((await api('branches', { repo: newRepo(false) })).head, '');
});

test('reset in soft, mixed, hard and keep modes', async () => {
  const repo = newRepo();
  const base = rev(repo);
  const a = commitFile(repo, { 0: 'A' }, 'a');
  commitFile(repo, { 0: 'B' }, 'b');
  await api('reset', { repo, hash: a, mode: 'soft' });
  assert.equal(rev(repo), a);
  assert.match(sh(repo, 'diff', '--cached'), /\+B/);
  await api('reset', { repo, hash: base, mode: 'mixed' });
  assert.equal(sh(repo, 'diff', '--cached'), '');
  assert.match(sh(repo, 'diff'), /\+B/);
  await api('reset', { repo, hash: base, mode: 'hard' });
  assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), lines(30));
  fs.writeFileSync(path.join(repo, 'u.txt'), 'kept\n');
  await api('reset', { repo, hash: a, mode: 'keep' });
  assert.equal(rev(repo), a);
  assert.equal(fs.readFileSync(path.join(repo, 'u.txt'), 'utf8'), 'kept\n');
  await assert.rejects(api('reset', { repo, hash: base, mode: 'merge' }), /invalid reset mode/);
});

test('revert, undo commit and reword only the message', async () => {
  const repo = newRepo();
  const a = commitFile(repo, { 0: 'A' }, 'a');
  await api('revert', { repo, hash: a });
  assert.equal(sh(repo, 'log', '-1', '--format=%s'), 'Revert "a"\n');
  assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), lines(30));
  await api('undoCommit', { repo });
  assert.equal(rev(repo), a);
  assert.match(sh(repo, 'diff', '--cached'), /-A/);
  const tree = rev(repo, 'HEAD^{tree}');
  await api('reword', { repo, message: 'renamed\n\nwith body' });
  assert.equal(sh(repo, 'log', '-1', '--format=%B'), 'renamed\n\nwith body\n\n');
  assert.equal(rev(repo, 'HEAD^{tree}'), tree); // the staged change was not committed
  assert.match(sh(repo, 'diff', '--cached'), /-A/);
  await assert.rejects(api('reword', { repo, message: ' ' }), /commit message is empty/);
});

test('new branch and tag at a commit, rename, delete, detach', async () => {
  const repo = newRepo();
  const base = rev(repo);
  commitFile(repo, { 0: 'A' }, 'a');
  await api('branch', { repo, name: 'old', start: base });
  assert.equal(rev(repo, 'old'), base);
  assert.equal(sh(repo, 'branch', '--show-current'), 'main\n');
  await api('branch', { repo, name: 'side', start: base, checkout: true });
  assert.equal(sh(repo, 'branch', '--show-current'), 'side\n');
  await api('tag', { repo, name: 'v1', hash: base });
  assert.equal(rev(repo, 'v1'), base);
  await api('renameBranch', { repo, name: 'old', newName: 'older' });
  assert.equal(rev(repo, 'older'), base);
  await api('deleteBranch', { repo, name: 'older' });
  assert.equal(sh(repo, 'branch', '--list', 'older'), '');
  await assert.rejects(api('deleteBranch', { repo, name: 'main' }), /not fully merged/);
  await api('detach', { repo, hash: base });
  assert.equal(sh(repo, 'branch', '--show-current'), '');
  await assert.rejects(api('branch', { repo, name: '-x', start: base }), /invalid ref/);
});

test('merge, cherry-pick and rebase; a conflicting merge reports CONFLICT', async () => {
  const repo = newRepo();
  sh(repo, 'switch', '-q', '-c', 'feat');
  const f1 = commitFile(repo, { 0: 'F' }, 'f1');
  sh(repo, 'switch', '-q', 'main');
  await api('cherryPick', { repo, hash: f1 });
  assert.equal(sh(repo, 'log', '-1', '--format=%s'), 'f1\n');
  sh(repo, 'switch', '-q', 'feat');
  commitFile(repo, { 0: 'F', 29: 'Z' }, 'f2');
  sh(repo, 'switch', '-q', 'main');
  await api('merge', { repo, name: 'feat' });
  assert.match(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), /^F[\s\S]*Z\n$/);
  commitFile(repo, { 0: 'F', 5: 'M' }, 'm');
  await api('rebase', { repo, onto: 'main', branch: 'feat' });
  assert.equal(sh(repo, 'branch', '--show-current'), 'feat\n');
  assert.equal(rev(repo, 'feat'), rev(repo, 'main'));
  sh(repo, 'switch', '-q', '-c', 'x');
  commitFile(repo, { 0: 'X' }, 'x');
  sh(repo, 'switch', '-q', 'main');
  commitFile(repo, { 0: 'Y' }, 'y');
  await assert.rejects(api('merge', { repo, name: 'x' }), /CONFLICT/);
});

test('Add to VCS: an unselected intent-to-add file survives a commit', async () => {
  const repo = newRepo();
  fs.writeFileSync(path.join(repo, 'new.txt'), 'new\n');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'changed\n');
  await api('addIntent', { repo, paths: ['new.txt'] });
  assert.deepEqual(await api('status', { repo }), [{ path: 'f.txt', kind: 'M' }, { path: 'new.txt', kind: 'A' }]);
  await api('commit', { repo, message: 'f only', files: [{ path: 'f.txt' }] });
  assert.equal(sh(repo, 'ls-tree', '--name-only', 'HEAD'), 'f.txt\n');
  assert.deepEqual(await api('status', { repo }), [{ path: 'new.txt', kind: 'A' }]);
  await api('commit', { repo, message: 'new', files: [{ path: 'new.txt' }] });
  assert.equal(sh(repo, 'show', 'HEAD:new.txt'), 'new\n');
});

test('gitignore append, patch copy and trash', async () => {
  const repo = newRepo();
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules');
  fs.mkdirSync(path.join(repo, 'd'));
  fs.writeFileSync(path.join(repo, 'd', 'a*.log'), 'x\n');
  fs.writeFileSync(path.join(repo, 'u.txt'), 'u\n');
  await api('ignore', { repo, paths: ['d/a*.log'] });
  assert.equal(fs.readFileSync(path.join(repo, '.gitignore'), 'utf8'), 'node_modules\n/d/a\\*.log\n');
  assert.equal(sh(repo, 'status', '--porcelain', '--untracked-files=all'), '?? .gitignore\n?? u.txt\n'); // d/a*.log is ignored

  fs.writeFileSync(path.join(repo, 'f.txt'), lines(30, { 2: 'TWO' }));
  const { patch } = await api('patch', { repo, paths: ['f.txt', 'u.txt'] });
  assert.match(patch, /^diff --git a\/f\.txt b\/f\.txt[\s\S]*\+TWO[\s\S]*diff --git a\/u\.txt b\/u\.txt[\s\S]*\+u\n$/);
  sh(repo, 'checkout', '--', 'f.txt');
  fs.rmSync(path.join(repo, 'u.txt'));
  execFileSync('git', ['apply'], { cwd: repo, input: patch });
  assert.equal(fs.readFileSync(path.join(repo, 'u.txt'), 'utf8'), 'u\n');
  assert.match(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), /TWO/);

  await api('trash', { repo, paths: ['u.txt'] });
  assert.equal(fs.existsSync(path.join(repo, 'u.txt')), false);
});

test('remote branch ops: push, push up to a commit, update, pull, delete', async () => {
  const repo = newRepo();
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), 'gui-remote-'));
  sh(remote, 'init', '-q', '--bare', '-b', 'main');
  sh(repo, 'remote', 'add', 'origin', remote);
  await api('pushBranch', { repo, name: 'main' });
  assert.equal(sh(repo, 'rev-parse', '--abbrev-ref', 'main@{u}'), 'origin/main\n');
  const a = commitFile(repo, { 0: 'A' }, 'a');
  commitFile(repo, { 0: 'B' }, 'b');
  await api('pushTo', { repo, remote: 'origin', branch: 'main', hash: a });
  assert.equal(rev(remote, 'main'), a);
  await api('pushBranch', { repo, name: 'main', remote: 'origin', branch: 'main' });
  assert.equal(rev(remote, 'main'), rev(repo));

  sh(repo, 'branch', '-q', '--track', 'feat', 'origin/main');
  sh(repo, 'reset', '-q', '--hard', a);
  sh(repo, 'branch', '-q', '-f', 'feat', a);
  await api('updateBranch', { repo, name: 'feat', remote: 'origin', branch: 'main' });
  assert.equal(rev(repo, 'feat'), rev(remote, 'main'));
  await api('updateBranch', { repo, name: 'main', remote: 'origin', branch: 'main' });
  assert.equal(rev(repo), rev(remote, 'main'));

  sh(repo, 'push', '-q', 'origin', `${a}:refs/heads/old`);
  sh(repo, 'fetch', '-q', 'origin');
  sh(repo, 'reset', '-q', '--hard', a);
  await api('pullFrom', { repo, remote: 'origin', branch: 'main', rebase: true });
  assert.equal(rev(repo), rev(remote, 'main'));
  await api('pullFrom', { repo, remote: 'origin', branch: 'old', rebase: false });
  await api('deleteBranch', { repo, remote: 'origin', branch: 'old' });
  assert.equal(sh(remote, 'branch', '--list', 'old'), '');
});

test('ops that name a remote take only a configured one, never a URL or path', async () => {
  const repo = tempRepo(({ git: g, write }) => { write('a', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'one'); });
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'not-a-remote-'));
  sh(elsewhere, 'init', '-q', '--bare');
  const head = sh(repo, 'rev-parse', 'HEAD').trim();
  for (const [op, body] of [
    ['pushTo', { hash: head, branch: 'main' }],
    ['pullFrom', { branch: 'main' }],
    ['deleteBranch', { branch: 'main' }],
    ['pushBranch', { name: 'main', branch: 'main' }],
    ['updateBranch', { name: 'other', branch: 'main' }],
  ] satisfies [string, Record<string, string>][]) {
    await assert.rejects(api(op, { repo, remote: elsewhere, ...body }), { status: 400, message: `unknown remote: ${elsewhere}` }, op);
  }
  assert.equal(sh(elsewhere, 'for-each-ref').trim(), '');
});
