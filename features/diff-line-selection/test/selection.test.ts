import test from 'node:test';
import assert from 'node:assert/strict';
import { changedIdx, resetFile, setHunk, setLine, prune, hunkState, commitHunks } from '../../../public/diffmodel.ts';
import type { FileSel } from '../../../public/diffmodel.ts';

// Hunk A: context, -two, +TWO, +2b, context. Hunk B: one added line.
const A = '@@ -1,3 +1,4 @@\n one\n-two\n+TWO\n+2b\n three\n', B = '@@ -9,0 +10 @@\n+ten\n';
const HUNKS = [A, B];
const fresh = () => resetFile({}, true);

function invariant(s: FileSel) {
  for (const h of s.lines.keys()) assert.equal(s.excluded.has(h), false, 'hunk in both fields');
  for (const [h, set] of s.lines) {
    assert.ok(set.size > 0, 'empty lines set');
    assert.ok(!changedIdx(h).every((i) => set.has(i)), 'full lines set');
  }
}

test('changedIdx names the +/- body lines', () => {
  assert.deepEqual(changedIdx(A), [1, 2, 3]);
});

test('every helper keeps the invariant', () => {
  const s = fresh();
  const steps = [
    () => setLine(s, A, 2, false), () => setLine(s, A, 1, false), () => setLine(s, A, 3, false), () => setLine(s, A, 3, true),
    () => setHunk(s, A, true), () => setLine(s, B, 0, false), () => setHunk(s, B, true), () => setLine(s, A, 1, false),
    () => prune(s, HUNKS), () => prune(s, [B]), () => resetFile(s, true),
  ];
  for (const step of steps) { step(); invariant(s); }
});

test('excluding every line of a hunk moves it to excluded; including one line makes it partial', () => {
  const s = fresh();
  for (const i of changedIdx(A)) setLine(s, A, i, false);
  assert.deepEqual([[...s.excluded], s.lines.size, hunkState(s, A)], [[A], 0, 'off']);
  setLine(s, A, 2, true);
  assert.deepEqual([s.excluded.size, [...s.lines.get(A)!], hunkState(s, A)], [0, [1, 3], 'partial']); // A is partial, so it has a lines set
  setHunk(s, A, true);
  assert.equal(hunkState(s, A), 'on');
});

test('prune drops gone hunks and unchecks a file with every hunk excluded', () => {
  const s = fresh();
  setLine(s, A, 1, false);
  setHunk(s, B, false);
  prune(s, [B, '@@ -1 +1 @@\n-x\n+y\n']);
  assert.equal(s.lines.size, 0);
  assert.equal(s.on, true);
  prune(s, [B]);
  assert.equal(s.on, false);
  assert.equal(s.excluded.size, 0);
});

test('commitHunks: null for a full file, the { hunk, lines } form for a partial hunk', () => {
  const s = fresh();
  assert.equal(commitHunks(s, HUNKS), null);
  setLine(s, A, 3, false);
  assert.deepEqual(commitHunks(s, HUNKS), [{ hunk: A, lines: [1, 2] }, B]);
  setHunk(s, B, false);
  assert.deepEqual(commitHunks(s, HUNKS), [{ hunk: A, lines: [1, 2] }]);
  assert.deepEqual(commitHunks(resetFile(s, false), HUNKS), []);
});
