import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const OUT = path.join(import.meta.dirname, '..', '..', '..', 'test-results');
const LINES = Array.from({ length: 40 }, (_, i) => `${i + 1}\n`).join('');

test('» reverts a hunk with no dialog, Undo restores it, the banner expires; no » for an added file or without the feature', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', LINES); g('add', '.'); g('commit', '-q', '-m', 'init');
    write('a.txt', LINES.replace('\n5\n', '\nfive\n').replace('\n35\n', '\nthirty-five\n'));
    write('new.txt', 'new\n'); g('add', 'new.txt');
  });
  const before = git(repo, 'diff', '--', 'a.txt');
  const browser = await chromium.launch();
  let srv = await startServer();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 600 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install();
    await openApp(page, repo);
    const revert = page.locator('#diffBody tr.hunk button[aria-label="Revert"]');
    const hunks = page.locator('#diffBody tr.hunk');
    const banner = page.locator('.banner', { hasText: 'Reverted a chunk of a.txt' });

    await page.click('#changeTree .file[data-path="a.txt"] span');
    await hunks.nth(1).waitFor();
    assert.equal(await revert.count(), 2);
    await revert.first().click();
    await banner.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('#diffBody tr.hunk').length === 1);
    assert.equal(await page.locator('[role="dialog"]').count(), 0);
    assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), LINES.replace('\n35\n', '\nthirty-five\n'));
    await page.screenshot({ path: path.join(OUT, 'diff-chunk-revert-banner.png') });

    await banner.getByRole('button', { name: 'Undo' }).click();
    await banner.waitFor({ state: 'detached' });
    await hunks.nth(1).waitFor();
    assert.equal(git(repo, 'diff', '--', 'a.txt'), before);

    await revert.first().click();
    await banner.waitFor();
    await page.clock.fastForward(10000);
    await banner.waitFor({ state: 'detached' });

    await page.click('#changeTree .file[data-path="new.txt"] span');
    await page.locator('#diffTitle', { hasText: 'new.txt' }).waitFor();
    await hunks.first().waitFor();
    assert.equal(await revert.count(), 0);
    assert.deepEqual(errors, []);

    // Core alone shows no ».
    await srv.close();
    srv = await startServer({ featuresDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gui-nofeatures-')) });
    await openApp(page, repo);
    await page.click('#changeTree .file[data-path="a.txt"] span');
    await hunks.first().waitFor();
    assert.equal(await revert.count(), 0);
  } finally {
    await browser.close();
    await srv.close();
  }
});
