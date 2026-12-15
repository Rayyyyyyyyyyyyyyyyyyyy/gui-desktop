import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp } from './helpers.ts';
import type { RepoSetup } from './helpers.ts';

const OUT = path.join(import.meta.dirname, '..', 'test-results');
const lines = (edit: Record<number, string> = {}) => Array.from({ length: 30 }, (_, i) => edit[i] ?? `line ${i}`).join('\n') + '\n';

function makeRepo() {
  let sh!: RepoSetup['git']; // tempRepo runs setup before it returns
  const dir = tempRepo(({ git, write }) => {
    sh = git;
    write('f.txt', lines());
    sh('add', '.'); sh('commit', '-q', '-m', 'Initial commit');
    sh('switch', '-q', '-c', 'feature');
    write('g.txt', 'feature\n'); sh('add', '.'); sh('commit', '-q', '-m', 'Add feature file');
    sh('switch', '-q', 'main');
    write('h.txt', 'main\n'); sh('add', '.'); sh('commit', '-q', '-m', 'Add main file');
    sh('merge', '-q', '--no-ff', 'feature', '-m', "Merge branch 'feature'");
    write('f.txt', lines({ 1: 'FIRST', 28: 'SECOND' }));
    write('new.txt', 'untracked\n');
  });
  return { dir, sh };
}

test('commit one hunk through the UI', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { dir, sh } = makeRepo();
  // Core only: this test asserts whole menus, which features extend.
  const srv = await startServer({ featuresDir: path.join(import.meta.dirname, 'fixtures', 'no-features') });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, dir);
    await page.click('#changeTree .file[data-path="f.txt"] span');
    const hunkBoxes = page.locator('#diffBody tr.hunk input');
    await hunkBoxes.nth(1).waitFor();
    assert.equal(await hunkBoxes.count(), 2);
    // Unversioned files start unchecked, changes checked.
    assert.equal(await page.isChecked('#changeTree .file[data-path="new.txt"] input'), false);
    await page.screenshot({ path: path.join(OUT, '1-changes-diff.png') });

    await hunkBoxes.nth(1).uncheck();
    assert.equal(await page.$eval('#changeTree .file[data-path="f.txt"] input', (cb: HTMLInputElement) => cb.indeterminate), true);
    await page.fill('#message', 'Commit first hunk');
    await page.press('#message', 'Meta+Enter');
    await page.locator('#logTable tr:first-child td.subject', { hasText: 'Commit first hunk' }).waitFor();
    assert.equal(await page.isVisible('#errorBar'), false);

    const shown = sh('show', 'HEAD');
    assert.match(shown, /\+FIRST/);
    assert.doesNotMatch(shown, /SECOND/);
    assert.match(sh('diff'), /\+SECOND/);
    assert.equal(sh('ls-files', 'new.txt'), '');
    // The only remaining hunk was excluded, so the file is now unchecked rather than partial.
    await page.waitForFunction(() => { const cb = document.querySelector<HTMLInputElement>('#changeTree .file[data-path="f.txt"] input'); return cb && !cb.checked && !cb.indeterminate; });

    await page.click(`#logTable tr:has-text("Merge branch 'feature'") td.subject`);
    await page.locator('#details .file', { hasText: 'g.txt' }).click();
    await page.locator('#diffTitle', { hasText: 'g.txt' }).waitFor();
    const [scroll, client] = await page.locator('#details').evaluate((d) => [d.scrollWidth, d.clientWidth]);
    assert.ok(scroll <= client, `commit details overflow: ${scroll} > ${client}`);
    await page.screenshot({ path: path.join(OUT, '2-log-merge-graph.png') });

    await page.click('#branchBtn');
    await page.fill('#branchSearch', 'fea');
    await page.locator('#branchList .item.new').waitFor();
    await page.screenshot({ path: path.join(OUT, '3-branch-popup.png') });
    await page.press('#branchSearch', 'Escape');

    const menuLabels = (level = 0) => page.locator('.ctxmenu').nth(level).locator('.mi > span:first-child').allTextContents();
    await page.click('#changeTree .file[data-path="f.txt"] span', { button: 'right' });
    assert.deepEqual(await menuLabels(), ['Commit File…', 'Rollback…', 'Show Diff', 'Jump to Source', 'Delete', 'Add to VCS', 'Add to .gitignore', 'Copy as Patch to Clipboard', 'Refresh']);
    await page.screenshot({ path: path.join(OUT, '4-changes-menu.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.ctxmenu').count(), 0);

    const feature = sh('rev-parse', 'feature').trim();
    await page.click(`#logTable tr[data-hash="${feature}"] td.subject`, { button: 'right' });
    assert.deepEqual(await menuLabels(), ['Copy Revision Number', 'Cherry-Pick', 'Checkout', 'Reset Current Branch to Here…', 'Revert Commit', 'Undo Commit…',
      'Edit Commit Message…', 'Push All up to Here…', "Branch 'feature'", 'New Branch…', 'New Tag…', 'Go to Child Commit', 'Go to Parent Commit']);
    await page.locator('.ctxmenu .mi', { hasText: /^Checkout/ }).hover();
    assert.deepEqual(await menuLabels(1), ['feature', `Checkout Revision '${feature.slice(0, 8)}'`]);
    await page.screenshot({ path: path.join(OUT, '5-commit-menu.png') });

    await page.locator('.ctxmenu').first().locator('.mi', { hasText: 'New Branch…' }).click();
    await page.fill('.dialog input[name="name"]', 'from-log');
    await page.uncheck('.dialog input[name="checkout"]'); // the dirty f.txt would block switching to that commit
    await page.press('.dialog input[name="name"]', 'Enter');
    await page.locator('#branchTree [data-name="from-log"]').waitFor();
    assert.equal(sh('rev-parse', 'from-log').trim(), feature);
    assert.equal(sh('branch', '--show-current'), 'main\n');
    assert.equal(await page.isVisible('#errorBar'), false);
    await page.keyboard.press('Meta+r');
    await page.waitForTimeout(200);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});

