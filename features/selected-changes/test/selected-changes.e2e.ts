import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('Cherry-Pick Selected Changes applies one file of a commit on another branch', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'a\n'); write('b.txt', 'b\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'side'); write('a.txt', 'side a\n'); write('b.txt', 'side b\n'); g('commit', '-q', '-am', 'C');
    g('switch', '-q', 'main');
  });
  const c = git(repo, 'rev-parse', 'side').trim();
  const head = git(repo, 'rev-parse', 'HEAD').trim();
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });

    await page.locator(`#logTable tr[data-hash="${c}"] td.subject`).click();
    await page.locator('#details .meta', { hasText: c }).waitFor();
    await page.locator('#details .file[data-path="a.txt"]').click({ button: 'right' });
    const labels = await page.locator('.ctxmenu .mi > span:first-child').allTextContents();
    const at = (l: string) => labels.indexOf(l);
    assert.ok(at('Show Diff') < at('Revert Selected Changes') && at('Revert Selected Changes') < at('Cherry-Pick Selected Changes'), labels.join(', '));
    await page.screenshot({ path: path.join(SHOTS, 'selected-changes-menu.png') });
    await item('Cherry-Pick Selected Changes').click();

    await page.locator('#changeTree .file[data-path="a.txt"]').waitFor();
    assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'side a\n');
    assert.equal(fs.readFileSync(path.join(repo, 'b.txt'), 'utf8'), 'b\n');
    assert.equal(await page.locator('#changeTree .file[data-path="b.txt"]').count(), 0);
    assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), head);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
