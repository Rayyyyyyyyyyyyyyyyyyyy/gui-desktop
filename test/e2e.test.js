import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com',
});
const { start } = await import('../server.js');

const OUT = path.join(import.meta.dirname, '..', 'test-results');
const lines = (edit = {}) => Array.from({ length: 30 }, (_, i) => edit[i] ?? `line ${i}`).join('\n') + '\n';

function makeRepo() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-e2e-')));
  const sh = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  const write = (f, s) => fs.writeFileSync(path.join(dir, f), s);
  sh('init', '-q', '-b', 'main');
  write('f.txt', lines());
  sh('add', '.'); sh('commit', '-q', '-m', 'Initial commit');
  sh('switch', '-q', '-c', 'feature');
  write('g.txt', 'feature\n'); sh('add', '.'); sh('commit', '-q', '-m', 'Add feature file');
  sh('switch', '-q', 'main');
  write('h.txt', 'main\n'); sh('add', '.'); sh('commit', '-q', '-m', 'Add main file');
  sh('merge', '-q', '--no-ff', 'feature', '-m', "Merge branch 'feature'");
  write('f.txt', lines({ 1: 'FIRST', 28: 'SECOND' }));
  write('new.txt', 'untracked\n');
  return { dir, sh };
}

test('commit one hunk through the UI', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { dir, sh } = makeRepo();
  const srv = await start();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${srv.url}/?repo=${encodeURIComponent(dir)}&token=${srv.token}`);
    await page.click('#changeTree .file[data-path="f.txt"] span');
    const hunkBoxes = page.locator('#diffBody tr.hunk input');
    await hunkBoxes.nth(1).waitFor();
    assert.equal(await hunkBoxes.count(), 2);
    // Unversioned files start unchecked, changes checked.
    assert.equal(await page.isChecked('#changeTree .file[data-path="new.txt"] input'), false);
    await page.screenshot({ path: path.join(OUT, '1-changes-diff.png') });

    await hunkBoxes.nth(1).uncheck();
    assert.equal(await page.$eval('#changeTree .file[data-path="f.txt"] input', (cb) => cb.indeterminate), true);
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
    await page.waitForFunction(() => { const cb = document.querySelector('#changeTree .file[data-path="f.txt"] input'); return cb && !cb.checked && !cb.indeterminate; });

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

    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.keyboard.press('Meta+r');
    await page.waitForTimeout(200);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
