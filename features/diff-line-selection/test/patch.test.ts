import test from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { selectLines, splitDiff, buildPatch } from '../../../git.ts';
import { tempRepo, git } from '../../../test/helpers.ts';

test('an excluded + line is dropped and the new count shrinks', () => {
  assert.equal(selectLines('@@ -1 +1,3 @@\n one\n+two\n+three\n', new Set([1])), '@@ -1 +1,2 @@\n one\n+two\n');
});

test('an excluded - line becomes context', () => {
  assert.equal(selectLines('@@ -1,4 +1,2 @@ f\n one\n-two\n three\n-four\n', new Set([3])), '@@ -1,4 +1,3 @@ f\n one\n two\n three\n-four\n');
});

test('an excluded last + line drops its no-newline marker', () => {
  const hunk = '@@ -1 +1,3 @@\n-a\n\\ No newline at end of file\n+a\n+b\n+c\n\\ No newline at end of file\n';
  assert.equal(selectLines(hunk, new Set([0, 2, 3])), '@@ -1 +1,2 @@\n-a\n\\ No newline at end of file\n+a\n+b\n');
});

test('an excluded - line with no newline stays context with its marker', () => {
  const hunk = '@@ -1,2 +1 @@\n a\n-b\n\\ No newline at end of file\n';
  assert.equal(selectLines(hunk, new Set()), '@@ -1,2 +1,2 @@\n a\n b\n\\ No newline at end of file\n');
});

test('an excluded - line with no newline is re-added with a newline when added lines follow it', () => {
  const hunk = '@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+c\n';
  assert.equal(selectLines(hunk, new Set([3])), '@@ -1,2 +1,3 @@\n a\n-b\n\\ No newline at end of file\n+b\n+c\n');
});

test('git apply --cached --check accepts two partial hunks of one file', () => {
  const forty = (extra: Record<number, string[]> = {}) => Array.from({ length: 40 }, (_, i) => [`l${i + 1}`, ...(extra[i + 1] ?? [])]).flat().join('\n') + '\n';
  const repo = tempRepo(({ git: g, write }) => {
    write('f.txt', forty());
    g('add', '.'); g('commit', '-q', '-m', 'init');
    write('f.txt', forty({ 5: ['x1', 'x2'], 35: ['y1', 'y2'] }));
  });
  const d = splitDiff(git(repo, 'diff', '--no-color', 'HEAD', '--', 'f.txt'));
  assert.equal(d.hunks.length, 2);
  const keep = (h: string, text: string) => new Set<number>(h.split('\n').slice(1).flatMap((l, i) => (l === `+${text}` ? [i] : [])));
  const patch = buildPatch(d.header, [selectLines(d.hunks[0], keep(d.hunks[0], 'x1')), selectLines(d.hunks[1], keep(d.hunks[1], 'y2'))]);
  execFileSync('git', ['apply', '--cached', '--check', '-'], { cwd: repo, input: patch });
});
