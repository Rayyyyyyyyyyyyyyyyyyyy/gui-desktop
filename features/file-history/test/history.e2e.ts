import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('file history: Show History, rows and diffs, History Up to Here, refresh, Git menu path prompt', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'one\ntwo\n'); g('add', '.'); g('commit', '-q', '-m', 'add a');
    write('a.txt', 'one\nTWO\n'); g('commit', '-q', '-am', 'edit a');
    g('mv', 'a.txt', 'b.txt'); g('commit', '-q', '-m', 'rename');
    write('b.txt', 'one\nTWO\nthree\n'); write('new.txt', 'n\n');
  });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
    const tab = (id: string) => page.locator(`[data-window="git"] .tab[data-tab="${id}"]`);
    const panel = page.locator('.tabpanel[data-tab="history:b.txt"]');
    const rows = panel.locator('.history-row');
    const gitMenuHistory = async (typed: string) => {
      await page.click('#gitMenuBtn');
      await item('Show History').click();
      const dialog = page.locator('.dialog[aria-label="Show History"]');
      await dialog.locator('input[name="path"]').fill(typed);
      await dialog.locator('input[name="path"]').press('Enter');
    };

    // Unversioned file: Show History is disabled.
    await page.click('#changeTree .file[data-path="new.txt"]', { button: 'right' });
    assert.ok(await item('Show History').evaluate((el) => el.classList.contains('disabled')));
    await page.keyboard.press('Escape');

    // Changes ▸ Show History on b.txt: 3 rows, newest selected, its diff below.
    await page.click('#changeTree .file[data-path="b.txt"]', { button: 'right' });
    await item('Show History').click();
    await rows.nth(2).waitFor();
    assert.equal(await tab('history:b.txt').textContent().then((t) => t!.startsWith('History: b.txt')), true);
    assert.deepEqual(await panel.locator('.history-subject').allTextContents(), ['rename', 'edit a', 'add a']);
    assert.equal(await panel.locator('.history-row.selected .history-subject').textContent(), 'rename');
    await panel.locator('.history-diff .hunk').first().waitFor();

    // Clicking edit a shows its hunk on a.txt.
    await rows.nth(1).click();
    await panel.locator('.history-diff .hunk', { hasText: '@@ -1,2 +1,2 @@' }).waitFor();
    assert.ok(await panel.locator('.history-diff', { hasText: 'TWO' }).count());
    await page.screenshot({ path: path.join(SHOTS, 'file-history-tab.png') });

    // Reopen activates the one existing tab.
    await page.click('#changeTree .file[data-path="b.txt"]', { button: 'right' });
    await item('Show History').click();
    assert.equal(await tab('history:b.txt').count(), 1);
    assert.equal(await tab('history:b.txt').locator('[role="tab"]').getAttribute('aria-selected'), 'true');

    // Right-click a row: the changesBrowser menu with History Up to Here, which opens 2 rows.
    await rows.nth(1).click({ button: 'right' });
    await item('Show Diff').waitFor();
    await item('History Up to Here').click();
    const upTo = page.locator(`.tabpanel[data-tab^="history:a.txt@"] .history-subject`);
    await upTo.nth(1).waitFor();
    assert.deepEqual(await upTo.allTextContents(), ['edit a', 'add a']);

    // History Up to Here from the log's commit details.
    await page.locator('[data-window="git"] .tab[data-tab="log"] [role="tab"]').click();
    await page.locator('#logTable tr[data-hash]', { hasText: 'edit a' }).click();
    await page.locator('#details .file[data-path="a.txt"]').click({ button: 'right' });
    await item('History Up to Here').click();
    await upTo.nth(1).waitFor();
    assert.equal(await page.locator('[data-window="git"] .tab[data-tab^="history:a.txt@"]').count(), 1);

    // A commit made outside the app shows first after ⌘R.
    await tab('history:b.txt').locator('[role="tab"]').click();
    git(repo, 'commit', '-q', '-am', 'edit b');
    await page.keyboard.press('Meta+KeyR');
    await panel.locator('.history-row:first-child .history-subject', { hasText: 'edit b' }).waitFor();

    // Closing the tab returns to Log.
    await tab('history:b.txt').locator('.close').click();
    assert.equal(await tab('history:b.txt').count(), 0);
    assert.equal(await tab('log').locator('[role="tab"]').getAttribute('aria-selected'), 'true');

    // Git ▸ Show History: a typed path, an invalid one, an empty one, one with no history.
    await gitMenuHistory('b.txt');
    await rows.nth(3).waitFor();
    await gitMenuHistory('../x');
    await page.locator('#errorText', { hasText: 'invalid path: ../x' }).waitFor();
    await gitMenuHistory('');
    await page.locator('#errorText', { hasText: /^invalid path:\s*$/ }).waitFor();
    assert.equal(await page.locator('[data-window="git"] .tab[data-tab^="history:"]').count(), 2);
    await gitMenuHistory('nope.txt');
    await page.locator('.tabpanel[data-tab="history:nope.txt"]', { hasText: 'No history for nope.txt' }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
