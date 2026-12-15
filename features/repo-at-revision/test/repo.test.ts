import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { parseTree } from '../server.ts';
import type { TreeEntry } from '../server.ts';
import type { RunningServer } from '../../../server.ts';

test('parseTree reads blobs in folders and submodules', () => {
  const out = '100644 blob aaaa\ta.txt\x00100644 blob bbbb\tsrc/b c.js\x00160000 commit cccc\tvendor/lib\x00';
  assert.deepEqual(parseTree(out), [
    { path: 'a.txt', type: 'blob', object: 'aaaa' },
    { path: 'src/b c.js', type: 'blob', object: 'bbbb' },
    { path: 'vendor/lib', type: 'commit', object: 'cccc' },
  ]);
  assert.deepEqual(parseTree(''), []);
});

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('repoAtRevisionTree and repoAtRevisionFile read a commit and validate input', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'one\n'); write('src/b.js', 'b\n'); write('img.bin', 'x\x00y'); g('add', '.'); g('commit', '-q', '-m', 'C1');
    write('a.txt', 'two\n'); write('c.txt', 'c\n'); g('add', '.'); g('commit', '-q', '-m', 'C2');
  });
  const c1 = git(repo, 'rev-parse', 'HEAD~1').trim();

  const tree = await callOp<TreeEntry[]>('repoAtRevisionTree', { repo, hash: c1 });
  assert.equal(tree.status, 200);
  assert.deepEqual(tree.body.map((e) => [e.path, e.type]), [['a.txt', 'blob'], ['img.bin', 'blob'], ['src/b.js', 'blob']]);

  assert.deepEqual(await callOp('repoAtRevisionFile', { repo, hash: c1, path: 'a.txt' }), { status: 200, body: { text: 'one\n', binary: false } });
  assert.deepEqual(await callOp('repoAtRevisionFile', { repo, hash: c1, path: 'img.bin' }), { status: 200, body: { text: '', binary: true } });

  const missing = await callOp<{ error: string }>('repoAtRevisionFile', { repo, hash: c1, path: 'c.txt' });
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /c\.txt/);

  assert.deepEqual(await callOp('repoAtRevisionTree', { repo, hash: 'HEAD' }), { status: 400, body: { error: 'invalid hash: HEAD' } });
  assert.deepEqual(await callOp('repoAtRevisionFile', { repo, hash: c1, path: '../x' }), { status: 400, body: { error: 'invalid path: ../x' } });
});
