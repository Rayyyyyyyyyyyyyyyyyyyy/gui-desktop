import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('patches: create from a file and a commit, then apply from the clipboard', async () => {
  const repo = tempRepo(({ git: g, write }) => { write('f.txt', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'init'); write('f.txt', 'b\n'); });
  const head = git(repo, 'rev-parse', 'HEAD').trim();
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: srv.url });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
    const patchMenu = async () => { await page.click('#gitMenuBtn'); await item('Patch').hover(); };
    // Escape closes one menu level at a time.
    const closeMenus = async () => { while (await page.locator('.ctxmenu').count()) await page.keyboard.press('Escape'); };
    const saved = async (click: () => Promise<unknown>) => {
      const [dl] = await Promise.all([page.waitForEvent('download'), click()]);
      return { name: dl.suggestedFilename(), text: fs.readFileSync(await dl.path(), 'utf8') };
    };
    const file = '#changeTree .file[data-path="f.txt"]';
    await page.locator(file).waitFor();

    // Right-click ▸ Create Patch from Local Changes… downloads the file's diff against HEAD.
    await page.click(file, { button: 'right' });
    const local = await saved(() => item('Create Patch from Local Changes…').click());
    assert.equal(local.name, 'local-changes.patch');
    assert.equal(local.text, git(repo, 'diff', '--binary', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD', '--', 'f.txt'));

    // Log ▸ Create Patch… names the download after the commit.
    await page.click(`#logTable tr[data-hash="${head}"] td.subject`, { button: 'right' });
    const commit = await saved(() => item('Create Patch…').click());
    assert.equal(commit.name, `${head.slice(0, 8)}.patch`);
    assert.match(commit.text, /^diff --git a\/f\.txt b\/f\.txt\nnew file mode/);

    // Git ▸ Patch lists its items in WebStorm order; Create is disabled with nothing checked.
    await patchMenu();
    const sub = page.locator('.ctxmenu').last();
    assert.deepEqual(await sub.locator('.mi > span:first-child').allTextContents(), ['Create Patch from Local Changes…', 'Apply Patch…', 'Apply Patch from Clipboard…']);
    await page.screenshot({ path: path.join(SHOTS, 'patches-submenu.png') });
    await closeMenus();
    await page.locator(`${file} input[type="checkbox"]`).uncheck();
    await patchMenu();
    assert.ok(await page.locator('.ctxmenu .mi.disabled', { hasText: 'Create Patch from Local Changes…' }).count());
    await closeMenus();

    // Roll back, then Apply Patch from Clipboard… previews f.txt and brings the change back.
    git(repo, 'checkout', '--', 'f.txt');
    await page.keyboard.press('Meta+r');
    await page.locator(file).waitFor({ state: 'detached' });
    await page.evaluate((t) => navigator.clipboard.writeText(t), local.text);
    await patchMenu();
    await item('Apply Patch from Clipboard…').click();
    const dialog = page.locator('.dialog[aria-label="Apply Patch"]');
    assert.equal(await dialog.locator('.msg').textContent(), 'f.txt +1 −1');
    await page.screenshot({ path: path.join(SHOTS, 'patches-apply-dialog.png') });
    await dialog.locator('button.primary', { hasText: 'Apply' }).click();
    await page.locator(file).waitFor();
    assert.equal(fs.readFileSync(path.join(repo, 'f.txt'), 'utf8'), 'b\n');

    // Text that is not a patch reaches the error bar, and no dialog opens.
    await page.evaluate(() => navigator.clipboard.writeText('hello'));
    await patchMenu();
    await item('Apply Patch from Clipboard…').click();
    await page.locator('#errorText', { hasText: 'No valid patches in input (allow with "--allow-empty")' }).waitFor();
    assert.equal(await dialog.count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
