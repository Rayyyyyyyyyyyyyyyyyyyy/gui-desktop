import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrack, refName, isFavorite, popupRows } from '../../../public/branchmodel.ts';
import type { PopupRow } from '../../../public/branchmodel.ts';

const local = (name: string) => ({ name, remote: false }), remote = (name: string) => ({ name, remote: true });
const branches = ['dev', 'feature/a', 'feature/b', 'main', 'master', 'zeta'].map(local).concat(['origin/dev', 'origin/main'].map(remote));
const data = { actions: [], branches, current: 'dev', recent: [], tags: [] };
const view = (rows: PopupRow[]) => rows.map((r) => (r.type === 'head' ? `# ${r.label}` : r.type === 'group' ? `${r.open ? '▾' : '▸'} ${r.label}` : `${' '.repeat(r.depth! * 2)}${r.label}`)); // item rows have a depth
const DEFAULTS = ['refs/heads/main', 'refs/heads/master'];

test('parseTrack reads incoming (behind) and outgoing (ahead) counts', () => {
  assert.deepEqual(parseTrack('[ahead 1, behind 2]'), { incoming: 2, outgoing: 1 });
  assert.deepEqual(parseTrack('[ahead 3]'), { incoming: 0, outgoing: 3 });
  assert.deepEqual(parseTrack('[behind 1]'), { incoming: 1, outgoing: 0 });
  assert.equal(parseTrack('[gone]'), null);
  assert.equal(parseTrack(''), null);
  assert.equal(parseTrack(undefined), null);
});

test('refName and isFavorite keep a local and a remote branch of the same name apart', () => {
  assert.equal(refName(local('dev')), 'refs/heads/dev');
  assert.equal(refName(remote('origin/dev')), 'refs/remotes/origin/dev');
  assert.equal(isFavorite(['refs/remotes/origin/dev'], local('dev')), false);
  assert.equal(isFavorite(['refs/remotes/origin/dev'], remote('origin/dev')), true);
  assert.equal(isFavorite(null, local('main')), false);
});

test('favorites lead their section with main and master first, then by name', () => {
  const rows = popupRows(data, '', new Set(), [...DEFAULTS, 'refs/heads/zeta', 'refs/heads/dev', 'refs/remotes/origin/main']);
  assert.deepEqual(view(rows), ['# Local', 'main', 'master', 'dev', 'zeta', '▸ feature', '# Remote', 'origin/main', '▸ origin']);
});

test('a favorite inside a prefix group leaves it, and the group keeps the rest', () => {
  const rows = popupRows(data, '', new Set(['group:local:feature']), ['refs/heads/main', 'refs/heads/feature/b']);
  assert.deepEqual(view(rows).slice(0, 7), ['# Local', 'main', 'feature/b', 'dev', '▾ feature', '  a', 'master']);
});

test('a stale favorite is ignored and no favorites keeps the order unchanged', () => {
  assert.deepEqual(popupRows(data, '', new Set(), ['refs/heads/gone']), popupRows(data, '', new Set()));
  assert.deepEqual(popupRows(data, '', new Set(), null), popupRows(data, '', new Set()));
});

test('a query still filters favorites', () => {
  assert.deepEqual(view(popupRows(data, 'mas', new Set(), DEFAULTS)), ['# Local', 'master']);
});
