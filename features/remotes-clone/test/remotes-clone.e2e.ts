import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';
import type { RepoSetup } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');
const commits = (n: number) => ({ git: g, write }: RepoSetup) => { for (let i = 1; i <= n; i++) { write('f.txt', `${i}\n`); g('add', '.'); g('commit', '-q', '-m', `c${i}`); } };
const tempDir = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-clone-')));

let srv: RunningServer, browser: Browser, page: Page, errors: string[];
before(async () => {
  srv = await startServer();
  browser = await chromium.launch();
});
after(async () => { await browser.close(); await srv.close(); });

async function open(repo: string, subject = 'c1') {
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page, repo);
  await page.locator('#logTable tr', { hasText: subject }).first().waitFor();
}
const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
async function gitMenu(label: string) {
  await page.click('#gitMenuBtn');
  await item(label).click();
}
const menuLabels = async () => {
  await page.click('#gitMenuBtn');
  const labels = await page.locator('.ctxmenu .mi > span:first-child').allTextContents();
  await page.keyboard.press('Escape');
  return labels;
};
// The shallow flag arrives in an onRefresh hook after the log renders, so poll the menu until it settles.
async function menuUntil(ok: (labels: string[]) => boolean) {
  for (let i = 0; i < 50; i++) { const labels = await menuLabels(); if (ok(labels)) return labels; await page.waitForTimeout(100); }
  throw new Error('menu never settled');
}

test('Manage Remotes…: Add origin, then Remove after confirm', async () => {
  const origin = tempDir();
  git(origin, 'init', '-q', '--bare');
  const repo = tempRepo(commits(1));
  await open(repo);
  assert.deepEqual((await menuLabels()).slice(-2), ['Manage Remotes…', 'Clone…']);

  await gitMenu('Manage Remotes…');
  const remotes = page.locator('.dialog[aria-label="Git Remotes"]');
  await remotes.locator('.remotes-list', { hasText: 'No remotes' }).waitFor();
  await remotes.locator('button', { hasText: 'Add' }).click();
  const add = page.locator('.dialog[aria-label="Add Remote"]');
  assert.equal(await add.locator('input[name="name"]').inputValue(), 'origin');
  await add.locator('input[name="url"]').fill(origin);
  await add.locator('button.primary').click();
  await remotes.locator('.remotes-row', { hasText: origin }).waitFor();
  assert.equal(await remotes.locator('.remotes-row .remotes-name').textContent(), 'origin');
  assert.equal(git(repo, 'remote', 'get-url', 'origin'), `${origin}\n`);
  await page.screenshot({ path: path.join(SHOTS, 'remotes-dialog.png') });

  await remotes.locator('button', { hasText: 'Remove' }).click();
  const confirm = page.locator('.dialog[aria-label="Remove Remote"]');
  assert.equal(await confirm.locator('.msg').textContent(), 'Remove remote origin?');
  await confirm.locator('button.primary', { hasText: 'Remove' }).click();
  await remotes.locator('.remotes-list', { hasText: 'No remotes' }).waitFor();
  assert.equal(git(repo, 'remote'), '');
  await remotes.locator('button', { hasText: 'Close' }).click();
  assert.equal(await remotes.count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test('Clone… clones into the parent directory by default and opens the clone', async () => {
  const src = tempRepo(commits(1));
  const tmp = tempDir();
  const repo = path.join(tmp, 'cur');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'cur');
  await open(repo, 'cur');
  await gitMenu('Clone…');
  const dialog = page.locator('.dialog[aria-label="Clone Repository"]');
  assert.equal(await dialog.locator('input[name="dir"]').inputValue(), `${tmp}/`);
  await dialog.locator('input[name="url"]').fill(src);
  await dialog.locator('button.primary').click();
  const dst = path.join(tmp, path.basename(src));
  await page.waitForURL((u) => u.searchParams.get('repo') === dst);
  await page.locator('#logTable tr', { hasText: 'c1' }).first().waitFor();
  assert.ok(fs.existsSync(path.join(dst, '.git')));
  await page.close();
});

test('Unshallow Repository shows after Fetch only for a shallow clone', async () => {
  const src = tempRepo(commits(3));
  const repo = path.join(tempDir(), 'shallow');
  git(src, 'clone', '-q', '--depth', '1', `file://${src}`, repo);
  await open(repo, 'c3');
  const labels = await menuUntil((l) => l.includes('Unshallow Repository'));
  assert.equal(labels[labels.indexOf('Fetch') + 1], 'Unshallow Repository');
  await gitMenu('Unshallow Repository');
  await page.locator('#logTable tr', { hasText: 'c2' }).first().waitFor();
  assert.equal(git(repo, 'rev-parse', '--is-shallow-repository'), 'false\n');
  await menuUntil((l) => !l.includes('Unshallow Repository'));
  assert.deepEqual(errors, []);
  await page.close();
});

test('a tag row in the branches popup offers Push Tag ▸ Push to <remote>, which pushes that tag', async () => {
  const bare = tempDir();
  git(bare, 'init', '-q', '--bare');
  const repo = tempRepo((s) => { commits(1)(s); s.git('tag', 'v1'); s.git('remote', 'add', 'origin', bare); });
  await open(repo);
  await page.click('#branchBtn');
  await page.locator('#branchList .bp-tag', { hasText: 'v1' }).click();
  await item('Push Tag').hover();
  await item('Push to origin').click();
  await page.waitForFunction(() => document.getElementById('branchPopup')!.hidden);
  for (let i = 0; i < 50 && !git(bare, 'tag').trim(); i++) await page.waitForTimeout(100);
  assert.equal(git(bare, 'tag').trim(), 'v1');
  assert.deepEqual(errors, []);
  await page.close();
});
