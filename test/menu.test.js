// Mutates MENUS through contribute(), so it runs in its own process, apart from unit.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolve, MENUS, contribute } from '../public/menu.js';

const labels = (items) => items.map((i) => (i === '-' ? '-' : i.label));

test('the Git main menu lists core actions in WebStorm order', () => {
  const items = resolve(MENUS.main, { headHash: 'c1' });
  assert.deepEqual(items.map((i) => (i === '-' ? '-' : [i.label, i.keys ?? ''])), [
    ['Commit…', '⌘K'], ['Push…', '⌘⇧K'], ['Update Project', '⌘T'], ['Fetch', ''], '-', ['Branches…', ''], ['New Branch…', ''], ['New Tag…', '']]);
  assert.deepEqual(resolve(MENUS.main, { headHash: '' }).slice(-2).map((i) => i.enabled), [false, false]); // unborn repo
  assert.deepEqual(labels(resolve(MENUS.changesBrowser, {})), ['Show Diff']);
});

test('contribute places items by anchor and separators still collapse', () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(contribute('changesBrowser', [{ label: 'B' }], { anchor: 'after', relativeTo: 'Show Diff' }), true);
    assert.equal(contribute('changesBrowser', [{ label: 'A' }, '-'], { anchor: 'before', relativeTo: 'Show Diff' }), true);
    assert.equal(contribute('changesBrowser', ['-', { label: 'Z' }, '-']), true);
    assert.equal(contribute('changesBrowser', ['-', { label: 'First' }], { anchor: 'first' }), true);
    assert.equal(contribute('changesBrowser', [{ label: 'Lost' }], { anchor: 'after', relativeTo: 'Nope' }), false);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(labels(resolve(MENUS.changesBrowser, {})), ['First', 'A', '-', 'Show Diff', 'B', '-', 'Z', '-', 'Lost']);
  assert.throws(() => contribute('nope', []), /unknown menu: nope/);
});

// Every feature's install() runs against a stub app that applies contributions; an anchor that names no item fails here.
test('every feature contribution in the repo resolves its anchor', async () => {
  const root = path.join(import.meta.dirname, '..');
  const dirs = ['features', 'test/fixtures/features'].flatMap((d) => {
    const base = path.join(root, d);
    return fs.existsSync(base) ? fs.readdirSync(base).sort().map((n) => path.join(base, n)) : [];
  });
  const sink = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : sink), apply: () => sink });
  const missing = [];
  for (const dir of dirs.filter((d) => fs.existsSync(path.join(d, 'client.js')))) {
    const mod = await import(pathToFileURL(path.join(dir, 'client.js')));
    const app = new Proxy({}, {
      get: (_, k) => (k === 'contribute' ? (menuId, items, pos) => contribute(menuId, items, pos) || missing.push(`${path.basename(dir)}: ${pos.relativeTo}`) : sink),
    });
    try { await mod.install(app); } catch (e) { if (path.basename(dir) !== 'broken') throw e; }
  }
  assert.deepEqual(missing, []);
});
