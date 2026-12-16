import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Locator, Page } from 'playwright';
import { tempRepo, startServer, openApp } from '../../../test/helpers.ts';

const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1, `${what}: ${got}, want ${want}`);
const size = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;
async function drag(page: Page, splitter: Locator, dx: number, dy: number) {
  const b = (await splitter.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  // pointerup saves; wait until the setting is on disk.
  await Promise.all([page.waitForResponse((r) => r.url().endsWith('/api/settingsSet')), page.mouse.up()]);
}

test('splitters resize panes, stop at the 80px rule, move by keys, hide with their pane, and keep sizes across restart', async () => {
  const repo = tempRepo(({ git, write }) => { write('a.txt', 'a\n'); git('add', '.'); git('commit', '-q', '-m', 'init'); });
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gui-state-'));
  let srv = await startServer({ stateDir });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const commitSplit = page.locator('.pane-splitter[aria-label="Resize Commit pane"]');
    const gitSplit = page.locator('.pane-splitter[aria-label="Resize Git pane"]');
    await commitSplit.waitFor();
    assert.equal(await page.locator('.pane-splitter[role=separator][tabindex="0"]').count(), 4);
    assert.equal(await commitSplit.getAttribute('aria-orientation'), 'vertical');
    assert.equal(await gitSplit.getAttribute('aria-orientation'), 'horizontal');

    // 1. Drag the commit splitter 100px right and the git splitter 50px up.
    const w0 = (await size(page, '#commitPane')).width, h0 = (await size(page, '#gitPane')).height;
    await drag(page, commitSplit, 100, 0);
    near((await size(page, '#commitPane')).width, w0 + 100, 'commit pane width');
    await drag(page, gitSplit, 0, -50);
    near((await size(page, '#gitPane')).height, h0 + 50, 'git pane height');

    // 5. ArrowRight on the focused commit splitter: 10px wider, saved.
    await commitSplit.focus();
    await Promise.all([page.waitForResponse((r) => r.url().endsWith('/api/settingsSet')), page.keyboard.press('ArrowRight')]);
    near((await size(page, '#commitPane')).width, w0 + 110, 'commit pane width after ArrowRight');

    // 3. Restart with the same stateDir: the sizes come back.
    await srv.close();
    srv = await startServer({ stateDir });
    await openApp(page, repo);
    await commitSplit.waitFor();
    near((await size(page, '#commitPane')).width, w0 + 110, 'commit pane width after restart');
    near((await size(page, '#gitPane')).height, h0 + 50, 'git pane height after restart');

    // 2. Dragging far past the limit leaves the neighbor 80px.
    await drag(page, commitSplit, 2000, 0);
    near((await size(page, '#diffPane')).width, 80, 'diff pane width');
    await drag(page, gitSplit, 0, -2000);
    near((await size(page, '#top')).height, 80, 'top height');
    await drag(page, page.locator('.pane-splitter[aria-label="Resize Commit details"]'), -2000, 0);
    near((await size(page, '#logPane')).width, 80, 'log pane width');

    // 4. ⌘0 and ⌘9 hide the pane and its splitter.
    await page.locator('#diffBody').click();
    await page.keyboard.press('Meta+Digit0');
    assert.equal(await page.isVisible('#commitPane'), false);
    assert.equal(await commitSplit.isVisible(), false);
    await page.keyboard.press('Meta+Digit9');
    assert.equal(await gitSplit.isVisible(), false);
    await page.keyboard.press('Meta+Digit0');
    assert.equal(await commitSplit.isVisible(), true);

    // 6. No page errors.
    assert.deepEqual(errors, []);
    assert.equal(await page.isVisible('#errorBar'), false);
  } finally {
    await browser.close();
    await srv.close();
  }
});
