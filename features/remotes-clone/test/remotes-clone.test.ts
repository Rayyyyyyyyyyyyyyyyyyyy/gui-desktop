import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { resolve, MENUS, contribute } from '../../../public/menu.ts';
import { install } from '../client.ts';
import { repoName } from '../ui/remotes.ts';
import type { RepoSetup } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { Branch } from '../../../git.ts';
import type { App } from '../../../public/core.ts';
import type { MenuCtx, Resolved, ResolvedItem } from '../../../public/menu.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const ok = { status: 200, body: {} };
const commits = (n: number) => ({ git: g, write }: RepoSetup) => { for (let i = 1; i <= n; i++) { write('f.txt', `${i}\n`); g('add', '.'); g('commit', '-q', '-m', `c${i}`); } };
const tempDir = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-clone-')));
const bare = () => { const d = tempDir(); git(d, 'init', '-q', '--bare'); return d; };

test('remotesAdd, duplicate add, remotesSetUrl and remotesRemove', async () => {
  const origin = bare();
  const repo = tempRepo(commits(1));
  assert.deepEqual(await callOp('remotesAdd', { repo, name: 'origin', url: origin }), ok);
  assert.equal(git(repo, 'remote', 'get-url', 'origin'), `${origin}\n`);
  assert.deepEqual(await callOp('remotesAdd', { repo, name: 'origin', url: 'https://example.com/r.git' }), { status: 400, body: { error: 'error: remote origin already exists.' } });

  git(repo, 'push', '-q', 'origin', 'main');
  git(repo, 'fetch', '-q', 'origin');
  assert.ok(git(repo, 'show-ref', 'refs/remotes/origin/main'));
  assert.deepEqual(await callOp('remotesSetUrl', { repo, name: 'origin', url: 'git@example.com:r.git' }), ok);
  assert.equal(git(repo, 'remote', 'get-url', 'origin'), 'git@example.com:r.git\n');

  assert.deepEqual(await callOp('remotesRemove', { repo, name: 'origin' }), ok);
  assert.equal(git(repo, 'remote'), '');
  assert.equal(git(repo, 'for-each-ref', 'refs/remotes/origin'), '');
});

test('remotesClone clones a local repo and rejects a non-empty or relative directory', async () => {
  const src = tempRepo(commits(1));
  const repo = tempRepo(commits(1));
  const tmp = tempDir();
  assert.deepEqual(await callOp('remotesClone', { repo, url: src, dir: path.join(tmp, 'dst') }), { status: 200, body: { dir: path.join(tmp, 'dst') } });
  assert.ok(fs.existsSync(path.join(tmp, 'dst', '.git')));
  assert.equal(git(path.join(tmp, 'dst'), 'log', '--format=%s'), 'c1\n');

  fs.mkdirSync(path.join(tmp, 'full'));
  fs.writeFileSync(path.join(tmp, 'full', 'x'), '');
  const full = await callOp<{ error: string }>('remotesClone', { repo, url: src, dir: path.join(tmp, 'full') });
  assert.equal(full.status, 400);
  assert.match(full.body.error, /already exists and is not an empty directory/);

  assert.deepEqual(await callOp('remotesClone', { repo, url: src, dir: 'dst' }), { status: 400, body: { error: 'invalid directory: dst' } });
  assert.deepEqual(await callOp('remotesClone', { repo, url: src, dir: '/tmp/a\nb' }), { status: 400, body: { error: 'invalid directory: /tmp/a\nb' } });
});

