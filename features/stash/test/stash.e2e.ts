import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('stash: Stash Changes…, Show Git Stash, the stash files tab, Pop, and Unstash with no stashes', async () => {
  const repo = tempRepo(({ git: g, write }) => { write('f.txt', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'init'); write('f.txt', 'b\n'); });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
    const uncommitted = async (label: string) => {
      await page.click('#gitMenuBtn');
      await item('Uncommitted Changes').click();
      await item(label).click();
    };
    const file = '#changeTree .file[data-path="f.txt"]';
    await page.locator(file).waitFor();

    // Stash Changes… with message wip: the file leaves the Changes tree.
    await uncommitted('Stash Changes…');
    const dialog = page.locator('.dialog[aria-label="Stash"]');
    assert.equal(await dialog.locator('.msg').textContent(), 'Current branch: main');
    assert.ok(await dialog.locator('label', { hasText: 'Keep index' }).count());
    await dialog.locator('input[name="message"]').fill('wip');
    await page.screenshot({ path: path.join(SHOTS, 'stash-dialog.png') });
    await dialog.locator('button.primary', { hasText: 'Create Stash' }).click();
    await page.locator(file).waitFor({ state: 'detached' });
    assert.equal(git(repo, 'stash', 'list'), 'stash@{0}: On main: wip\n');
    assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), 'a\n');

    // Show Git Stash lists it; selecting it opens a stash@{0} changes tab with f.txt.
    await uncommitted('Show Git Stash');
    const row = page.locator('.stash-row', { hasText: 'wip' });
    await row.waitFor();
    await row.click();
    await page.locator('.browser .file', { hasText: 'f.txt' }).waitFor();
    assert.ok(await page.locator('[data-window="git"] .tab[data-tab="changes:stash@{0}"]').count());

    // Right-click ▸ Pop brings f.txt back and empties the tab.
    await row.click({ button: 'right' });
    assert.deepEqual(await page.locator('.ctxmenu .mi > span:first-child').allTextContents(), ['Pop', 'Apply', 'Unstash…', 'Drop', 'Clear']);
    await page.screenshot({ path: path.join(SHOTS, 'stash-tab-menu.png') });
    await item('Pop').click();
    await page.locator(file).waitFor({ state: 'attached' }); // the Stash tab hides the Changes tree
    await page.locator('.tabpanel[data-tab="stash"]', { hasText: 'No stashes' }).waitFor();
    assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), 'b\n');
    assert.equal(git(repo, 'stash', 'list'), '');

    await uncommitted('Unstash Changes…');
    await page.locator('#errorText', { hasText: 'There are no stashes' }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});

test('stash tab: Drop confirms, Cancel keeps the stash, Clear empties the list', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('f.txt', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    write('f.txt', '1\n'); g('stash', 'push', '-q', '-m', 'first');
    write('f.txt', '2\n'); g('stash', 'push', '-q', '-m', 'second');
  });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
    const messages = () => git(repo, 'stash', 'list', '--format=%gs');
    await page.click('#gitMenuBtn');
    await item('Uncommitted Changes').click();
    await item('Show Git Stash').click();
    const first = page.locator('.stash-row', { hasText: 'first' });

    await first.click({ button: 'right' });
    await item('Drop').click();
    let confirm = page.locator('.dialog[aria-label="Remove Stash stash@{1}?"]');
    assert.equal(await confirm.locator('.msg').textContent(), 'Do you want to remove stash@{1}?\nfirst');
    await confirm.locator('[data-cancel]').click();
    assert.equal(messages(), 'On main: second\nOn main: first\n');

    // ⌫ on the selected row drops it after the confirm.
    await first.click();
    await page.keyboard.press('Backspace');
    confirm = page.locator('.dialog[aria-label="Remove Stash stash@{1}?"]');
    await confirm.locator('button.primary').click();
    await first.waitFor({ state: 'detached' });
    assert.equal(messages(), 'On main: second\n');

    await page.locator('.stash-row', { hasText: 'second' }).click({ button: 'right' });
    await item('Clear').click();
    await page.locator('.dialog[aria-label="Remove All Stashes?"] button.primary').click();
    await page.locator('.tabpanel[data-tab="stash"]', { hasText: 'No stashes' }).waitFor();
    assert.equal(messages(), '');
  } finally {
    await browser.close();
    await srv.close();
  }
});
