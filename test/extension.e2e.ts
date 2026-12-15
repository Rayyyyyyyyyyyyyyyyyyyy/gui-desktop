import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from './helpers.ts';

const FEATURES = path.join(import.meta.dirname, 'fixtures', 'features');

test('feature tabs and menu items, Git menu, multi-select and Changes shortcuts', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    for (const [f, msg] of [['a.txt', 'one'], ['b.txt', 'two'], ['c.txt', 'three']]) { write(f, `${f}\n`); g('add', '.'); g('commit', '-q', '-m', msg); }
    write('a.txt', 'changed a\n');
    write('b.txt', 'changed b\n');
    write('u.txt', 'untracked\n');
  });
  const srv = await startServer({ featuresDir: FEATURES });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const file = (p: string) => `#changeTree .file[data-path="${p}"] span:first-of-type`;
    const menuLabels = () => page.locator('.ctxmenu .mi > span:first-child').allTextContents();
    await page.locator(file('u.txt')).waitFor();

    // A failing install is named; the other feature still loads.
    assert.match((await page.textContent('#errorText'))!, /Feature broken failed to load: boom/);
    await page.click('#errorClose');
    assert.deepEqual(await page.locator('#commitPane .tabs [role=tab]').allTextContents(), ['Commit', 'Demo']);
    await page.click('#commitPane .tabs [role=tab]:text("Demo")');
    assert.equal(await page.textContent('#commitPane .tabpanel:not([hidden])'), 'demo tab');
    await page.click('#commitPane .tabs [role=tab]:text("Commit")');
    assert.equal(await page.isVisible('#changeTree'), true);

    // The Git menu holds core items in WebStorm order plus the contribution after Update Project.
    await page.click('#gitMenuBtn');
    assert.deepEqual(await menuLabels(), ['Commit…', 'Push…', 'Update Project', 'Demo Action…', 'Fetch', 'Branches…', 'New Branch…', 'New Tag…']);
    assert.deepEqual(await page.locator('.ctxmenu .mi .keys').allTextContents(), ['⌘K', '⌘⇧K', '⌘T', '', '', '', '', '']);
    await page.locator('.ctxmenu .mi', { hasText: 'Demo Action…' }).click();
    await page.locator('.banner', { hasText: 'demo banner' }).waitFor();

    // Git ▸ Branches… opens the toolbar's branch popup, and it stays open.
    await page.click('#gitMenuBtn');
    await page.locator('.ctxmenu .mi', { hasText: 'Branches…' }).click();
    await page.locator('#branchPopup').waitFor();
    await page.waitForTimeout(100);
    assert.equal(await page.isVisible('#branchPopup'), true);
    await page.keyboard.press('Escape');

    // ⌘-click two files; Rollback… from either acts on both.
    await page.click(file('a.txt'), { modifiers: ['Meta'] });
    await page.click(file('b.txt'), { modifiers: ['Meta'] });
    assert.equal(await page.locator('#changeTree .file.selected').count(), 2);
    await page.click(file('a.txt'), { button: 'right' });
    await page.locator('.ctxmenu .mi', { hasText: 'Rollback…' }).click();
    assert.equal(await page.textContent('.dialog .title'), 'Roll back 2 file(s)?');
    await page.click('.dialog .primary');
    await page.locator(file('a.txt')).waitFor({ state: 'detached' });
    assert.equal(git(repo, 'status', '--porcelain'), '?? u.txt\n');

    // ⌫ in the focused Changes tree opens the Delete confirm for the selected file.
    await page.click(file('u.txt'));
    await page.keyboard.press('Backspace');
    assert.equal(await page.textContent('.dialog .title'), 'Delete 1 file?');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.dialog').count(), 0);
    assert.ok(fs.existsSync(path.join(repo, 'u.txt')));

    // ⇧-click selects a log range; commit-details files open the changesBrowser menu.
    await page.click('#logTable tr:nth-child(1) td.subject');
    await page.click('#logTable tr:nth-child(3) td.subject', { modifiers: ['Shift'] });
    assert.equal(await page.locator('#logTable tr.selected').count(), 3);
    await page.click('#logTable tr:nth-child(1) td.subject');
    await page.click('#details .file[data-path="c.txt"]', { button: 'right' });
    assert.deepEqual(await menuLabels(), ['Show Diff']);
    await page.locator('.ctxmenu .mi', { hasText: 'Show Diff' }).click();
    await page.locator('#diffTitle', { hasText: 'c.txt' }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
