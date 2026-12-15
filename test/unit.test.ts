import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatus, parseLog, parseBranches, parseNameStatus, splitDiff, buildPatch } from '../git.ts';

test('parseStatus maps porcelain codes to kinds', () => {
  const out = ' M a.txt\0M  b.txt\0A  c.txt\0 D d.txt\0?? dir/e f.txt\0AM g.txt\0';
  assert.deepEqual(parseStatus(out), [
    { path: 'a.txt', kind: 'M' }, { path: 'b.txt', kind: 'M' }, { path: 'c.txt', kind: 'A' },
    { path: 'd.txt', kind: 'D' }, { path: 'dir/e f.txt', kind: '?' }, { path: 'g.txt', kind: 'M' },
  ]);
  assert.deepEqual(parseStatus(''), []);
});

test('parseLog splits records, parents and refs', () => {
  const out = 'h2\x1fh1 h0\x1fAnn\x1fa@x\x1f100\x1fHEAD -> main, origin/main, tag: v1\x1fMerge it\x1e\n' +
    'h1\x1f\x1fBob\x1fb@x\x1f50\x1f\x1finit\x1e\n';
  assert.deepEqual(parseLog(out), [
    { hash: 'h2', parents: ['h1', 'h0'], author: 'Ann', email: 'a@x', time: 100, refs: ['HEAD', 'main', 'origin/main', 'tag: v1'], subject: 'Merge it' },
    { hash: 'h1', parents: [], author: 'Bob', email: 'b@x', time: 50, refs: [], subject: 'init' },
  ]);
  assert.deepEqual(parseLog(''), []);
});

test('parseBranches skips remote HEAD and flags current', () => {
  const out = 'refs/heads/main\tmain\t*\torigin/main\t[ahead 1]\nrefs/remotes/origin/HEAD\torigin\t\t\t\nrefs/remotes/origin/x\torigin/x\t\t\t\n';
  assert.deepEqual(parseBranches(out), [
    { name: 'main', remote: false, current: true, upstream: 'origin/main', track: '[ahead 1]' },
    { name: 'origin/x', remote: true, current: false, upstream: '', track: '' },
  ]);
});

test('parseNameStatus pairs status and path', () => {
  assert.deepEqual(parseNameStatus('M\0a\0A\0b c\0D\0d\0'), [{ path: 'a', kind: 'M' }, { path: 'b c', kind: 'A' }, { path: 'd', kind: 'D' }]);
});

const DIFF = 'diff --git a/f b/f\nindex 1..2 100644\n--- a/f\n+++ b/f\n@@ -1,2 +1,2 @@\n-a\n+A\n b\n@@ -9,2 +9,2 @@\n y\n-z\n+Z\n\\ No newline at end of file\n';

test('splitDiff separates header and hunks; buildPatch rejoins a subset', () => {
  const d = splitDiff(DIFF);
  assert.equal(d.header, 'diff --git a/f b/f\nindex 1..2 100644\n--- a/f\n+++ b/f\n');
  assert.deepEqual(d.hunks, ['@@ -1,2 +1,2 @@\n-a\n+A\n b\n', '@@ -9,2 +9,2 @@\n y\n-z\n+Z\n\\ No newline at end of file\n']);
  assert.equal(d.binary, false);
  assert.equal(buildPatch(d.header, [d.hunks[1]]), d.header + d.hunks[1]);
  assert.equal(buildPatch('h\n', ['@@ x']), 'h\n@@ x\n');
  assert.deepEqual(splitDiff(''), { header: '', hunks: [], binary: false });
  assert.equal(splitDiff('diff --git a/i b/i\nBinary files a/i and b/i differ\n').binary, true);
});

import { layout } from '../public/graph.ts';
import type { GraphRow } from '../public/graph.ts';

test('graph layout puts a merged branch in its own lane', () => {
  const rows = layout([
    { hash: 'M', parents: ['B', 'C'] },
    { hash: 'C', parents: ['A'] },
    { hash: 'B', parents: ['A'] },
    { hash: 'A', parents: [] },
  ]);
  assert.deepEqual(rows.map((r) => r.col), [0, 1, 0, 1]);
  const bottoms = (r: GraphRow) => r.edges.filter((e) => e[1] === 0.5);
  assert.deepEqual(bottoms(rows[0]), [[0, 0.5, 0, 1], [0, 0.5, 1, 1]]); // merge row: 2 bottom edges
  assert.deepEqual(rows[2].edges, [[0, 0, 0, 0.5], [1, 0, 1, 0.5], [0, 0.5, 1, 1], [1, 0.5, 1, 1]]); // B joins the lane A continues in
  assert.deepEqual(rows[3].edges, [[1, 0, 1, 0.5]]); // root ends its lane
});

import { resolve, MENUS, splitRemote, githubUrl, reachable } from '../public/menu.ts';
import type { MenuCtx, Resolved, ResolvedItem } from '../public/menu.ts';
import type { Branch, Commit } from '../git.ts';

const labels = (items: Resolved[] | undefined) => items!.map((i) => (i === '-' ? '-' : i.label));
// The tests below index rows they know are items, not '-'.
const item = (r: Resolved) => r as ResolvedItem;

