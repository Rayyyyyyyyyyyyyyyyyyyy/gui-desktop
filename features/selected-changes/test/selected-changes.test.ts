import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RepoSetup } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { App } from '../../../public/core.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const read = (repo: string, f: string) => fs.readFileSync(path.join(repo, f), 'utf8');
const head = (repo: string) => git(repo, 'rev-parse', 'HEAD').trim();
// Applies and checks that no commit was created.
async function apply(repo: string, body: Record<string, unknown>) {
  const before = head(repo);
  const r = await callOp<{ error: string }>('selectedChangesApply', { repo, ...body });
  assert.equal(head(repo), before, 'no commit created');
  return r;
}
const ok = async (repo: string, body: Record<string, unknown>) => {
  const r = await apply(repo, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const LINES = '1\n2\n3\n4\n5\n';

// main: a, b, c at "1..5". side: commit C changes all three and adds new.txt.
const sideRepo = (local?: (write: RepoSetup['write']) => unknown) => tempRepo(({ git: g, write }) => {
  for (const f of ['a.txt', 'b.txt', 'c.txt']) write(f, LINES);
  g('add', '.'); g('commit', '-q', '-m', 'init');
  g('switch', '-q', '-c', 'side');
  for (const f of ['a.txt', 'b.txt', 'c.txt']) write(f, LINES.replace('2', `two-${f}`));
  write('new.txt', 'new\n');
  g('add', '.'); g('commit', '-q', '-m', 'C');
  g('switch', '-q', 'main');
  local?.(write);
});

test('cherry-pick two of three files and an added file', async () => {
  const repo = sideRepo();
  const c = git(repo, 'rev-parse', 'side').trim();
  await ok(repo, { hash: c, paths: ['a.txt', 'b.txt'], reverse: false });
  assert.equal(read(repo, 'a.txt'), git(repo, 'show', `${c}:a.txt`));
  assert.equal(read(repo, 'b.txt'), git(repo, 'show', `${c}:b.txt`));
  assert.equal(read(repo, 'c.txt'), LINES);
  assert.equal(fs.existsSync(path.join(repo, 'new.txt')), false);

  await ok(repo, { hash: c, paths: ['new.txt'], reverse: false });
  assert.equal(read(repo, 'new.txt'), 'new\n');
});

test('cherry-pick from the root commit recreates a deleted file', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'a\n'); write('b.txt', 'b\n'); g('add', '.'); g('commit', '-q', '-m', 'root');
    g('rm', '-q', 'a.txt'); g('commit', '-q', '-m', 'drop a');
  });
  const root = git(repo, 'rev-list', '--max-parents=0', 'HEAD').trim();
  await ok(repo, { hash: root, paths: ['a.txt'], reverse: false });
  assert.equal(read(repo, 'a.txt'), 'a\n');
});

test('cherry-pick conflicting with a local edit leaves markers and UU', async () => {
  const repo = sideRepo((write) => write('a.txt', LINES.replace('2', 'local')));
  const r = await apply(repo, { hash: git(repo, 'rev-parse', 'side').trim(), paths: ['a.txt'], reverse: false });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Applied patch to 'a\.txt' with conflicts\./);
  assert.match(read(repo, 'a.txt'), /<<<<<<< ours/);
  assert.match(git(repo, 'status', '--porcelain'), /^UU a\.txt$/m);
});

test('revert one file of HEAD, and a deletion', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', LINES); write('b.txt', LINES); write('gone.txt', 'gone\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    write('a.txt', LINES.replace('2', 'two')); write('b.txt', LINES.replace('2', 'two')); g('rm', '-q', 'gone.txt'); g('commit', '-q', '-am', 'C');
  });
  const c = head(repo);
  await ok(repo, { hash: c, paths: ['a.txt'], reverse: true });
  assert.equal(read(repo, 'a.txt'), LINES);
  assert.equal(read(repo, 'b.txt'), LINES.replace('2', 'two'));
  await ok(repo, { hash: c, paths: ['gone.txt'], reverse: true });
  assert.equal(read(repo, 'gone.txt'), 'gone\n');
});

test('revert conflicting with a later commit leaves UU', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', LINES); g('add', '.'); g('commit', '-q', '-m', 'init');
    write('a.txt', LINES.replace('2', 'two')); g('commit', '-q', '-am', 'C');
    write('a.txt', LINES.replace('2', 'deux')); g('commit', '-q', '-am', 'later');
  });
  const r = await apply(repo, { hash: git(repo, 'rev-parse', 'HEAD~1').trim(), paths: ['a.txt'], reverse: true });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Applied patch to 'a\.txt' with conflicts\./);
  assert.match(git(repo, 'status', '--porcelain'), /^UU a\.txt$/m);
});

test('input validation and an empty diff', async () => {
  const repo = sideRepo();
  const c = git(repo, 'rev-parse', 'side').trim();
  const err = async (body: Record<string, unknown>, error: string) => assert.deepEqual(await apply(repo, { hash: c, paths: ['a.txt'], reverse: false, ...body }), { status: 400, body: { error } });
  await err({ hash: 'zz' }, 'invalid hash: zz');
  await err({ paths: [] }, 'no files selected');
  await err({ paths: 'a.txt' }, 'paths must be an array');
  await err({ paths: ['../x'] }, 'invalid path: ../x');
  await err({ reverse: 'yes' }, 'reverse must be a boolean');
  await err({ paths: ['missing.txt'] }, 'no changes in the selected files');
  assert.equal(git(repo, 'status', '--porcelain'), '');
});

test('menu items hide without a commit hash and parents', async () => {
  const { install } = await import('../client.ts');
  let items: { label: string; visible(ctx: unknown): boolean }[] = [];
  // A stub app with only the contribute install() calls; its items, '-' aside, are specs with a label and visible().
  install({ contribute: (menu: string, it: unknown[]) => { if (menu === 'changesBrowser') items = it.filter((i) => i !== '-') as typeof items; } } as unknown as App);
  assert.deepEqual(items.map((i) => i.label), ['Revert Selected Changes', 'Cherry-Pick Selected Changes']);
  for (const i of items) {
    assert.equal(i.visible({ files: [] }), false);
    assert.equal(i.visible({ commit: { hash: 'abcd' } }), false);
    assert.equal(i.visible({ commit: { hash: 'abcd', parents: [] } }), true);
  }
});
