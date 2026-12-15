import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Locator } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const OUT = path.join(import.meta.dirname, '..', '..', '..', 'test-results');

test('line checkboxes: partial hunk and file, commit with ⌘↩, unified viewer, indeterminate click, stale hunk', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'one\n');
    g('add', '.'); g('commit', '-q', '-m', 'init');
    write('a.txt', 'one\ntwo\nthree\n');
  });
  const write = (text: string) => fs.writeFileSync(path.join(repo, 'a.txt'), text);
  const head = () => git(repo, 'rev-parse', 'HEAD');
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 600 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const line = (label: string) => page.locator(`#diffBody input[aria-label="${label}"]`);
    const hunkBox = page.locator('#diffBody input[aria-label="Include hunk 1"]');
    const fileBox = page.locator('#changeTree .file[data-path="a.txt"] input');
    const indeterminate = (l: Locator) => l.evaluate((cb) => (cb as HTMLInputElement).indeterminate);

    await page.click('#changeTree .file[data-path="a.txt"] span');
    await line('Include added line 3').waitFor();
    assert.deepEqual(await page.locator('#diffBody input[data-line]').evaluateAll((bs) => bs.map((b) => [b.getAttribute('aria-label'), (b as HTMLInputElement).checked])),
      [['Include added line 2', true], ['Include added line 3', true]]);
    await line('Include added line 3').uncheck();
    assert.equal(await indeterminate(hunkBox), true);
    assert.equal(await indeterminate(fileBox), true);
    await page.screenshot({ path: path.join(OUT, 'diff-line-selection-1-side-by-side.png') });

    await page.fill('#message', 'two only');
    await page.press('#message', 'Meta+Enter');
    await page.locator('#logTable tr:first-child td.subject', { hasText: 'two only' }).waitFor();
    assert.equal(git(repo, 'show', 'HEAD:a.txt'), 'one\ntwo\n');
    await page.locator('#changeTree .file[data-path="a.txt"]').waitFor();

    // A commit's diff has no checkboxes.
    await page.click('#logTable tr:first-child td.subject');
    await page.locator('#details .file', { hasText: 'a.txt' }).click();
    await page.locator('#diffTitle', { hasText: '·' }).waitFor();
    await page.locator('#diffBody tr.hunk').waitFor();
    assert.equal(await page.locator('#diffBody input').count(), 0);

    // Unified viewer: a partial hunk; clicking the indeterminate hunk box includes every line.
    write('one\ntwo\nthree\nfour\n');
    await page.keyboard.press('Meta+r');
    await page.click('#changeTree .file[data-path="a.txt"] span');
    await page.click('#diffToolbar button[data-setting=viewer]');
    await page.locator('.ctxmenu .mi', { hasText: 'Unified viewer' }).click();
    await page.locator('#diffBody table.unified').waitFor();
    await line('Include added line 4').waitFor();
    await line('Include added line 3').uncheck();
    assert.equal(await indeterminate(hunkBox), true);
    assert.equal(await indeterminate(fileBox), true);
    await page.screenshot({ path: path.join(OUT, 'diff-line-selection-2-unified.png') });
    await hunkBox.click();
    assert.equal(await hunkBox.isChecked(), true);
    assert.equal(await line('Include added line 3').isChecked(), true);
    assert.equal(await indeterminate(fileBox), false);

    // An edit inside the hunk with no refresh: the commit fails and HEAD stays.
    await line('Include added line 4').uncheck();
    write('one\ntwo\nthree\nFOUR\n');
    const before = head();
    await page.fill('#message', 'stale');
    await page.press('#message', 'Meta+Enter');
    await page.locator('#errorBar', { hasText: 'a.txt: file changed, refresh' }).waitFor();
    assert.equal(head(), before);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
