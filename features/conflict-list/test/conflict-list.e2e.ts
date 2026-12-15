import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer, openApp, git } from '../../../test/helpers.ts';
import { mergeConflict } from './repos.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

const expectEnabled = async (probe: () => Promise<unknown>) => {
  for (let i = 0; i < 50; i++) { if (await probe()) return; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail('Merge… never became enabled');
};

test('conflict list: group, Changes menu, Resolve Conflicts dialog, merge commit', async () => {
  const repo = mergeConflict({ both: true });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const file = (p: string) => `#changeTree .file[data-path="${p}"]`;
    const group = '#changeTree .group[data-group="conflicts"]';
    const menuLabels = () => page.locator('.ctxmenu .mi > span:first-child').allTextContents();
    const gitMenu = async (label: string) => { await page.click('#gitMenuBtn'); await page.locator('.ctxmenu .mi', { hasText: label }).click(); };
    await page.locator(file('f.txt')).waitFor();

    // Merge Conflicts comes first with both files and no checkboxes; Changes lists neither.
    assert.match((await page.locator('#changeTree .group').first().textContent())!, /^Merge Conflicts 2 files/);
    assert.equal(await page.locator(`${group} input`).count(), 0);
    assert.equal(await page.locator(file('f.txt')).count(), 1); // not repeated under Changes
    assert.equal(await page.locator(`${file('f.txt')} input`).count(), 0);
    assert.equal(await page.locator(`${file('g.txt')} input`).count(), 0);

    // The Changes menu starts with the conflict group; merge-viewer provides merge.tool, so Merge… is enabled.
    // Merge… enables once the async conflictList arrives; reopen the menu until it has.
    await expectEnabled(async () => {
      await page.keyboard.press('Escape');
      await page.click(file('f.txt'), { button: 'right' });
      return page.locator('.ctxmenu .mi:not(.disabled)', { hasText: 'Merge…' }).count();
    });
    assert.deepEqual((await menuLabels()).slice(0, 3), ['Merge…', 'Accept Theirs', 'Accept Yours']);
    await page.screenshot({ path: path.join(SHOTS, 'conflict-list-menu.png') });
    await page.keyboard.press('Escape');

    // Resolve Conflicts…: accept Yours for f.txt only, the dialog stays with g.txt.
    await gitMenu('Resolve Conflicts…');
    const dialog = page.locator('.conflict-dialog');
    await dialog.locator('.conflict-row[data-path="g.txt"]').waitFor();
    assert.deepEqual(await dialog.locator('th').allTextContents(), ['Name', 'Yours', 'Theirs']);
    assert.ok(await dialog.locator('button', { hasText: 'Merge…' }).isEnabled());
    await page.screenshot({ path: path.join(SHOTS, 'conflict-list-dialog.png') });
    await dialog.locator('.conflict-row[data-path="f.txt"]').click();
    await dialog.locator('button', { hasText: 'Accept Yours' }).click();
    await dialog.locator('.conflict-row[data-path="f.txt"]').waitFor({ state: 'detached' });
    assert.deepEqual(await dialog.locator('.conflict-row').evaluateAll((rs) => rs.map((r) => r.dataset.path)), ['g.txt']);
    assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), git(repo, 'show', 'main:f.txt'));

    // Accept Theirs on the last conflict closes the dialog and the group.
    await dialog.locator('button', { hasText: 'Accept Theirs' }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(fs.readFileSync(path.join(repo, 'g.txt'), 'utf8'), git(repo, 'show', 'other:g.txt'));
    await page.locator(group).waitFor({ state: 'detached' });
    await page.locator(`${file('g.txt')} input`).waitFor();

    // Commit finishes the merge with two parents.
    await page.fill('#message', 'merge other');
    await page.click('#commitBtn');
    await page.locator('#logTable tr', { hasText: 'merge other' }).first().waitFor();
    assert.equal(git(repo, 'log', '-1', '--format=%P').trim().split(' ').length, 2);
    assert.equal(git(repo, 'log', '-1', '--format=%s').trim(), 'merge other');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