test('remotesClone fails fast when an https-style remote asks for credentials', { timeout: 30000 }, async () => {
  const auth = http.createServer((req, res) => { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="r"' }); res.end(); });
  await new Promise<void>((r) => auth.listen(0, '127.0.0.1', r));
  try {
    const repo = tempRepo(commits(1));
    // auth listens on a TCP port, so address() is an AddressInfo.
    const { status, body } = await callOp<{ error: string }>('remotesClone', { repo, url: `http://127.0.0.1:${(auth.address() as AddressInfo).port}/r.git`, dir: path.join(tempDir(), 'dst') });
    assert.equal(status, 400);
    assert.match(body.error, /terminal prompts disabled/);
  } finally {
    auth.close();
  }
});

test('remotesShallow and remotesUnshallow on a --depth 1 clone', async () => {
  const src = tempRepo(commits(3));
  const repo = path.join(tempDir(), 'shallow');
  git(src, 'clone', '-q', '--depth', '1', `file://${src}`, repo);
  assert.deepEqual(await callOp('remotesShallow', { repo }), { status: 200, body: { shallow: true } });
  assert.deepEqual(await callOp('remotesUnshallow', { repo }), ok);
  assert.deepEqual(await callOp('remotesShallow', { repo }), { status: 200, body: { shallow: false } });
  assert.equal(git(repo, 'rev-list', '--count', 'HEAD'), '3\n');
});

test('remotesPushTag pushes one tag only', async () => {
  const origin = bare();
  const repo = tempRepo((s) => { commits(1)(s); s.git('tag', 'v1'); s.git('tag', 'v2'); s.git('remote', 'add', 'origin', origin); });
  assert.deepEqual(await callOp('remotesPushTag', { repo, remote: 'origin', tag: 'v1' }), ok);
  assert.deepEqual(git(repo, 'ls-remote', '--tags', 'origin').trim().split('\n').map((l) => l.split('\t')[1]), ['refs/tags/v1']);
  assert.deepEqual(await callOp('remotesPushTag', { repo, remote: '-x', tag: 'v1' }), { status: 400, body: { error: 'invalid ref: -x' } });
  assert.deepEqual(await callOp('remotesPushTag', { repo, remote: '/tmp/elsewhere.git', tag: 'v1' }), { status: 400, body: { error: 'unknown remote: /tmp/elsewhere.git' } });
  assert.deepEqual(await callOp('remotesPushTag', { repo, remote: 'origin', tag: '' }), { status: 400, body: { error: 'invalid ref: ' } });
});

test('URL, name and directory validation answers 400 before git runs', async () => {
  const repo = tempRepo(commits(1));
  const bad = (body: unknown, error: string) => assert.deepEqual(body, { status: 400, body: { error } });
  bad(await callOp('remotesAdd', { repo, name: 'origin', url: '--upload-pack=touch x' }), 'invalid url: --upload-pack=touch x');
  bad(await callOp('remotesAdd', { repo, name: 'origin', url: '' }), 'invalid url: ');
  bad(await callOp('remotesAdd', { repo, name: 'origin', url: 'https://e.com/\nr' }), 'invalid url: https://e.com/\nr');
  bad(await callOp('remotesAdd', { repo, name: '-f', url: 'https://e.com/r' }), 'invalid ref: -f');
  bad(await callOp('remotesSetUrl', { repo, name: 'origin', url: 'ext::sh' }), 'invalid url: ext::sh');
  bad(await callOp('remotesRemove', { repo, name: '' }), 'invalid ref: ');
  const tmp = tempDir();
  bad(await callOp('remotesClone', { repo, url: 'ext::sh -c touch% x', dir: path.join(tmp, 'dst') }), 'invalid url: ext::sh -c touch% x');
  assert.equal(git(repo, 'remote'), '');
  assert.equal(fs.existsSync(path.join(repo, 'x')) || fs.existsSync(path.join(tmp, 'x')), false);
});

test('the branch menu shows Push Tag ▸ Push to <remote> for a tag only', () => {
  // A stub app: contribute is real, every other member is a no-op.
  const stub = new Proxy({} as App, { get: (_, k) => (k === 'contribute' ? contribute : () => {}) });
  install(stub);
  const remotes = [{ name: 'origin', url: 'o' }, { name: 'backup', url: 'b' }];
  // The branch menu reads only these ctx fields, and the Tags section adds tag to a branch.
  const ctx = (branch: Partial<Branch> & { tag?: boolean }) => ({ branch, remotes, current: 'main', branches: [], commits: [] }) as unknown as MenuCtx<'branch'>;
  const labels = (items: Resolved[]) => items.map((i) => (i === '-' ? '-' : i.label));
  const tagMenu = resolve(MENUS.branch, ctx({ name: 'v1', tag: true }));
  const at = tagMenu.findIndex((i) => i !== '-' && i.label === 'Push Tag');
  assert.deepEqual(labels(tagMenu.slice(at - 1, at + 2)), ['-', 'Push Tag', '-']);
  assert.deepEqual(labels((tagMenu[at] as ResolvedItem).items!), ['Push to origin', 'Push to backup']); // tagMenu[at] is the Push Tag submenu
  assert.equal(labels(resolve(MENUS.branch, ctx({ name: 'main', remote: false, current: true }))).includes('Push Tag'), false);
});

test('repoName takes the last URL segment minus .git', () => {
  assert.deepEqual(['/a/b/r.git/', '/a/r/.git', 'git@host:team/r.git', 'https://e.com/r', 'git@host:r.git'].map(repoName), ['r', 'r', 'r', 'r', 'r']);
});
