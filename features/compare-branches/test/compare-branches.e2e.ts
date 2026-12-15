import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Locator } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('compare branches: Compare with current, file diff, refresh, Show Diff with Working Tree, Compare with Branch or Tag…', async () => {
  // main: M1 (tag v1, branch old), M2 (adds m.txt). feature from M1: F1 (adds f.txt), F2.
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'M1'); g('tag', 'v1'); g('branch', 'old');
    g('switch', '-q', '-c', 'feature');
    write('f.txt', 'feature file\n'); g('add', '.'); g('commit', '-q', '-m', 'F1');
    write('f.txt', 'feature file\nmore\n'); g('commit', '-q', '-am', 'F2');
    g('switch', '-q', 'main');
    write('m.txt', 'main file\n'); g('add', '.'); g('commit', '-q', '-m', 'M2');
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
    const logTab = () => tab('log').locator('[role="tab"]').click();
    const branchMenu = (name: string) => page.click(`#branchTree [data-name="${name}"]`, { button: 'right' });
    const sections = (panel: Locator) => panel.locator('.cmpbr-head, .cmpbr-subject, .cmpbr-empty, .cmpbr-file').allTextContents();
    const compareWithRef = async (typed: string) => {
      await page.click('#gitMenuBtn');
      await item('Compare with Branch or Tag…').click();
      const input = page.locator('.dialog[aria-label="Compare with Branch or Tag"] input[name="ref"]');
      await input.fill(typed);
      await input.press('Enter');
    };

    // Hidden on the current branch.
    await branchMenu('main');
    await item('Push…').waitFor();
    assert.equal(await item("Compare with 'main'").count(), 0);
    assert.equal(await item('Show Diff with Working Tree').count(), 0);
    await page.keyboard.press('Escape');

    // Compare feature with main: both commit sections and the files between the tips.
    const panel = page.locator('.tabpanel[data-tab="compare:feature:main"]');
    await branchMenu('feature');
    await item("Compare with 'main'").click();
    await panel.locator('.cmpbr-file').nth(1).waitFor();
    assert.equal(await tab('compare:feature:main').locator('[role="tab"]').textContent(), 'Compare: feature and main');
    assert.equal(await tab('compare:feature:main').locator('[role="tab"]').getAttribute('aria-selected'), 'true');
    assert.deepEqual(await sections(panel), [
      "Commits that exist in feature but don't exist in main", 'F2', 'F1',
      "Commits that exist in main but don't exist in feature", 'M2',
      'Files', 'f.txt', 'm.txt',
    ]);

    // A file click shows its diff in the tab, main on the left and feature on the right.
    await panel.locator('.cmpbr-file[data-path="f.txt"]').click();
    await panel.locator('.cmpbr-diff', { hasText: 'feature file' }).waitFor();
    await page.screenshot({ path: path.join(SHOTS, 'compare-branches-tab.png') });

    // Comparing again activates the one tab; a commit made outside the app shows after ⌘R.
    await logTab();
    await branchMenu('feature');
    await item("Compare with 'main'").click();
    assert.equal(await tab('compare:feature:main').count(), 1);
    assert.equal(await tab('compare:feature:main').locator('[role="tab"]').getAttribute('aria-selected'), 'true');
    const f3 = git(repo, 'commit-tree', 'feature^{tree}', '-p', 'feature', '-m', 'F3').trim();
    git(repo, 'update-ref', 'refs/heads/feature', f3);
    await page.keyboard.press('Meta+KeyR');
    await panel.locator('.cmpbr-subject', { hasText: 'F3' }).waitFor();
    assert.deepEqual((await panel.locator('.cmpbr-subject').allTextContents()).slice(0, 3), ['F3', 'F2', 'F1']);

    // A branch with nothing new; deleting it keeps the tab's content and shows git's error on refresh.
    const oldPanel = page.locator('.tabpanel[data-tab="compare:old:main"]');
    await logTab();
    await branchMenu('old');
    await item("Compare with 'main'").click();
    await oldPanel.locator('.cmpbr-empty', { hasText: 'main contains all commits from old' }).waitFor();
    assert.deepEqual(await oldPanel.locator('.cmpbr-subject').allTextContents(), ['M2']);
    git(repo, 'branch', '-D', 'old');
    await page.keyboard.press('Meta+KeyR');
    await page.locator('#errorText', { hasText: 'old' }).waitFor();
    assert.ok(await oldPanel.locator('.cmpbr-empty', { hasText: 'main contains all commits from old' }).count());

    // Show Diff with Working Tree: feature's side on the left, so m.txt is added.
    await logTab();
    await branchMenu('feature');
    await item('Show Diff with Working Tree').click();
    const local = page.locator('.browser[data-tab="changes:Compare feature with Local"]');
    await local.locator('.file').nth(1).waitFor();
    assert.deepEqual(await local.locator('.file').allTextContents(), ['f.txt', 'm.txt']);
    await local.locator('.file[data-path="m.txt"]').click();
    await page.locator('#diffBody', { hasText: 'main file' }).waitFor();
    // No commit behind this tab: the changesBrowser items that need one are disabled instead of throwing.
    await local.locator('.file[data-path="m.txt"]').click({ button: 'right' });
    for (const label of ['Annotate', 'History Up to Here']) assert.equal(await page.locator('.ctxmenu .mi.disabled', { hasText: label }).count(), 1, label);
    await page.keyboard.press('Escape');

    // Git ▸ Compare with Branch or Tag…: a tag, an unknown ref, an empty one.
    await compareWithRef('v1');
    await page.locator('.browser[data-tab="changes:Compare v1 with Local"] .file[data-path="m.txt"]').waitFor();
    assert.equal(await page.locator('.browser[data-tab="changes:Compare v1 with Local"] .file').count(), 1);
    await compareWithRef('nope');
    await page.locator('#errorText', { hasText: 'nope' }).waitFor();
    await compareWithRef('');
    await page.locator('#errorText', { hasText: /^invalid ref:\s*$/ }).waitFor();
    assert.equal(await page.locator('[data-window="git"] .tab[data-tab^="changes:Compare nope"]').count(), 0);
    assert.equal(await page.locator('[data-window="git"] .tab[data-tab="changes:Compare  with Local"]').count(), 0);

    // Detached HEAD: no Compare with item, Show Diff with Working Tree stays.
    git(repo, 'switch', '-q', '--detach', 'main');
    await page.keyboard.press('Meta+KeyR');
    await logTab();
    await page.locator('#branchTree [data-name="main"]:not(.current)').waitFor();
    await branchMenu('feature');
    await item('Show Diff with Working Tree').waitFor();
    assert.equal(await page.locator('.ctxmenu .mi', { hasText: 'Compare with' }).count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