test('right-click on an unselected commit makes it the menu selection; dialogs show radio and textarea labels', async () => {
  const { dir, sh } = makeRepo();
  sh('commit', '-qam', 'second');
  const srv = await startServer({ featuresDir: path.join(import.meta.dirname, 'fixtures', 'no-features') });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await openApp(page, dir);
    await page.locator('#logTable tr[data-hash]').nth(1).waitFor();
    await page.evaluate(async () => {
      // The page serves public/ at its root, which TypeScript cannot resolve; the annotation names the module.
      const { MENUS }: typeof import('../public/menu.ts') = await import('/menu.ts' as string);
      MENUS.commit.push({ label: 'Probe', enabled: (ctx) => ctx.selectedCommits.length === 1 && ctx.selectedCommits[0].hash === ctx.commit.hash });
    });
    await page.locator('#logTable tr[data-hash]').nth(1).click({ button: 'right' });
    assert.equal(await page.locator('.ctxmenu .mi:not(.disabled)', { hasText: 'Probe' }).count(), 1);
    await page.keyboard.press('Escape');

    const shown = page.evaluate(async () => {
      const { app }: typeof import('../public/core.ts') = await import('/core.ts' as string); // public/ at the page root, as above
      return app.dialog({ title: 'T', fields: [
        { name: 'r', type: 'radio', label: 'Pick:', options: [{ value: 'a', label: 'A', hint: '' }], value: 'a' },
        { name: 't', type: 'textarea', label: 'Text:', value: '' }] });
    });
    await page.locator('.dialog legend', { hasText: 'Pick:' }).waitFor();
    assert.equal(await page.locator('.dialog label', { hasText: 'Text:' }).locator('textarea').count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await shown, null);
  } finally {
    await browser.close();
    srv.close();
  }
});

test('← and → in the log go to the child and parent commit with every feature loaded', async () => {
  const dir = tempRepo(({ git, write }) => {
    for (const n of ['one', 'two', 'three']) { write(`${n}.txt`, `${n}\n`); git('add', '.'); git('commit', '-q', '-m', n); }
  });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await openApp(page, dir);
    const rows = page.locator('#logTable tr[data-hash]');
    const selected = () => page.locator('#logTable tr.selected').getAttribute('data-hash');
    await rows.nth(1).click();
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction((h) => document.querySelector('#logTable tr.selected')?.getAttribute('data-hash') === h, await rows.nth(0).getAttribute('data-hash'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((h) => document.querySelector('#logTable tr.selected')?.getAttribute('data-hash') === h, await rows.nth(2).getAttribute('data-hash'));
    assert.equal(await selected(), await rows.nth(2).getAttribute('data-hash'));
    assert.equal(await page.isVisible('#errorBar'), false);
  } finally {
    await browser.close();
    srv.close();
  }
});
