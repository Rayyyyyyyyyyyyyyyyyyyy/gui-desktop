import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp } from '../../../test/helpers.ts';

const OUT = path.join(import.meta.dirname, '..', '..', '..', 'test-results');
const forty = (edit: Record<number, string> = {}) => Array.from({ length: 40 }, (_, i) => edit[i + 1] ?? `line${i + 1}`).join('\n') + '\n';
// a.txt: line1…line40 in HEAD, lines 5 and 35 changed in the worktree.
const fortyRepo = () => tempRepo(({ git, write }) => {
  write('a.txt', forty());
  git('add', '.'); git('commit', '-q', '-m', 'init');
  write('a.txt', forty({ 5: 'line five', 35: 'line thirty-five' }));
});

test('diff toolbar: folds, expand, F7 across folds, unified viewer, settings kept across restart and repos', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gui-state-'));
  let srv = await startServer({ stateDir });
  const browser = await chromium.launch();
  try {
    // Short viewport, so the collapsed diff is taller than the pane and F7 can scroll.
    const page = await browser.newPage({ viewport: { width: 1280, height: 340 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, fortyRepo());
    assert.equal(await page.isVisible('#diffToolbar'), false);
    await page.click('#changeTree .file[data-path="a.txt"] span');
    const folds = page.locator('#diffBody tr.fold');
    await page.locator('#diffBody tr.fold:not([aria-disabled])').nth(2).waitFor();
    assert.deepEqual(await folds.allTextContents(), ['1 unchanged line', '23 unchanged lines', '2 unchanged lines']);
    const buttons = page.locator('#diffToolbar button');
    assert.deepEqual(await buttons.allTextContents(), ['Side-by-side viewer ▾', 'Do not ignore ▾', 'Highlight words ▾', 'Collapse Unchanged Fragments']);
    assert.equal(await buttons.nth(3).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('#diffBody td.add .word').allTextContents(), ['line five', 'line thirty-five']);
    await page.screenshot({ path: path.join(OUT, 'diff-display-modes-1-collapsed.png') });

    // F7 twice from the top: the second hunk's header is at the top of the pane; folds are never a target.
    const hunkTop = (i: number) => page.evaluate((n) => {
      const body = document.getElementById('diffBody')!;
      return document.querySelectorAll('#diffBody tr.hunk')[n].getBoundingClientRect().top - body.getBoundingClientRect().top;
    }, i);
    await page.keyboard.press('F7');
    await page.keyboard.press('F7');
    assert.ok(Math.abs(await hunkTop(1)) <= 1, `hunk 2 is ${await hunkTop(1)}px from the top`);
    await page.keyboard.press('Shift+F7');
    assert.ok(Math.abs(await hunkTop(0)) <= 1, `hunk 1 is ${await hunkTop(0)}px from the top`);

    // Expanding the middle fold shows lines 9 to 31 with both line numbers; the other folds stay.
    await folds.nth(1).click();
    const row20 = page.locator('#diffBody tr', { hasText: 'line20' });
    assert.deepEqual(await row20.locator('td').allTextContents(), ['20', 'line20', '20', 'line20']);
    assert.deepEqual(await folds.allTextContents(), ['1 unchanged line', '2 unchanged lines']);

    // Unified viewer: removed row then added row; the hunk checkbox still drives the Changes checkbox.
    await buttons.nth(0).click();
    await page.locator('.ctxmenu .mi', { hasText: 'Unified viewer' }).click();
    await page.locator('#diffBody table.unified').waitFor();
    const del = page.locator('#diffBody tr', { has: page.locator('td.del') }).first();
    assert.deepEqual(await del.locator('td').allTextContents(), ['5', '', 'line5']);
    assert.deepEqual(await del.locator('xpath=following-sibling::tr[1]/td').allTextContents(), ['', '5', 'line five']);
    await page.locator('#diffBody input[aria-label="Include hunk 1"]').uncheck();
    assert.equal(await page.$eval('#changeTree .file[data-path="a.txt"] input', (cb) => (cb as HTMLInputElement).indeterminate), true);

    // Collapse off: all 40 lines, no fold.
    await page.click('#diffToolbar button[data-setting=collapse]');
    await page.waitForFunction(() => !document.querySelector('#diffBody tr.fold'));
    assert.equal(await page.getAttribute('#diffToolbar button[data-setting=collapse]', 'aria-pressed'), 'false');
    assert.equal(await page.locator('#diffBody td', { hasText: /^line40$/ }).count(), 1);
    await page.click('#diffToolbar button[data-setting=whitespace]');
    await page.locator('.ctxmenu .mi', { hasText: 'Ignore whitespaces' }).click();
    await page.screenshot({ path: path.join(OUT, 'diff-display-modes-2-unified-expanded.png') });
    assert.deepEqual(errors, []);
    assert.equal(await page.isVisible('#errorBar'), false);

    // Restart with the same stateDir and open another repo: the settings are global.
    await srv.close();
    srv = await startServer({ stateDir });
    const other = fortyRepo();
    await openApp(page, other);
    await page.click('#changeTree .file[data-path="a.txt"] span');
    await page.locator('#diffBody table.unified').waitFor();
    assert.deepEqual((await buttons.allTextContents()).slice(0, 2), ['Unified viewer ▾', 'Ignore whitespaces ▾']);
    assert.equal(fs.existsSync(path.join(other, '.git', 'gui-desktop.json')), false);
  } finally {
    await browser.close();
    await srv.close();
  }
});
