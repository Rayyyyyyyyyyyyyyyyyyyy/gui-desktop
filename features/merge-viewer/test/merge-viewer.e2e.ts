import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer, openApp, git } from '../../../test/helpers.ts';
import { mergeConflict, LINES } from './repos.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('merge viewer: Cancel leaves the file, then resolve chunk by chunk and Apply', async () => {
  const repo = mergeConflict();
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // conflict-list enables Merge… from its conflictList result, which lands after the tree renders.
    const listed = page.waitForResponse((r) => r.url().endsWith('/api/conflictList'));
    await openApp(page, repo);
    const viewer = page.locator('.merge-dialog');
    const confirm = page.locator('form.dialog');
    const status = () => viewer.locator('.merge-status').textContent();
    const unmerged = () => git(repo, 'ls-files', '-u');
    const file = '#changeTree .file[data-path="f.txt"]';
    await page.locator(file).waitFor();
    await listed;

    // Changes menu: Merge… is enabled for the both-modified file and opens the viewer.
    await page.click(file, { button: 'right' });
    await page.locator('.ctxmenu .mi:not(.disabled)', { hasText: 'Merge…' }).click();
    await viewer.waitFor();
    assert.equal(await viewer.locator('.title').textContent(), 'Merge Revisions for f.txt');
    assert.deepEqual(await viewer.locator('.merge-head').allTextContents(), ['Your version', '', 'Result', '', 'Their version']);
    assert.equal(await status(), '2 changes. 1 conflict.');
    assert.equal(await viewer.locator('textarea').evaluateAll((ts) => ts.map((t) => (t as HTMLTextAreaElement).value).join('')), LINES); // starts as base

    // Cancel after applying a chunk asks first and leaves the conflict as git wrote it.
    await viewer.locator('button[data-side="yours"]', { hasText: '»' }).first().click();
    await viewer.locator('button', { hasText: 'Cancel' }).click();
    assert.equal(await confirm.locator('.msg').textContent(), 'Are you sure you want to exit without applying changes?');
    await confirm.locator('button.primary').click();
    await viewer.waitFor({ state: 'detached' });
    assert.match(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), /^<<<<<<< /m);
    assert.notEqual(unmerged(), '');

    // Git ▸ Resolve Conflicts… ▸ Merge… opens it again from base.
    await page.click('#gitMenuBtn');
    await page.locator('.ctxmenu .mi', { hasText: 'Resolve Conflicts…' }).click();
    const conflicts = page.locator('.conflict-dialog');
    await conflicts.locator('.conflict-row[data-path="f.txt"]').click();
    await conflicts.locator('button', { hasText: 'Merge…' }).click();
    await viewer.waitFor();
    await page.screenshot({ path: path.join(SHOTS, 'merge-viewer-open.png') });

    // Apply All Non-Conflicting Changes leaves only the conflict.
    await viewer.locator('button', { hasText: 'Apply All Non-Conflicting Changes' }).click();
    assert.equal(await status(), 'No changes. 1 conflict.');
    assert.equal(await viewer.locator('.merge-conflict button').count(), 4);

    // Apply with the conflict unprocessed asks; Cancel keeps the viewer open and the file unmerged.
    await viewer.locator('button.primary', { hasText: 'Apply' }).click();
    assert.equal(await confirm.locator('.msg').textContent(), 'There are 0 changes and 1 conflicts left unprocessed. Save changes and mark the conflict resolved anyway?');
    await confirm.locator('button', { hasText: 'Cancel' }).click();
    await confirm.waitFor({ state: 'detached' });
    assert.ok(await viewer.isVisible());
    assert.notEqual(unmerged(), '');

    // « takes theirs on the conflict, × drops yours; then Apply saves and stages without asking.
    await viewer.locator('.merge-conflict button', { hasText: '«' }).click();
    await viewer.locator('.merge-conflict button[data-side="yours"]', { hasText: '×' }).click();
    assert.equal(await status(), 'No changes. No conflicts.');
    await page.screenshot({ path: path.join(SHOTS, 'merge-viewer-resolved.png') });
    await viewer.locator('button.primary', { hasText: 'Apply' }).click();
    await viewer.waitFor({ state: 'detached' });
    await conflicts.waitFor({ state: 'detached' }); // the Conflicts dialog closes once nothing is left
    const expected = LINES.replace('line 2', 'main 2').replace('line 5', 'other 5').replace('line 8', 'other 8');
    assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), expected);
    assert.equal(unmerged(), '');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
