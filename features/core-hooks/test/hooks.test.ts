import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tempRepo, startServer, callOp } from '../../../test/helpers.ts';
import { resolve, MENUS, contribute, installing } from '../../../public/menu.ts';
import type { MenuCtx, Resolved } from '../../../public/menu.ts';

const labels = (items: Resolved[]) => items.map((i) => (i === '-' ? '-' : i.label));
// Mirrors app.ts: the loader names the feature around its install.
const install = async (name: string) => {
  installing.name = name;
  try { (await import(`./replace-fixtures/${name}/client.ts`)).install({ contribute }); } finally { installing.name = 'core'; }
};

test("anchor 'replace' takes the core item's place; a second replace names both features", async () => {
  // The commit menu reads only these ctx fields.
  const ctx = { commit: { hash: 'c1', parents: [], refs: [] }, headHash: 'c1', branches: [], remotes: [], commits: [] } as unknown as MenuCtx<'commit'>;
  const before = labels(resolve(MENUS.commit, ctx));
  await install('one');
  const after = labels(resolve(MENUS.commit, ctx));
  assert.deepEqual(after, before.map((l) => (l === 'Edit Commit Message…' ? 'Reword One…' : l)));
  await assert.rejects(install('two'), { message: "commit item 'Edit Commit Message…' replaced twice: one and two" });
  assert.deepEqual(labels(resolve(MENUS.commit, ctx)), after);
});

test('settings persist across restarts, need the token but no repo, and validate key and size', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gui-state-'));
  const file = path.join(stateDir, 'settings.json');
  let srv = await startServer({ stateDir });
  assert.deepEqual(await callOp('settingsGet', { key: 'diff.mode' }), { status: 200, body: {} });
  assert.deepEqual(await callOp('settingsSet', { key: 'diff.mode', value: 'unified' }), { status: 200, body: {} });
  await Promise.all([callOp('settingsSet', { key: 'a', value: 1 }), callOp('settingsSet', { key: 'b', value: [2] })]);
  const forbidden = await fetch(`${srv.url}/api/settingsGet`, { method: 'POST', body: JSON.stringify({ key: 'diff.mode' }) });
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await callOp('settingsGet', { key: '' }), { status: 400, body: { error: 'invalid settings key: ' } });
  assert.equal((await callOp('settingsSet', { key: 'k'.repeat(101), value: 1 })).status, 400);
  assert.deepEqual(await callOp('settingsSet', { key: 'big', value: 'x'.repeat(65536) }), { status: 400, body: { error: 'setting big is larger than 64 KB' } });
  await srv.close();

  srv = await startServer({ stateDir });
  const repo = tempRepo();
  assert.deepEqual(await callOp('settingsGet', { repo, key: 'diff.mode' }), { status: 200, body: { value: 'unified' } });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { 'diff.mode': 'unified', a: 1, b: [2] });
  assert.deepEqual(fs.readdirSync(stateDir), ['settings.json']); // no temp file left behind

  // A corrupt file reads as empty and is left alone until the next set.
  fs.writeFileSync(file, '{oops');
  assert.deepEqual(await callOp('settingsGet', { key: 'diff.mode' }), { status: 200, body: {} });
  assert.equal(fs.readFileSync(file, 'utf8'), '{oops');
  await callOp('settingsSet', { key: 'diff.mode', value: 'split' });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { 'diff.mode': 'split' });
  await srv.close();
});
