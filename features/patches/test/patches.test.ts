import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import type { RepoSetup } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { PatchFile } from '../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

const ok = async <T = unknown>(op: string, body: Record<string, unknown>) => {
  const r = await callOp<T>(op, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const read = (repo: string, f: string) => fs.readFileSync(path.join(repo, f));
const apply = (repo: string, patch: string, ...args: string[]) => execFileSync('git', ['apply', ...args, '-'], { cwd: repo, input: patch, encoding: 'utf8' });
// A second repo at the same commit as repo, with no local changes.
function cloneAt(repo: string, rev = 'HEAD') {
  const dir = tempRepo();
  git(dir, 'fetch', '-q', repo, rev);
  git(dir, 'reset', '-q', '--hard', 'FETCH_HEAD');
  return dir;
}
const LINES = '1\n2\n3\n4\n5\n6\n7\n';
const base = (setup?: (r: Pick<RepoSetup, 'git' | 'write'>) => unknown) => tempRepo(({ git: g, write }) => { write('f', LINES); g('add', '.'); g('commit', '-q', '-m', 'init'); setup?.({ git: g, write }); });

test('patchLocal: modified, untracked and binary files apply in a clone at HEAD', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]);
  const png2 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 9, 8, 7, 6]);
  const repo = tempRepo(({ dir, git: g, write }) => {
    write('a.txt', 'a\n'); fs.writeFileSync(path.join(dir, 'img.png'), png); g('add', '.'); g('commit', '-q', '-m', 'init');
    write('a.txt', 'a2\n'); write('b.txt', 'b\n'); write('c.txt', 'c\n'); fs.writeFileSync(path.join(dir, 'img.png'), png2);
  });
  const { patch } = await ok<{ patch: string }>('patchLocal', { repo, paths: ['a.txt', 'b.txt', 'img.png'] });
  assert.match(patch, /GIT binary patch/);
  assert.match(patch, /a\/a\.txt/);
  assert.doesNotMatch(patch, /c\.txt/);
  const clone = cloneAt(repo);
  apply(clone, patch, '--check');
  apply(clone, patch);
  assert.equal(read(clone, 'a.txt').toString(), 'a2\n');
  assert.equal(read(clone, 'b.txt').toString(), 'b\n');
  assert.deepEqual(read(clone, 'img.png'), png2);
  assert.deepEqual(await callOp('patchLocal', { repo, paths: ['../x'] }), { status: 400, body: { error: 'invalid path: ../x' } });
});

test('patchCommits: one commit, two commits oldest first, and a root commit', async () => {
  const repo = base(({ git: g, write }) => {
    write('f', LINES.replace('2', 'two')); g('commit', '-q', '-am', 'c1');
    write('f', LINES.replace('2', 'two').replace('6', 'six')); g('commit', '-q', '-am', 'c2');
  });
  const [c2, c1, root] = git(repo, 'rev-list', 'HEAD').trim().split('\n');

  const one = (await ok<{ patch: string }>('patchCommits', { repo, hashes: [c2] })).patch;
  assert.equal(one, git(repo, 'diff', '--binary', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', `${c2}^`, c2));
  const atC1 = cloneAt(repo, c1);
  apply(atC1, one, '--check');

  const two = (await ok<{ patch: string }>('patchCommits', { repo, hashes: [c2, c1] })).patch;
  assert.ok(two.indexOf('+two') < two.indexOf('+six'), 'oldest commit first');
  const atRoot = cloneAt(repo, root);
  apply(atRoot, two);
  assert.equal(read(atRoot, 'f').toString(), git(repo, 'show', `${c2}:f`));

  const first = (await ok<{ patch: string }>('patchCommits', { repo, hashes: [root] })).patch;
  assert.match(first, /^diff --git a\/f b\/f\nnew file mode 100644\n/);
  assert.match(first, /--- \/dev\/null\n\+\+\+ b\/f\n/);

  assert.deepEqual(await callOp('patchCommits', { repo, hashes: ['-x'] }), { status: 400, body: { error: 'invalid hash: -x' } });
  assert.equal((await callOp('patchCommits', { repo, hashes: [] })).status, 400);
});

const NEW_FILE = (p: string) => `diff --git a/${p} b/${p}\nnew file mode 100644\n--- /dev/null\n+++ b/${p}\n@@ -0,0 +1 @@\n+x\n`;

test('patchCheck: file counts, path validation, empty and invalid input', async () => {
  const repo = base();
  const src = base(({ git: g, write }) => { write('f', LINES.replace('2', 'two')); write('g', 'g\n'); g('add', '-N', 'g'); });
  const { patch } = await ok<{ patch: string }>('patchLocal', { repo: src, paths: ['f', 'g'] });
  assert.deepEqual(await ok<{ files: PatchFile[] }>('patchCheck', { repo, patch }), { files: [{ path: 'f', added: 1, removed: 1 }, { path: 'g', added: 1, removed: 0 }] });

  const rename = 'diff --git a/../evil b/ok\nsimilarity index 100%\nrename from ../evil\nrename to ok\n';
  for (const bad of [NEW_FILE('../evil'), rename]) {
    assert.deepEqual(await callOp('patchCheck', { repo, patch: bad }), { status: 400, body: { error: 'invalid path: ../evil' } });
  }
  assert.deepEqual(await callOp('patchCheck', { repo, patch: '' }), { status: 400, body: { error: 'patch is empty' } });
  assert.deepEqual(await callOp('patchApply', { repo, patch: 5 }), { status: 400, body: { error: 'patch is empty' } });
  const hello = await callOp<{ error: string }>('patchCheck', { repo, patch: 'hello\n' });
  assert.equal(hello.status, 400);
  assert.match(hello.body.error, /No valid patches in input \(allow with "--allow-empty"\)/);
  assert.equal(git(repo, 'status', '--porcelain'), '');
});

test('patchApply: clean 3-way next to an unrelated local edit, and a new file', async () => {
  const src = base(({ git: g, write }) => { write('f', LINES.replace('2', 'two')); write('g', 'g\n'); g('add', '-N', 'g'); });
  const { patch } = await ok<{ patch: string }>('patchLocal', { repo: src, paths: ['f', 'g'] });
  const repo = base(({ write }) => write('f', LINES.replace('5', 'five')));
  await ok('patchApply', { repo, patch });
  assert.equal(read(repo, 'f').toString(), LINES.replace('2', 'two').replace('5', 'five'));
  assert.equal(read(repo, 'g').toString(), 'g\n');
  assert.match(git(repo, 'status', '--porcelain'), /^M {2}f$/m);
});

test('patchApply: a conflict leaves markers and UU; a .git path is refused', async () => {
  const src = base(({ write }) => write('f', LINES.replace('2', 'two')));
  const { patch } = await ok<{ patch: string }>('patchLocal', { repo: src, paths: ['f'] });
  const repo = base(({ write }) => write('f', LINES.replace('2', 'deux')));
  const r = await callOp<{ error: string }>('patchApply', { repo, patch });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Applied patch to 'f' with conflicts\./);
  assert.match(read(repo, 'f').toString(), /<<<<<<< ours/);
  assert.match(git(repo, 'status', '--porcelain'), /^UU f$/m);

  const clean = base();
  const hook = await callOp<{ error: string }>('patchApply', { repo: clean, patch: NEW_FILE('.git/hooks/x') });
  assert.equal(hook.status, 400);
  assert.match(hook.body.error, /invalid path '\.git\/hooks\/x'/);
  assert.equal(fs.existsSync(path.join(clean, '.git/hooks/x')), false);
});
