import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

// The fields these tests read from diff and chunkRevert.
const ok = async <T = { hunks: string[]; patch: string }>(op: string, body: Record<string, unknown>) => {
  const r = await callOp<T>(op, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const LINES = Array.from({ length: 40 }, (_, i) => `${i + 1}\n`).join('');
const EDITED = LINES.replace('\n5\n', '\nfive\n').replace('\n35\n', '\nthirty-five\n');
// a.txt committed with 40 lines, then lines 5 and 35 edited in the working tree: two hunks.
const repoWith = (file = 'a.txt') => tempRepo(({ git: g, write }) => {
  write(file, LINES); g('add', '.'); g('commit', '-q', '-m', 'init'); write(file, EDITED);
});
const read = (repo: string, f: string) => fs.readFileSync(path.join(repo, f), 'utf8');

test('chunkRevert reverts one hunk in the working tree only; the undo patch restores the diff byte for byte', async () => {
  const repo = repoWith();
  const before = git(repo, 'diff');
  const { hunks } = await ok('diff', { repo, path: 'a.txt' });
  assert.equal(hunks.length, 2);
  const { patch } = await ok('chunkRevert', { repo, path: 'a.txt', hunk: hunks[0] });
  assert.equal(read(repo, 'a.txt'), LINES.replace('\n35\n', '\nthirty-five\n'));
  assert.equal(git(repo, 'diff', '--cached'), '');
  assert.equal((await ok('diff', { repo, path: 'a.txt' })).hunks.length, 1);
  await ok('chunkRevertUndo', { repo, path: 'a.txt', patch });
  assert.equal(git(repo, 'diff'), before);
});

test('a quoted (non-ASCII) path reverts and undoes', async () => {
  const repo = repoWith('文件.txt');
  const { hunks } = await ok('diff', { repo, path: '文件.txt' });
  const { patch } = await ok('chunkRevert', { repo, path: '文件.txt', hunk: hunks[1] });
  assert.equal(read(repo, '文件.txt'), LINES.replace('\n5\n', '\nfive\n'));
  await ok('chunkRevertUndo', { repo, path: '文件.txt', patch });
  assert.equal(read(repo, '文件.txt'), EDITED);
});

test('chunkRevert refuses a stale hunk and an added file, leaving them unchanged', async () => {
  const repo = repoWith();
  const { hunks } = await ok('diff', { repo, path: 'a.txt' });
  const stale = EDITED.replace('five', 'FIVE');
  fs.writeFileSync(path.join(repo, 'a.txt'), stale);
  assert.deepEqual(await callOp('chunkRevert', { repo, path: 'a.txt', hunk: hunks[0] }), { status: 400, body: { error: 'a.txt: file changed, refresh' } });
  assert.equal(read(repo, 'a.txt'), stale);

  fs.writeFileSync(path.join(repo, 'new.txt'), 'x\n');
  const added = (await ok('diff', { repo, path: 'new.txt' })).hunks[0];
  assert.deepEqual(await callOp('chunkRevert', { repo, path: 'new.txt', hunk: added }),
    { status: 400, body: { error: 'cannot revert a chunk of an added or deleted file: new.txt' } });
  assert.equal(read(repo, 'new.txt'), 'x\n');
});

test('chunkRevertUndo refuses another file\'s patch and a patch that no longer applies', async () => {
  const repo = repoWith();
  const { hunks } = await ok('diff', { repo, path: 'a.txt' });
  const { patch } = await ok('chunkRevert', { repo, path: 'a.txt', hunk: hunks[0] });
  const other = patch.replaceAll('a.txt', 'b.txt');
  assert.deepEqual(await callOp('chunkRevertUndo', { repo, path: 'a.txt', patch: other }), { status: 400, body: { error: 'invalid patch' } });
  assert.deepEqual(await callOp('chunkRevertUndo', { repo, path: 'a.txt', patch: patch + patch }), { status: 400, body: { error: 'invalid patch' } });

  const mine = LINES.replace('\n5\n', '\nmine\n').replace('\n35\n', '\nthirty-five\n');
  fs.writeFileSync(path.join(repo, 'a.txt'), mine);
  const r = await callOp<{ error: string }>('chunkRevertUndo', { repo, path: 'a.txt', patch });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /patch does not apply/);
  assert.equal(read(repo, 'a.txt'), mine);
});

test('both ops validate the path', async () => {
  const repo = repoWith();
  for (const [op, body] of [['chunkRevert', { hunk: '' }], ['chunkRevertUndo', { patch: '' }]] as const) {
    assert.deepEqual(await callOp(op, { repo, path: '../x', ...body }), { status: 400, body: { error: 'invalid path: ../x' } });
  }
});
