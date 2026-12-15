import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('Commit Message History: session message survives Undo Commit, Esc keeps the box, pick fills it', async () => {
  const repo = tempRepo(({ git, write }) => {
    write('a.txt', 'a\n'); git('add', '.'); git('commit', '-q', '-m', 'feat: b\n\nbody line');
    git('commit', '-q', '--allow-empty', '--author=You <you@x>', '-m', 'yours');
    write('a.txt', 'b\n');
  });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const items = () => page.locator('.ctxmenu .mi > span:first-child').allTextContents();
    const row = (subject: string) => page.locator('#logTable tr', { hasText: subject });

    // Commit wip: try through the UI, then Undo Commit… from the log.
    await page.locator('#changeTree .file[data-path="a.txt"]').waitFor();
    await page.fill('#message', 'wip: try');
    await page.press('#message', 'Meta+Enter');
    await row('wip: try').waitFor();
    await row('wip: try').locator('td.subject').click({ button: 'right' });
    await page.locator('.ctxmenu .mi', { hasText: 'Undo Commit…' }).click();
    await row('wip: try').waitFor({ state: 'detached' });

    // ⌥⌘↓: the session message first, then the author's own; other authors skipped.
    await page.fill('#message', 'draft');
    await page.press('#message', 'Alt+Meta+ArrowDown');
    await page.locator('.ctxmenu').waitFor();
    assert.deepEqual(await items(), ['wip: try', 'feat: b']);
    await page.screenshot({ path: path.join(SHOTS, 'commit-message-history-popup.png') });

    // Esc closes the popup and leaves the box alone.
    await page.keyboard.press('Escape');
    await page.locator('.ctxmenu').waitFor({ state: 'detached' });
    assert.equal(await page.inputValue('#message'), 'draft');

    // The toolbar button opens the same popup; picking fills the full message and focuses the box.
    await page.click('[data-action="history"][title="Commit Message History"]');
    await page.locator('.ctxmenu .mi', { hasText: 'feat: b' }).click();
    assert.equal(await page.inputValue('#message'), 'feat: b\n\nbody line');
    assert.equal(await page.evaluate(() => document.activeElement!.id), 'message'); // a loaded page always has an active element
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});

test('Commit Message History: an unborn repo shows one disabled No messages', async () => {
  const repo = tempRepo();
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await openApp(page, repo);
    await page.locator('[data-action="history"]').waitFor();
    await page.focus('#message');
    await page.keyboard.press('Alt+Meta+ArrowDown');
    await page.locator('.ctxmenu .mi.disabled', { hasText: 'No messages' }).waitFor();
    assert.equal(await page.locator('.ctxmenu .mi').count(), 1);
  } finally {
    await browser.close();
    await srv.close();
  }
});
