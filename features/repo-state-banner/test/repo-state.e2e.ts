import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer, openApp, git } from '../../../test/helpers.ts';
import { mergeConflict, rebaseConflict, cherryPickConflict } from './repos.ts';
import type { Locator, Page } from 'playwright';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');
const has = (repo: string, p: string) => fs.existsSync(path.resolve(repo, git(repo, 'rev-parse', '--git-path', p).trim()));
const OURS = ['Abort Merge', 'Abort Rebase', 'Continue Rebase', 'Skip Commit', 'Abort Cherry-Pick', 'Abort Revert', 'Merge', 'Rebase'];

interface Ui { banner: Locator; text: Locator; button(label: string): Locator; dialog(title: string): Locator; menuLabels(i?: number): Promise<string[]> }

async function withPage(fn: (page: Page, ui: Ui) => Promise<unknown>) {
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fn(page, {
      banner: page.locator('.banner[data-id="repo-state"]'),
      text: page.locator('.banner[data-id="repo-state"] .repo-state-text'),
      button: (label) => page.locator('.banner[data-id="repo-state"] button', { hasText: label }),
      dialog: (title) => page.locator(`.dialog[aria-label="${title}"]`),
      menuLabels: (i = 0) => page.locator('.ctxmenu').nth(i).locator('.mi > span:first-child').allTextContents(),
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
}

test('repo state: merge banner, cancel and confirm Abort Merge, hidden menu items when idle', () => withPage(async (page, { banner, text, button, dialog, menuLabels }) => {
  const repo = mergeConflict();
  const before = git(repo, 'rev-parse', 'HEAD');
  await openApp(page, repo);
  await text.waitFor();
  assert.equal(await text.textContent(), 'Merging main');
  assert.deepEqual(await banner.locator('button').allTextContents(), ['Abort Merge']);
  await page.screenshot({ path: path.join(SHOTS, 'repo-state-banner.png') });

  await button('Abort Merge').click();
  assert.equal(await dialog('Abort Merge').locator('.msg').textContent(), 'Abort merge in main?');
  await dialog('Abort Merge').locator('button', { hasText: 'Cancel' }).click();
  assert.ok(has(repo, 'MERGE_HEAD'));
  assert.equal(await text.textContent(), 'Merging main');

  await button('Abort Merge').click();
  await dialog('Abort Merge').locator('button', { hasText: 'Abort' }).click();
  await banner.waitFor({ state: 'detached' });
  assert.ok(!has(repo, 'MERGE_HEAD'));
  assert.equal(git(repo, 'status', '--porcelain'), '');
  assert.equal(git(repo, 'rev-parse', 'HEAD'), before);

  await page.click('#gitMenuBtn');
  await page.locator('.ctxmenu .mi', { hasText: 'Fetch' }).waitFor();
  assert.deepEqual((await menuLabels()).filter((l) => OURS.includes(l)), []);
}));

test('repo state: rebase banner and Git ▸ Rebase ▸, continue error, skip', () => withPage(async (page, { banner, text, button, dialog, menuLabels }) => {
  const repo = rebaseConflict();
  await openApp(page, repo);
  await text.waitFor();
  assert.equal(await text.textContent(), 'Rebasing topic');
  assert.deepEqual(await banner.locator('button').allTextContents(), ['Continue Rebase', 'Skip Commit', 'Abort Rebase']);

  await page.click('#gitMenuBtn');
  // pull-merge-rebase-dialogs adds Rebase… to this menu; the submenu row reads Rebase▸.
  await page.locator('.ctxmenu .mi', { hasText: /^Rebase▸/ }).hover();
  assert.deepEqual(await menuLabels(1), ['Abort Rebase', 'Continue Rebase', 'Skip Commit']);
  await page.screenshot({ path: path.join(SHOTS, 'repo-state-rebase-menu.png') });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // Continue with f.txt unmerged: git's error, the rebase stays.
  await button('Continue Rebase').click();
  await page.locator('#errorText', { hasText: 'git add' }).waitFor();
  assert.equal(await text.textContent(), 'Rebasing topic');

  const hash = git(repo, 'rev-parse', '--short', 'topic').trim();
  await button('Skip Commit').click();
  assert.equal(await dialog('Skip Commit').locator('.msg').textContent(), `Skip commit ${hash} "t1"?`);
  await dialog('Skip Commit').locator('button', { hasText: 'Cancel' }).click();
  assert.ok(has(repo, 'rebase-merge'));

  await button('Skip Commit').click();
  await dialog('Skip Commit').locator('button', { hasText: 'Skip' }).click();
  await banner.waitFor({ state: 'detached' });
  assert.equal(git(repo, 'rev-parse', 'topic'), git(repo, 'rev-parse', 'main'));
}));

test('repo state: Git ▸ Abort Cherry-Pick', () => withPage(async (page, { text, dialog }) => {
  const repo = cherryPickConflict();
  await openApp(page, repo);
  await text.waitFor();
  assert.equal(await text.textContent(), 'Cherry-picking in main');
  await page.click('#gitMenuBtn');
  await page.locator('.ctxmenu .mi', { hasText: 'Abort Cherry-Pick' }).click();
  await dialog('Abort Cherry-Pick').locator('button', { hasText: 'Abort' }).click();
  await text.waitFor({ state: 'detached' });
  assert.ok(!has(repo, 'CHERRY_PICK_HEAD'));
}));
