import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatus, parseLog, parseBranches, parseNameStatus, splitDiff, buildPatch } from '../git.js';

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

import { layout } from '../public/graph.js';

test('graph layout puts a merged branch in its own lane', () => {
  const rows = layout([
    { hash: 'M', parents: ['B', 'C'] },
    { hash: 'C', parents: ['A'] },
    { hash: 'B', parents: ['A'] },
    { hash: 'A', parents: [] },
  ]);
  assert.deepEqual(rows.map((r) => r.col), [0, 1, 0, 1]);
  const bottoms = (r) => r.edges.filter((e) => e[1] === 0.5);
  assert.deepEqual(bottoms(rows[0]), [[0, 0.5, 0, 1], [0, 0.5, 1, 1]]); // merge row: 2 bottom edges
  assert.deepEqual(rows[2].edges, [[0, 0, 0, 0.5], [1, 0, 1, 0.5], [0, 0.5, 1, 1], [1, 0.5, 1, 1]]); // B joins the lane A continues in
  assert.deepEqual(rows[3].edges, [[1, 0, 1, 0.5]]); // root ends its lane
});
