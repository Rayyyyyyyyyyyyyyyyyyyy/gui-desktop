import test from 'node:test';
import assert from 'node:assert/strict';
import { speedMatch, groupByPrefix, popupRows } from '../../../public/branchmodel.ts';
import type { PopupRow } from '../../../public/branchmodel.ts';

const ACTIONS = [{ label: 'New Branch…', enabled: true }, { label: 'Checkout Tag or Revision…', enabled: true }];
const data = (over = {}) => ({
  actions: ACTIONS,
  branches: [{ name: 'dev', remote: false }, { name: 'feature/a', remote: false }, { name: 'feature/b', remote: false }, { name: 'main', remote: false }, { name: 'origin/main', remote: true }],
  current: 'main', recent: ['dev'], tags: ['v1'], ...over,
});
const view = (rows: PopupRow[]) => rows.map((r) => (r.type === 'head' ? `# ${r.label}` : r.type === 'group' ? `${r.open ? '▾' : '▸'} ${r.label}` : `${' '.repeat(r.depth! * 2)}${r.label}`)); // item rows have a depth

test('speedMatch prefers a contiguous run, then a subsequence, case-insensitive', () => {
  assert.deepEqual(speedMatch('ma', 'feature/many'), [8, 9]);
  assert.deepEqual(speedMatch('MA', 'main'), [0, 1]);
  assert.deepEqual(speedMatch('fb', 'feature/b'), [0, 8]);
  assert.equal(speedMatch('zzz', 'feature/b'), null);
  assert.equal(speedMatch('ba', 'ab'), null);
  assert.deepEqual(speedMatch('', 'main'), []);
});

test('groupByPrefix groups runs of one first segment and leaves plain names alone', () => {
  assert.deepEqual(groupByPrefix(['dev', 'feature/a', 'feature/b/c', 'main']), [
    { prefix: null, items: ['dev'] }, { prefix: 'feature', items: ['feature/a', 'feature/b/c'] }, { prefix: null, items: ['main'] }]);
});

test('popupRows lists actions, Recent, Local, Remote and Tags with groups collapsed', () => {
  assert.deepEqual(view(popupRows(data(), '', new Set())), [
    'New Branch…', 'Checkout Tag or Revision…', '# Recent', 'dev', '# Local', 'dev', '▸ feature', 'main', '# Remote', '▸ origin', '# Tags', 'v1']);
});

test('popupRows hides empty sections and marks a disabled action', () => {
  const rows = popupRows(data({ actions: [{ label: 'New Branch…', enabled: false }, ACTIONS[1]], branches: [], current: '', recent: [], tags: [] }), '', new Set());
  assert.deepEqual(view(rows), ['New Branch…', 'Checkout Tag or Revision…']);
  assert.deepEqual(rows.map((r) => r.disabled), [true, false]);
});

test('the current branch opens its group, and a toggle flips a group from its default', () => {
  assert.deepEqual(view(popupRows(data({ current: 'feature/a' }), '', new Set())).slice(5, 9), ['dev', '▾ feature', '  a', '  b']);
  assert.deepEqual(view(popupRows(data({ current: 'feature/a' }), '', new Set(['group:local:feature']))).slice(5, 8), ['dev', '▸ feature', 'main']);
  assert.deepEqual(view(popupRows(data(), '', new Set(['group:remote:origin']))).slice(-4), ['▾ origin', '  main', '# Tags', 'v1']);
});

test('a query filters every row, expands matching groups and shifts highlights onto child labels', () => {
  const rows = popupRows(data(), 'fb', new Set());
  assert.deepEqual(view(rows), ['# Local', '▾ feature', '  b']);
  assert.deepEqual(rows[2].match, [0]);
  assert.equal(rows[2].name, 'feature/b');
  const tag = popupRows(data(), 'tag', new Set());
  assert.deepEqual(view(tag), ['Checkout Tag or Revision…']);
  assert.deepEqual(tag[0].match, [9, 10, 11]);
  assert.deepEqual(popupRows(data(), 'zzz', new Set()), []);
});
