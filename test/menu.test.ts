// Mutates MENUS through contribute(), so it runs in its own process, apart from unit.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolve, MENUS, contribute } from '../public/menu.ts';
import type { MenuCtx, MenuId, MenuItem, MenuPosition, Resolved, ResolvedItem } from '../public/menu.ts';
import type { App } from '../public/core.ts';
import type { FeatureClient } from '../public/app.ts';

const labels = (items: Resolved[]) => items.map((i) => (i === '-' ? '-' : i.label));

test('the Git main menu lists core actions in WebStorm order', () => {
  // The main and changesBrowser menus read only these ctx fields.
  const items = resolve(MENUS.main, { headHash: 'c1' } as MenuCtx<'main'>);
  assert.deepEqual(items.map((i) => (i === '-' ? '-' : [i.label, i.keys ?? ''])), [
    ['Commit…', '⌘K'], ['Push…', '⌘⇧K'], ['Update Project', '⌘T'], ['Fetch', ''], '-', ['Branches…', ''], ['New Branch…', ''], ['New Tag…', '']]);
  assert.deepEqual(resolve(MENUS.main, { headHash: '' } as MenuCtx<'main'>).slice(-2).map((i) => (i as ResolvedItem).enabled), [false, false]); // unborn repo
  assert.deepEqual(labels(resolve(MENUS.changesBrowser, {} as MenuCtx<'changesBrowser'>)), ['Show Diff']);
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
  assert.deepEqual(labels(resolve(MENUS.changesBrowser, {} as MenuCtx<'changesBrowser'>)), ['First', 'A', '-', 'Show Diff', 'B', '-', 'Z', '-', 'Lost']);
  assert.throws(() => contribute('nope' as MenuId, []), /unknown menu: nope/); // a wrong id on purpose
});

// Every feature's install() runs against a stub app that applies contributions; an anchor that names no item fails here.
test('every feature contribution in the repo resolves its anchor', async () => {
  const root = path.join(import.meta.dirname, '..');
  const dirs = ['features', 'test/fixtures/features'].flatMap((d) => {
    const base = path.join(root, d);
    return fs.existsSync(base) ? fs.readdirSync(base).sort().map((n) => path.join(base, n)) : [];
  });
  const sink: () => void = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : sink), apply: () => sink });
  const missing: string[] = [];
  for (const dir of dirs.filter((d) => fs.existsSync(path.join(d, 'client.ts')))) {
    const mod: FeatureClient = await import(pathToFileURL(path.join(dir, 'client.ts')).href);
    // A stub app: contribute is real, every other member is the sink.
    const app = new Proxy({} as App, {
      get: (_, k) => (k === 'contribute' ? (menuId: MenuId, items: MenuItem[], pos: MenuPosition) => contribute(menuId, items, pos) || missing.push(`${path.basename(dir)}: ${pos.relativeTo}`) : sink),
    });
    try { await mod.install(app); } catch (e) { if (path.basename(dir) !== 'broken') throw e; }
  }
  assert.deepEqual(missing, []);
});
