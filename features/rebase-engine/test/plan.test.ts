import test from 'node:test';
import assert from 'node:assert/strict';
import { todo, validate, messages, rewritten, linearRange, draft } from '../ui/plan.ts';
import type { Action, Row } from '../ui/plan.ts';

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
const row = (action: Action, hash: string, message = hash[0]): Row => ({ action, hash, message });
const plan = (...rows: Row[]) => ({ base: 'f'.repeat(40), rows });

test('todo: one line per row in order, full hashes', () => {
  assert.equal(todo(plan(row('pick', A), row('reword', B), row('drop', C))), `pick ${A}\nreword ${B}\ndrop ${C}\n`);
});

test('validate: squash and fixup need an earlier non-drop row; reword and squash need a message', () => {
  assert.equal(validate(plan(row('drop', A), row('squash', B))), 'cannot squash bbbbbbbb without a previous commit');
  assert.equal(validate(plan(row('fixup', A), row('pick', B))), 'cannot fixup aaaaaaaa without a previous commit');
  assert.equal(validate(plan(row('pick', A), row('drop', B), row('squash', C))), null);
  assert.equal(validate(plan(row('reword', A, ' \n'))), 'commit message is empty: aaaaaaaa');
  assert.equal(validate(plan(row('pick', A), row('squash', B, ''))), 'commit message is empty: bbbbbbbb');
  assert.equal(validate(plan(row('pick', A), row('fixup', B, ''))), null);
});

test('messages: rewords by hash, squash groups by their last row', () => {
  assert.deepEqual(messages(plan(row('pick', A), row('squash', B, 'AB'), row('fixup', C))), { [C]: 'AB' });
  assert.deepEqual(messages(plan(row('reword', A, 'new'), row('fixup', B), row('pick', C))), { [A]: 'new' });
  assert.deepEqual(messages(plan(row('pick', A), row('squash', B, 'x'), row('squash', C, 'final'))), { [C]: 'final' });
});

test('rewritten: rows from the first change on, or all when the base moved', () => {
  const initial = { moved: false, rows: [row('pick', A), row('pick', B), row('pick', C)] };
  assert.deepEqual(rewritten(plan(...initial.rows), initial), []);
  assert.deepEqual(rewritten(plan(row('pick', A), row('pick', B), row('reword', C, 'x')), initial), [C]);
  assert.deepEqual(rewritten(plan(row('pick', B), row('pick', A), row('pick', C)), initial), [B, A, C]);
  assert.deepEqual(rewritten(plan(...initial.rows), { ...initial, moved: true }), [A, B, C]);
});

test('linearRange: single-parent chain from HEAD, null across a merge, a missing commit or a filtered log', () => {
  const log = [
    { hash: 'h3', parents: ['h2'] }, { hash: 'h2', parents: ['h1'] }, { hash: 'h1', parents: ['h0'] }, { hash: 'h0', parents: [] },
  ];
  assert.deepEqual(linearRange(log, 'h3', 'h2')!.map((c) => c.hash), ['h3', 'h2']);
  assert.deepEqual(linearRange(log, 'h3', 'h3')!.map((c) => c.hash), ['h3']); // a linear chain is never null
  assert.equal(linearRange(log, 'h3', 'h0'), null); // root
  assert.equal(linearRange(log, 'h3', 'x'), null); // not on the chain
  assert.equal(linearRange([{ hash: 'm', parents: ['h2', 's'] }, ...log.slice(1)], 'm', 'h1'), null); // merge
  assert.equal(linearRange(log.slice(1), 'h3', 'h2'), null); // HEAD not in the (filtered) log
});

test('draft: the row message, or the squash group messages joined by a blank line', () => {
  const rows = [row('pick', A, 'one'), row('fixup', B, 'two'), row('squash', C, 'three')];
  assert.equal(draft(rows, 0), 'one');
  assert.equal(draft(rows, 2), 'one\n\nthree');
});
