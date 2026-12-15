import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Browser } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer, browser: Browser;
before(async () => { srv = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser.close(); await srv.close(); });

const temp = (p: string) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));
const commit = (repo: string, msg: string, file: string) => { fs.writeFileSync(path.join(repo, file), `${msg}\n`); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', msg); };
const remoteMain = (remote: string) => git(remote, 'rev-parse', 'main').trim();
const head = (repo: string) => git(repo, 'rev-parse', 'HEAD').trim();

// A clone of a local bare remote whose main has one commit `base`. Nothing here talks to a real remote.
function cloned() {
  const remote = temp('gui-bare-');
  git(remote, 'init', '-q', '--bare', '-b', 'main');
  tempRepo(({ git: g }) => { g('commit', '-q', '--allow-empty', '-m', 'base'); g('push', '-q', remote, 'main'); });
  const repo = temp('gui-clone-');
  git(repo, 'clone', '-q', remote, '.');
  return { remote, repo };
}

async function page(repo: string) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openApp(p, repo);
  await p.locator('#logTable tr').first().waitFor();
  return p;
}

test('⌘⇧K opens the Push dialog, shows files and diff, Push sends the commit', async () => {
  const { remote, repo } = cloned();
  commit(repo, 'feat: one', 'a.txt');
  const before = remoteMain(remote);
  const p = await page(repo);
  await p.keyboard.press('Meta+Shift+KeyK');
  await p.locator('.push-dialog').waitFor();
  assert.equal(await p.textContent('.push-dialog .title'), `Push Commits to ${path.basename(repo)}`);
  assert.deepEqual([await p.textContent('.push-branch'), await p.inputValue('.push-remote'), await p.inputValue('.push-target'), await p.isVisible('.push-new')], ['main', 'origin', 'main', false]);
  assert.equal(remoteMain(remote), before);
  await p.locator('.push-commit', { hasText: 'feat: one' }).click();
  await p.locator('.push-files .file.k-A', { hasText: 'a.txt' }).click();
  await p.locator('.push-diff table.sbs td.add', { hasText: 'feat: one' }).waitFor();
  fs.mkdirSync('test-results', { recursive: true });
  await p.screenshot({ path: 'test-results/push-dialog.png' });
  await p.click('[data-push]');
  await p.locator('.push-dialog').waitFor({ state: 'detached' });
  await p.waitForFunction(() => document.querySelector('#logTable tr td.subject')?.closest('tr')!.textContent!.includes('origin/main')); // a log cell sits in a row, and a row has text
  assert.equal(remoteMain(remote), head(repo));
  await p.close();
});

test('Git ▸ Push…: target edit marks New, Force Push sits in the dropdown and confirms, Esc cancels', async () => {
  const { remote, repo } = cloned();
  commit(repo, 'one', 'a.txt');
  git(repo, 'push', '-q');
  git(repo, 'commit', '-q', '--amend', '-m', 'one amended');
  const pushed = remoteMain(remote);
  const p = await page(repo);
  await p.click('#gitMenuBtn');
  await p.locator('.ctxmenu .mi', { hasText: 'Push…' }).click();
  await p.locator('.push-dialog').waitFor();
  assert.deepEqual(await p.locator('.push-dialog .buttons button').evaluateAll((bs) => bs.map((b) => b.textContent)), ['Cancel', 'Push', '▾']);

  await p.fill('.push-target', 'release');
  await p.locator('.push-new').waitFor();
  assert.deepEqual(await p.locator('.push-commit').allTextContents(), ['one amended']);
  await p.fill('.push-target', 'main');
  await p.locator('.push-new').waitFor({ state: 'hidden' });

  const forcePush = async () => {
    await p.click('[data-more]');
    await p.locator('.ctxmenu .mi', { hasText: 'Force Push' }).click();
    await p.locator('.dialog[aria-label="Force Push"]').waitFor();
  };
  await forcePush();
  assert.equal(await p.textContent('.dialog[aria-label="Force Push"] .msg'), "You're going to force push to origin/main. It may overwrite commits at the remote. Are you sure you want to proceed?");
  await p.keyboard.press('Escape');
  await p.locator('.dialog[aria-label="Force Push"]').waitFor({ state: 'detached' });
  assert.equal(await p.isVisible('.push-dialog'), true);
  assert.equal(remoteMain(remote), pushed);

  await forcePush();
  await p.click('.dialog[aria-label="Force Push"] .primary');
  await p.locator('.push-dialog').waitFor({ state: 'detached' });
  await p.waitForFunction(() => document.querySelector('#logTable tr td.subject')?.closest('tr')!.textContent!.includes('origin/main')); // a log cell sits in a row, and a row has text
  assert.equal(remoteMain(remote), head(repo));
  await p.close();
});

test('Commit and Push opens the dialog; a rejected push shows git’s message; detached HEAD opens nothing', async () => {
  const { remote, repo } = cloned();
  const other = temp('gui-clone-');
  git(other, 'clone', '-q', remote, '.');
  commit(other, 'theirs', 'b.txt');
  git(other, 'push', '-q');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'two\n');
  const p = await page(repo);
  await p.locator('#changeTree .file', { hasText: 'a.txt' }).locator('input[type=checkbox]').check();
  await p.fill('#message', 'feat: two');
  await p.click('#commitPushBtn');
  await p.locator('.push-commit', { hasText: 'feat: two' }).waitFor();
  await p.keyboard.press('Meta+Enter');
  await p.locator('.push-dialog').waitFor({ state: 'detached' });
  await p.locator('#errorText', { hasText: 'rejected' }).waitFor();
  assert.equal(remoteMain(remote), head(other));

  git(repo, 'switch', '-q', '--detach');
  await p.click('#errorClose');
  await p.click('#pushBtn');
  await p.locator('#errorText', { hasText: 'Cannot push: HEAD is detached' }).waitFor();
  assert.equal(await p.locator('.push-dialog').count(), 0);
  await p.close();
});
