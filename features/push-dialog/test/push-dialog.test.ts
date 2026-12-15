import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { PushPreview } from '../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const commit = (repo: string, msg: string, file = `${msg}.txt`) => { fs.writeFileSync(path.join(repo, file), `${msg}\n`); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', msg); };
const bare = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-bare-'))); git(d, 'init', '-q', '--bare', '-b', 'main'); return d; };
const remoteHash = (remote: string, r: string) => git(remote, 'rev-parse', '-q', '--verify', r).trim();
const head = (repo: string, r = 'HEAD') => git(repo, 'rev-parse', r).trim();
const subjects = (body: PushPreview) => body.commits.map((c) => c.subject);

// A clone of a bare remote whose main has one commit `base`, tracking origin/main.
function cloned() {
  const remote = bare();
  const seed = tempRepo(({ git: g }) => { g('commit', '-q', '--allow-empty', '-m', 'base'); g('push', '-q', remote, 'main'); });
  fs.rmSync(seed, { recursive: true });
  return { remote, repo: clone(remote) };
}
function clone(remote: string) {
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-clone-')));
  git(repo, 'clone', '-q', remote, '.');
  return repo;
}
const preview = (repo: string, body: Record<string, unknown> = {}) => callOp<PushPreview>('pushPreview', { repo, ...body });
const push = (repo: string, body: Record<string, unknown>) => callOp<{ error: string }>('pushRun', { repo, remote: 'origin', tags: 'none', force: false, ...body });

test('preview with upstream lists the 2 outgoing commits, newest first', async () => {
  const { repo } = cloned();
  commit(repo, 'one');
  commit(repo, 'two');
  const { status, body } = await preview(repo);
  assert.equal(status, 200);
  assert.deepEqual({ ...body, commits: subjects(body) }, { branch: 'main', remote: 'origin', target: 'main', remotes: ['origin'], upstream: true, isNew: false, commits: ['two', 'one'] });
  git(repo, 'push', '-q');
  assert.deepEqual(subjects((await preview(repo)).body), []);
});

test('new branch without upstream: target is the branch name, New, only its own commit', async () => {
  const { repo } = cloned();
  git(repo, 'switch', '-q', '-c', 'feat');
  commit(repo, 'mine');
  const { body } = await preview(repo);
  assert.deepEqual([body.remote, body.target, body.upstream, body.isNew, subjects(body)], ['origin', 'feat', false, true, ['mine']]);
});

test('edited target recomputes the list', async () => {
  const { repo } = cloned();
  commit(repo, 'one');
  const { body } = await preview(repo, { remote: 'origin', target: 'release' });
  assert.deepEqual([body.target, body.isNew, subjects(body)], ['release', true, ['one']]);
});

test('detached, unborn and remote-less repos cannot push', async () => {
  const { repo } = cloned();
  git(repo, 'switch', '-q', '--detach');
  assert.deepEqual(await preview(repo), { status: 400, body: { error: 'Cannot push: HEAD is detached' } });
  assert.deepEqual(await preview(tempRepo()), { status: 400, body: { error: 'Empty repository' } });
  const local = tempRepo(({ git: g }) => g('commit', '-q', '--allow-empty', '-m', 'x'));
  assert.deepEqual(await preview(local), { status: 400, body: { error: 'no remote configured' } });
});

test('run sets the upstream when there is none, and pushes to an edited target', async () => {
  const { remote, repo } = cloned();
  git(repo, 'switch', '-q', '-c', 'feat');
  commit(repo, 'mine');
  assert.equal((await push(repo, { target: 'feat' })).status, 200);
  assert.equal(remoteHash(remote, 'refs/heads/feat'), head(repo));
  assert.equal(git(repo, 'rev-parse', '--abbrev-ref', 'feat@{u}').trim(), 'origin/feat');
  commit(repo, 'more');
  assert.equal((await push(repo, { target: 'release' })).status, 200);
  assert.equal(remoteHash(remote, 'refs/heads/release'), head(repo));
  assert.equal(remoteHash(remote, 'refs/heads/feat'), head(repo, 'HEAD~1'));
  assert.equal(git(repo, 'rev-parse', '--abbrev-ref', 'feat@{u}').trim(), 'origin/feat');
});

test('tags: all pushes a lightweight tag', async () => {
  const { remote, repo } = cloned();
  git(repo, 'tag', 'v1');
  assert.equal((await push(repo, { target: 'main', tags: 'all' })).status, 200);
  assert.match(git(remote, 'show-ref', '--tags'), /refs\/tags\/v1$/m);
});

test('rejected non-fast-forward leaves the remote unchanged', async () => {
  const { remote, repo } = cloned();
  const other = clone(remote);
  commit(other, 'theirs');
  git(other, 'push', '-q');
  commit(repo, 'mine');
  const before = remoteHash(remote, 'main');
  const res = await push(repo, { target: 'main' });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /rejected/);
  assert.equal(remoteHash(remote, 'main'), before);
});

test('force with lease after amend; a stale lease is rejected', async () => {
  const { remote, repo } = cloned();
  commit(repo, 'one');
  git(repo, 'push', '-q');
  git(repo, 'commit', '-q', '--amend', '-m', 'one amended');
  assert.equal((await push(repo, { target: 'main', force: true })).status, 200);
  assert.equal(remoteHash(remote, 'main'), head(repo));

  const other = clone(remote);
  commit(other, 'theirs');
  git(other, 'push', '-q');
  git(repo, 'commit', '-q', '--amend', '-m', 'again');
  const res = await push(repo, { target: 'main', force: true });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /stale info/);
  assert.equal(remoteHash(remote, 'main'), head(other));
});

test('validates remote, target, tags and force', async () => {
  const { repo } = cloned();
  assert.deepEqual(await push(repo, { target: '--delete' }), { status: 400, body: { error: 'invalid ref: --delete' } });
  assert.deepEqual(await push(repo, { target: 'main', tags: 'some' }), { status: 400, body: { error: 'invalid tags mode: some' } });
  assert.deepEqual(await push(repo, { target: 'main', force: 'yes' }), { status: 400, body: { error: 'invalid force: yes' } });
  assert.deepEqual(await push(repo, { remote: '-o', target: 'main' }), { status: 400, body: { error: 'invalid ref: -o' } });
  const elsewhere = path.join(os.tmpdir(), 'not-a-remote.git');
  assert.deepEqual(await push(repo, { remote: elsewhere, target: 'main' }), { status: 400, body: { error: `unknown remote: ${elsewhere}` } });
  assert.deepEqual(await preview(repo, { target: '--all' }), { status: 400, body: { error: 'invalid ref: --all' } });
});
