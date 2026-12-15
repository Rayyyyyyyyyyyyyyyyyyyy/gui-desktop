import test from 'node:test';
import assert from 'node:assert/strict';
import { drop, squash, reword } from '../ui/presets.ts';
import type { Initial, Plan } from '../../rebase-engine/ui/plan.ts';

const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((x) => x.repeat(40));
const plan: Initial = { base: 'f'.repeat(40), rows: [A, B, C, D].map((hash) => ({ action: 'pick', hash, message: hash[0] })), pushed: [], moved: false };
const shape = (p: Plan) => p.rows.map((r) => [r.action, r.hash[0], r.message]);

test('drop marks the selected rows', () => {
  assert.deepEqual(shape(drop(plan, [B, C])), [['pick', 'a', 'a'], ['drop', 'b', 'b'], ['drop', 'c', 'c'], ['pick', 'd', 'd']]);
  assert.equal(plan.rows[1].action, 'pick'); // input untouched
});

test('squash adjacent: oldest rewords, the rest fixup in place', () => {
  assert.deepEqual(shape(squash(plan, [D, C], 'c+d')), [['pick', 'a', 'a'], ['pick', 'b', 'b'], ['reword', 'c', 'c+d'], ['fixup', 'd', 'd']]);
});

test('squash non-adjacent moves the newer rows up; unselected rows keep their order', () => {
  assert.deepEqual(shape(squash(plan, [D, B, A], 'all')), [['reword', 'a', 'all'], ['fixup', 'b', 'b'], ['fixup', 'd', 'd'], ['pick', 'c', 'c']]);
  assert.deepEqual(shape(squash(plan, [B, D], 'b+d')), [['pick', 'a', 'a'], ['reword', 'b', 'b+d'], ['fixup', 'd', 'd'], ['pick', 'c', 'c']]);
  assert.equal(squash(plan, [B, D], 'x').base, plan.base);
});

test('reword sets one row', () => {
  assert.deepEqual(shape(reword(plan, B, 'better')), [['pick', 'a', 'a'], ['reword', 'b', 'better'], ['pick', 'c', 'c'], ['pick', 'd', 'd']]);
});
