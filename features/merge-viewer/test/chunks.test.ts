import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChunks, createModel, isDone, apply, ignore, applyAllNonConflicting, result, counts, statusText } from '../ui/chunks.ts';
import type { Model } from '../ui/chunks.ts';

// Base lines l1..l5 (or l1..l25); edit(n, text) replaces line n. Hunks are the `git diff -U0` headers git prints.
const base = (n = 5) => Array.from({ length: n }, (_, i) => `l${i + 1}\n`).join('');
const edit = (text: string, edits: Record<number, string>) => text.split(/(?<=\n)/).map((l, i) => edits[i + 1] ?? l).join('');
const status = (m: Model) => statusText(counts(m));
const chunkSeg = (m: Model, i = 0) => m.segments.filter((s) => 'chunk' in s)[i];

// Base line 3 is `b`, yours has `Y`, theirs has `T`.
const conflict = () => {
  const b = edit(base(), { 3: 'b\n' });
  return createModel({ base: b, yours: edit(b, { 3: 'Y\n' }), theirs: edit(b, { 3: 'T\n' }), yoursHunks: [[3, 1, 3, 1]], theirsHunks: [[3, 1, 3, 1]] });
};

test('one side only: two non-conflicting chunks', () => {
  const b = base(25);
  const m = createModel({ base: b, yours: edit(b, { 3: 'Y\n' }), theirs: edit(b, { 20: 'T\n' }), yoursHunks: [[3, 1, 3, 1]], theirsHunks: [[20, 1, 20, 1]] });
  assert.deepEqual(m.chunks, [
    { baseStart: 2, baseEnd: 3, yours: ['Y\n'], theirs: undefined, conflict: false },
    { baseStart: 19, baseEnd: 20, yours: undefined, theirs: ['T\n'], conflict: false },
  ]);
  assert.equal(status(m), '2 changes. No conflicts.');
  assert.equal(result(m), b); // the result starts as base
});

test('overlap is a conflict', () => {
  const m = conflict();
  assert.equal(m.chunks.length, 1);
  assert.equal(m.chunks[0].conflict, true);
  assert.equal(status(m), 'No changes. 1 conflict.');
});

test('same change on both sides is one non-conflicting chunk', () => {
  const b = base();
  const m = createModel({ base: b, yours: edit(b, { 3: 'S\n' }), theirs: edit(b, { 3: 'S\n' }), yoursHunks: [[3, 1, 3, 1]], theirsHunks: [[3, 1, 3, 1]] });
  assert.equal(m.chunks.length, 1);
  assert.equal(m.chunks[0].conflict, false);
  assert.equal(status(m), '1 change. No conflicts.');
  applyAllNonConflicting(m);
  assert.equal(result(m), edit(b, { 3: 'S\n' }));
  assert.equal(status(m), 'No changes. No conflicts.');
});

test('touching ranges form one chunk with each side spanning it', () => {
  const b = base();
  const m = createModel({ base: b, yours: edit(b, { 3: 'Y\n' }), theirs: edit(b, { 4: 'T\n' }), yoursHunks: [[3, 1, 3, 1]], theirsHunks: [[4, 1, 4, 1]] });
  assert.deepEqual(m.chunks, [{ baseStart: 2, baseEnd: 4, yours: ['Y\n', 'l4\n'], theirs: ['l3\n', 'T\n'], conflict: true }]);
});

test('a side with two hunks inside one chunk keeps the unchanged line between them', () => {
  const b = base();
  const yours = edit(b, { 2: 'Y2\n', 4: 'Y4\n' });
  const m = createModel({ base: b, yours, theirs: edit(b, { 3: '' }), yoursHunks: [[2, 1, 2, 1], [4, 1, 4, 1]], theirsHunks: [[3, 1, 2, 0]] });
  assert.deepEqual(m.chunks, [{ baseStart: 1, baseEnd: 4, yours: ['Y2\n', 'l3\n', 'Y4\n'], theirs: ['l2\n', 'l4\n'], conflict: true }]);
});

