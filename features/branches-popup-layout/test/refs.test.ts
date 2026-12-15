import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

// Commits and annotated tags at fixed dates, so "newest first" does not depend on the clock or on names.
const at = (date: string, fn: () => void) => { process.env.GIT_COMMITTER_DATE = date; try { fn(); } finally { delete process.env.GIT_COMMITTER_DATE; } };

function repoWithHistory() {
  return tempRepo(({ git: g, write }) => {
    at('2020-01-01T00:00:00Z', () => { write('a.txt', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'one'); g('tag', '-a', '-m', 'z', 'z-old'); });
    at('2021-01-01T00:00:00Z', () => { write('a.txt', '2\n'); g('commit', '-qam', 'two'); g('tag', '-a', '-m', 'a', 'a-new'); });
    g('branch', 'dev'); g('branch', 'old'); g('branch', 'feature/x');
    for (const r of ['dev', 'old', 'main', 'feature/x', 'dev', 'z-old', 'main']) g('checkout', '-q', r);
    g('checkout', '-q', 'HEAD~1'); // a detached entry
    g('checkout', '-q', 'main');
    g('branch', '-q', '-D', 'old');
  });
}

test('branchPopupRefs lists checked-out local branches newest first and tags by creation date', async () => {
  const repo = repoWithHistory();
  const { status, body } = await callOp('branchPopupRefs', { repo });
  assert.equal(status, 200);
  assert.deepEqual(body, { recent: ['main', 'dev', 'feature/x'], tags: ['a-new', 'z-old'] });
});

test('branchPopupRefs gives empty lists in an unborn repo', async () => {
  assert.deepEqual(await callOp('branchPopupRefs', { repo: tempRepo() }), { status: 200, body: { recent: [], tags: [] } });
});

test('branchPopupCheckout detaches at a tag or a hash and rejects bad refs', async () => {
  const repo = repoWithHistory();
  assert.equal((await callOp('branchPopupCheckout', { repo, ref: 'z-old' })).status, 200);
  assert.match(git(repo, 'status'), /HEAD detached at z-old/);
  const prev = git(repo, 'rev-parse', '--short', 'main~1').trim();
  git(repo, 'checkout', '-q', 'main');
  assert.equal((await callOp('branchPopupCheckout', { repo, ref: prev })).status, 200);
  assert.equal(git(repo, 'branch', '--show-current'), '');
  assert.equal(git(repo, 'rev-parse', '--short', 'HEAD').trim(), prev);
  assert.deepEqual(await callOp('branchPopupCheckout', { repo, ref: 'nope' }), { status: 400, body: { error: 'fatal: invalid reference: nope' } });
  assert.deepEqual(await callOp('branchPopupCheckout', { repo, ref: '--orphan' }), { status: 400, body: { error: 'invalid ref: --orphan' } });
});

test('branchPopupCheckout refuses to overwrite local changes and leaves HEAD alone', async () => {
  const repo = repoWithHistory();
  const head = git(repo, 'rev-parse', 'HEAD');
  fs.writeFileSync(`${repo}/a.txt`, 'dirty\n');
  const { status, body } = await callOp<{ error: string }>('branchPopupCheckout', { repo, ref: 'z-old' });
  assert.equal(status, 400);
  assert.match(body.error, /would be overwritten by checkout/);
  assert.equal(git(repo, 'rev-parse', 'HEAD'), head);
});
