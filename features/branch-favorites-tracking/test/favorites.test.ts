import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const repoWithCommit = () => tempRepo(({ git: g, write }) => { write('a.txt', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'one'); });
const file = (repo: string) => path.join(repo, '.git', 'gui-desktop.json');
const set = (repo: string, refname: unknown, on: unknown) => callOp<string[]>('branchFavoritesSet', { repo, refname, on });

test('branchFavoritesGet gives main and master until the first save, and Set adds, removes and persists', async () => {
  const repo = repoWithCommit();
  assert.deepEqual(await callOp('branchFavoritesGet', { repo }), { status: 200, body: ['refs/heads/main', 'refs/heads/master'] });
  assert.deepEqual((await set(repo, 'refs/heads/dev', true)).body, ['refs/heads/main', 'refs/heads/master', 'refs/heads/dev']);
  assert.deepEqual((await set(repo, 'refs/heads/dev', true)).body, ['refs/heads/main', 'refs/heads/master', 'refs/heads/dev']);
  assert.deepEqual((await set(repo, 'refs/heads/main', false)).body, ['refs/heads/master', 'refs/heads/dev']);
  assert.deepEqual(JSON.parse(fs.readFileSync(file(repo), 'utf8')), { favorites: ['refs/heads/master', 'refs/heads/dev'] });
  assert.deepEqual((await callOp('branchFavoritesGet', { repo })).body, ['refs/heads/master', 'refs/heads/dev']);
  assert.deepEqual((await set(repo, 'refs/remotes/origin/dev', true)).body.at(-1), 'refs/remotes/origin/dev');
});

test('branchFavoritesSet rejects anything but a branch ref name and a boolean', async () => {
  const repo = repoWithCommit();
  for (const [refname, on] of [['refs/tags/v1', true], ['dev', true], ['refs/heads/', true], [42, true], ['refs/heads/dev', 'yes'], ['refs/heads/dev', undefined]]) {
    assert.deepEqual(await set(repo, refname, on), { status: 400, body: { error: 'invalid favorite' } }, `${refname} ${on}`);
  }
  assert.equal(fs.existsSync(file(repo)), false);
});

test('a file that is not valid JSON fails both ops and stays unchanged; other keys are kept', async () => {
  const repo = repoWithCommit();
  for (const bad of ['{oops', '[]', 'null']) {
    fs.writeFileSync(file(repo), bad);
    const error = { status: 400, body: { error: 'gui-desktop.json is not valid JSON' } };
    assert.deepEqual(await callOp('branchFavoritesGet', { repo }), error);
    assert.deepEqual(await set(repo, 'refs/heads/dev', true), error);
    assert.equal(fs.readFileSync(file(repo), 'utf8'), bad);
  }
  fs.writeFileSync(file(repo), '{"otherFeature":{"x":1}}');
  await set(repo, 'refs/heads/dev', true);
  assert.deepEqual(JSON.parse(fs.readFileSync(file(repo), 'utf8')), { otherFeature: { x: 1 }, favorites: ['refs/heads/main', 'refs/heads/master', 'refs/heads/dev'] });
});

test('from a linked worktree the file lands in the common dir', async () => {
  const repo = repoWithCommit();
  const wt = `${repo}-wt`;
  git(repo, 'worktree', 'add', '-q', '-b', 'side', wt);
  assert.equal((await set(fs.realpathSync(wt), 'refs/heads/side', true)).status, 200);
  assert.deepEqual(JSON.parse(fs.readFileSync(file(repo), 'utf8')).favorites.at(-1), 'refs/heads/side');
  assert.equal(fs.existsSync(path.join(repo, '.git', 'worktrees', 'side', 'gui-desktop.json')), false);
  assert.deepEqual((await callOp<string[]>('branchFavoritesGet', { repo })).body.at(-1), 'refs/heads/side');
});
