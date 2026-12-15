import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Locator } from 'playwright';
import { tempRepo, startServer, openApp } from '../../../test/helpers.ts';

const OUT = path.join(import.meta.dirname, '..', '..', '..', 'test-results');
// app.js: commit 'edit' turns `let a` into `var a`; the worktree then changes total 1 -> 2 and adds the greet line.
const repo = () => tempRepo(({ git, write }) => {
  write('app.js', 'let a = 1;\nconst total = 1;\n');
  git('add', '.'); git('commit', '-q', '-m', 'init');
  write('app.js', 'var a = 1;\nconst total = 1;\n');
  git('commit', '-q', '-am', 'edit');
  write('app.js', "var a = 1;\nconst total = 2;\nconst s = 'hi'; // greet\n");
});
// A refresh can repaint the pane between resolving and evaluating, and a detached span has no computed colour: read again.
const color = async (loc: Locator) => {
  for (let i = 0; i < 50; i++) {
    const c = await loc.evaluate((el) => (el.isConnected ? getComputedStyle(el).color : ''));
    if (c) return c;
    await new Promise((r) => setTimeout(r, 50));
  }
  return '';
};

test('diff syntax: token colours under line backgrounds and word marks, local and commit diffs', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 600 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo(), srv);
    await page.click('#changeTree .file[data-path="app.js"] span');
    const greet = page.locator('#diffBody td.add', { hasText: "const s = 'hi'" });
    await greet.locator('.tk-keyword').waitFor();
    assert.equal(await color(greet.locator('.tk-keyword', { hasText: 'const' })), 'rgb(199, 146, 234)');
    assert.equal(await color(greet.locator('.tk-string', { hasText: "'hi'" })), 'rgb(195, 232, 141)');
    assert.equal(await color(greet.locator('.tk-comment', { hasText: '// greet' })), 'rgb(97, 97, 97)');
    assert.equal(await greet.evaluate((td) => getComputedStyle(td).backgroundColor), 'rgba(195, 232, 141, 0.11)');
    // `2` sits in both a number token and the word mark.
    const two = await page.locator('#diffBody td.add', { hasText: 'const total = 2' }).evaluate((td) => {
      const s = [...td.querySelectorAll('span')].find((x) => x.textContent === '2' && !x.children.length)!;
      return { number: !!s.closest('.tk-number'), word: !!s.closest('.word'), color: getComputedStyle(s).color };
    });
    assert.deepEqual(two, { number: true, word: true, color: 'rgb(247, 140, 108)' });
    await page.screenshot({ path: path.join(OUT, 'diff-syntax-1-side-by-side.png') });

    // The commit's diff in the unified viewer: context, removed and added keywords are coloured.
    await page.click('#logTable tr:has-text("edit") td.subject');
    await page.locator('#details .file[data-path="app.js"]').click();
    await page.locator('#diffBody td.del', { hasText: 'let a' }).waitFor();
    await page.click('#diffToolbar button[data-setting=viewer]');
    await page.locator('.ctxmenu .mi', { hasText: 'Unified viewer' }).click();
    await page.locator('#diffBody table.unified').waitFor();
    const kw = (sel: string) => color(page.locator(`#diffBody table.unified ${sel} .tk-keyword`).first());
    assert.equal(await kw('td.del'), 'rgb(199, 146, 234)');
    assert.equal(await kw('td.add'), 'rgb(199, 146, 234)');
    assert.equal(await kw('td:not(.ln):not(.del):not(.add)'), 'rgb(199, 146, 234)');
    await page.screenshot({ path: path.join(OUT, 'diff-syntax-2-unified-commit.png') });
    assert.deepEqual(errors, []);
    assert.equal(await page.isVisible('#errorBar'), false);
  } finally {
    await browser.close();
    await srv.close();
  }
});

test('diff syntax: the core viewer without the feature has no token colours', async () => {
  const srv = await startServer({ featuresDir: fs.mkdtempSync(path.join(os.tmpdir(), 'no-features-')) });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo(), srv);
    await page.click('#changeTree .file[data-path="app.js"] span');
    await page.locator('#diffBody td.add', { hasText: 'greet' }).waitFor();
    assert.equal(await page.locator('#diffBody [class*="tk-"]').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