test('both added: insertions at base line 0, pure insertion and deletion ranges', () => {
  const m = createModel({ base: '', yours: 'a\n', theirs: 'b\nc\n', yoursHunks: [[0, 0, 1, 1]], theirsHunks: [[0, 0, 1, 2]] });
  assert.deepEqual(m.chunks, [{ baseStart: 0, baseEnd: 0, yours: ['a\n'], theirs: ['b\n', 'c\n'], conflict: true }]);
  const b = base();
  const ins = createModel({ base: b, yours: edit(b, { 2: 'l2\nnew\n' }), theirs: edit(b, { 4: '' }), yoursHunks: [[2, 0, 3, 1]], theirsHunks: [[4, 1, 3, 0]] });
  assert.deepEqual(ins.chunks.map((c) => [c.baseStart, c.baseEnd, c.yours ?? c.theirs]), [[2, 2, ['new\n']], [3, 4, []]]);
  applyAllNonConflicting(ins);
  assert.equal(result(ins), 'l1\nl2\nnew\nl3\nl5\n');
});

test('apply theirs on a conflict', () => {
  const m = conflict();
  apply(m, chunkSeg(m), 'theirs');
  assert.equal(result(m).split('\n')[2], 'T');
  assert.equal(isDone(m, chunkSeg(m)), false); // yours is still pending
});

test('apply both sides of a conflict: yours then theirs, then no buttons', () => {
  const m = conflict();
  apply(m, chunkSeg(m), 'yours');
  apply(m, chunkSeg(m), 'theirs');
  assert.equal(chunkSeg(m).text, 'Y\nT\n');
  assert.equal(isDone(m, chunkSeg(m)), true);
});

test('ignore keeps the base and counts one conflict fewer', () => {
  const m = conflict();
  ignore(m, chunkSeg(m), 'yours');
  ignore(m, chunkSeg(m), 'theirs');
  assert.equal(chunkSeg(m).text, 'b\n');
  assert.equal(status(m), 'No changes. No conflicts.');
});

test('apply all non-conflicting keeps typed text and leaves conflicts pending', () => {
  const b = base(25);
  const m = createModel({
    base: b, yours: edit(b, { 3: 'Y\n', 10: 'Y10\n' }), theirs: edit(b, { 3: 'T\n', 20: 'T20\n' }),
    yoursHunks: [[3, 1, 3, 1], [10, 1, 10, 1]], theirsHunks: [[3, 1, 3, 1], [20, 1, 20, 1]],
  });
  m.segments[0].text = 'x\nl2\n'; // the user types x on line 1
  applyAllNonConflicting(m);
  const lines = result(m).split('\n');
  assert.deepEqual([lines[0], lines[2], lines[9], lines[19]], ['x', 'l3', 'Y10', 'T20']);
  assert.equal(status(m), 'No changes. 1 conflict.');
  assert.equal(isDone(m, chunkSeg(m)), false);
});

test('CRLF lines keep their endings', () => {
  const b = 'a\r\nb\r\nc\r\n', theirs = 'a\r\nT\r\nc\r\n';
  const m = createModel({ base: b, yours: b, theirs, yoursHunks: [], theirsHunks: [[2, 1, 2, 1]] });
  assert.equal(result(m), b);
  applyAllNonConflicting(m);
  assert.equal(result(m), theirs);
});

test('status line forms', () => {
  assert.equal(statusText({ changes: 0, conflicts: 0 }), 'No changes. No conflicts.');
  assert.equal(statusText({ changes: 1, conflicts: 1 }), '1 change. 1 conflict.');
  assert.equal(statusText({ changes: 3, conflicts: 2 }), '3 changes. 2 conflicts.');
});

test('buildChunks with no hunks is empty', () => {
  assert.deepEqual(buildChunks({ yours: 'a\n', theirs: 'a\n', yoursHunks: [], theirsHunks: [] }), []);
});