test('resolve evaluates labels, visible and enabled, and collapses separators', () => {
  const items = resolve<{ x: string }>(['-', { label: 'a' }, '-', '-', { label: 'hidden', visible: () => false }, '-',
    (ctx) => [{ label: (c) => c.x, enabled: () => false, items: [{ label: 'sub' }, '-'] }], '-'], { x: 'X' });
  assert.deepEqual(labels(items), ['a', '-', 'X']);
  assert.equal(item(items[0]).enabled, true);
  assert.equal(item(items[2]).enabled, false);
  assert.deepEqual(labels(item(items[2]).items), ['sub']);
  assert.deepEqual(resolve(items, {}).map((i) => (i as { label?: string }).label ?? i), labels(items)); // '-' has no label // resolving twice is a no-op
});

test('branch menu shows WebStorm items for local-current, local-other and remote refs', () => {
  const remotes = [{ name: 'origin', url: 'git@github.com:me/repo.git' }];
  // The branch menu reads only these ctx fields.
  const menu = (branch: Partial<Branch>) => labels(resolve(MENUS.branch, { current: 'main', remotes, branch } as MenuCtx<'branch'>));
  assert.deepEqual(menu({ name: 'main', remote: false, upstream: 'origin/main' }), ["New Branch from 'main'…", '-', 'Update', 'Push…', '-', 'Rename…']);
  assert.deepEqual(menu({ name: 'feat', remote: false, upstream: '' }), [
    'Checkout', "New Branch from 'feat'…", "Checkout and Rebase onto 'main'", '-', "Rebase 'main' onto 'feat'", "Merge 'feat' into 'main'", '-', 'Push…', '-', 'Rename…', 'Delete']);
  assert.deepEqual(menu({ name: 'origin/feat', remote: true, upstream: '' }), [
    'Checkout', "New Branch from 'origin/feat'…", '-', "Rebase 'main' onto 'origin/feat'", "Merge 'origin/feat' into 'main'", '-',
    "Pull into 'main' Using Rebase", "Pull into 'main' Using Merge", '-', 'Delete']);
});

test('commit menu enables HEAD-only items and nests branch menus', () => {
  const commits = [{ hash: 'c2', parents: ['c1'], refs: ['HEAD', 'main'] }, { hash: 'c1', parents: [], refs: ['feat', 'origin/feat'] }];
  const branches = [{ name: 'main', remote: false, upstream: 'origin/main' }, { name: 'feat', remote: false, upstream: '' }, { name: 'origin/feat', remote: true, upstream: '' }];
  // The commit menu reads only these ctx fields.
  const ctx = (commit: Partial<Commit>) => ({ commit, commits, branches, current: 'main', headHash: 'c2', upstream: 'origin/main', remotes: [{ name: 'origin', url: '/tmp/x' }] }) as unknown as MenuCtx<'commit'>;
  const enabled = (items: Resolved[]) => Object.fromEntries(items.filter((i) => i !== '-').map((i) => [i.label, i.enabled]));
  const head = enabled(resolve(MENUS.commit, ctx(commits[0])));
  assert.deepEqual([head['Cherry-Pick'], head['Undo Commit…'], head['Edit Commit Message…'], head['Push All up to Here…'], head['Go to Child Commit']], [false, true, true, true, false]);
  const root = resolve(MENUS.commit, ctx(commits[1]));
  assert.deepEqual(labels(root), ['Copy Revision Number', 'Cherry-Pick', '-', 'Checkout', '-', 'Reset Current Branch to Here…', 'Revert Commit', 'Undo Commit…', '-',
    'Edit Commit Message…', 'Push All up to Here…', '-', "Branch 'feat'", "Branch 'origin/feat'", 'New Branch…', 'New Tag…', '-', 'Go to Child Commit', 'Go to Parent Commit']);
  assert.deepEqual(labels(item(root[3]).items), ['feat', "Checkout Revision 'c1'"]);
  assert.deepEqual(labels(item(root[12]).items).slice(0, 2), ['Checkout', "New Branch from 'feat'…"]);
  assert.deepEqual([enabled(root)['Undo Commit…'], enabled(root)['Go to Parent Commit'], enabled(root)['Push All up to Here…']], [false, false, true]);
});

test('menu helpers: remote split, GitHub URL, reachability', () => {
  const remotes = [{ name: 'origin', url: 'https://github.com/me/repo.git' }, { name: 'origin/x', url: 'ssh://git@github.com/o/r' }];
  assert.deepEqual(splitRemote('origin/x/feat', remotes), { remote: 'origin/x', branch: 'feat' });
  assert.deepEqual(splitRemote('nope/feat', remotes), {});
  assert.equal(githubUrl(remotes), 'https://github.com/me/repo');
  assert.equal(githubUrl([{ url: 'git@github.com:o/r.git' }]), 'https://github.com/o/r');
  assert.equal(githubUrl([{ url: 'https://notgithub.com/o/r' }, { url: 'https://github.example.com/o/r' }]), undefined);
  const commits = [{ hash: 'b', parents: ['a'] }, { hash: 'x', parents: ['a'] }, { hash: 'a', parents: [] }];
  assert.equal(reachable(commits, 'b', 'a'), true);
  assert.equal(reachable(commits, 'b', 'x'), false);
});

test('parseStatus marks unmerged pairs as conflicts (U)', () => {
  const out = ['UU both.txt', 'AA added.txt', 'DU gone.txt', ' M plain.txt'].join('\0') + '\0';
  assert.deepEqual(parseStatus(out).map((c) => c.kind), ['U', 'U', 'U', 'M']);
});
