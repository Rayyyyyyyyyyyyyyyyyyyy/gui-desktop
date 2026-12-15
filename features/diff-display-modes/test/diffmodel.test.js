import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, pairs, wordRanges, sameIgnoring, fragments, paint, parseView } from '../../../public/diffmodel.js';

// a.txt has line1…line40; lines 5 and 35 changed.
const ctx = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => ` line${a + k}\n`).join('');
const HUNKS = [
  `@@ -2,7 +2,7 @@\n${ctx(2, 4)}-line5\n+line five\n${ctx(6, 8)}`,
  `@@ -32,7 +32,7 @@\n${ctx(32, 34)}-line35\n+line thirty-five\n${ctx(36, 38)}`,
];

test('rows numbers both sides and indexes the hunk body, skipping the no-newline marker', () => {
  const r = rows('@@ -1,2 +1,2 @@ f\n a\n-b\n\\ No newline at end of file\n+c\n\\ No newline at end of file\n');
  assert.deepEqual(r, [
    { kind: 'ctx', old: 1, new: 1, text: 'a', idx: 0 },
    { kind: 'del', old: 2, text: 'b', idx: 1 },
    { kind: 'add', new: 2, text: 'c', idx: 3 },
  ]);
});

test('pairs a run of removed lines with the following run of added lines', () => {
  const r = rows('@@ -1,4 +1,3 @@\n x\n-a\n-b\n-c\n+A\n y\n');
  const p = pairs(r).map(([l, rt]) => [l?.text ?? null, rt?.text ?? null]);
  assert.deepEqual(p, [['x', 'x'], ['a', 'A'], ['b', null], ['c', null], ['y', 'y']]);
  const q = pairs(rows('@@ -1,1 +1,3 @@\n-a\n+A\n+B\n+C\n')).map(([l, rt]) => [l?.text ?? null, rt?.text ?? null]);
  assert.deepEqual(q, [['a', 'A'], [null, 'B'], [null, 'C']]);
});

test('wordRanges marks only the changed token', () => {
  const [a, b] = wordRanges('const total = 1;', 'const total = 2;', 'none');
  assert.deepEqual(a, [{ start: 14, end: 15, cls: 'word' }]);
  assert.deepEqual(b, [{ start: 14, end: 15, cls: 'word' }]);
  // Whitespace tokens are marked unless whitespace is ignored.
  assert.deepEqual(wordRanges('a b', 'a  b', 'none'), [[{ start: 1, end: 2, cls: 'word' }], [{ start: 1, end: 3, cls: 'word' }]]);
  assert.deepEqual(wordRanges('a b', 'a  b', 'trim'), [[], []]);
  assert.deepEqual(wordRanges('a '.repeat(600), 'b '.repeat(600), 'none'), [[], []]); // over the cap
});

test('sameIgnoring compares trimmed or whitespace-free text', () => {
  assert.equal(sameIgnoring('  return x;', '    return x;', 'none'), false);
  assert.equal(sameIgnoring('  return x;', '    return x;', 'trim'), true);
  assert.equal(sameIgnoring('return x;', 'return  x;', 'trim'), false);
  assert.equal(sameIgnoring('return x;', 'return  x;', 'all'), true);
});

test('fragments count unchanged lines around hunks', () => {
  assert.deepEqual(fragments(HUNKS, 40), [
    { before: 0, oldStart: 1, newStart: 1, count: 1 },
    { before: 1, oldStart: 9, newStart: 9, count: 23 },
    { before: 2, oldStart: 39, newStart: 39, count: 2 },
  ]);
  assert.deepEqual(fragments(HUNKS, null).map((f) => f.count), [1, 23]);
  assert.deepEqual(fragments(['@@ -0,0 +1,2 @@\n+a\n+b\n'], 2), []); // new file
});

test('paint escapes text and nests overlapping ranges', () => {
  assert.equal(paint('a<b', []), 'a&#60;b');
  assert.equal(paint('abcd', [{ start: 0, end: 3, cls: 'x' }, { start: 2, end: 4, cls: 'y' }]),
    '<span class="x">ab</span><span class="x"><span class="y">c</span></span><span class="y">d</span>');
});

test('parseView keeps legal stored fields and defaults the rest', () => {
  assert.deepEqual(parseView({ viewer: 'tabs', collapse: false }), { viewer: 'side-by-side', whitespace: 'none', highlight: 'words', collapse: false });
  assert.deepEqual(parseView(undefined), { viewer: 'side-by-side', whitespace: 'none', highlight: 'words', collapse: true });
  assert.deepEqual(parseView({ viewer: 'unified', whitespace: 'all', highlight: 'lines', collapse: 'no' }), { viewer: 'unified', whitespace: 'all', highlight: 'lines', collapse: true });
});
