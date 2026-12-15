import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const OUT = path.join(import.meta.dirname, '..', '..', '..', 'test-results');

// main (current), dev, feature/a, feature/b, origin/main, tag v1 on the first commit; dev was checked out before main.
function specRepo() {
  return tempRepo(({ git: g, write }) => {
    write('a.txt', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'one'); g('tag', 'v1');
    write('a.txt', '2\n'); g('commit', '-qam', 'two');
    g('branch', 'dev'); g('branch', 'feature/a'); g('branch', 'feature/b');
    write('.git/gui-desktop.json', '{"favorites":[]}'); // no favorites, so main is not pinned first (branch-favorites-tracking)
    g('remote', 'add', 'origin', 'https://example.invalid/r.git');
    g('update-ref', 'refs/remotes/origin/main', 'HEAD');
    g('checkout', '-q', 'dev'); g('checkout', '-q', 'main');
  });
}

test('branches popup: sections, groups, speed search, keyboard, tags and Checkout Tag or Revision…', async () => {
  const repo = specRepo();
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    await page.locator('#branchBtn', { hasText: 'main' }).waitFor();
    const rows = () => page.locator('#branchList > div').allTextContents();
    const open = async () => { await page.click('#branchBtn'); await page.locator('#branchList .bp-tag').waitFor(); };

    // The Git menu holds the same action right after New Branch….
    await page.click('#gitMenuBtn');
    const menu = await page.locator('.ctxmenu .mi > span:first-child').allTextContents();
    assert.equal(menu[menu.indexOf('New Branch…') + 1], 'Checkout Tag or Revision…');
    await page.keyboard.press('Escape');

    await open();
    assert.deepEqual(await rows(), ['New Branch…', 'Checkout Tag or Revision…', 'Recent', 'dev', 'Local', 'dev', '▸ feature', 'main', 'Remote', '▸ origin', 'Tags', 'v1']);
    await page.locator('#branchList .bp-group', { hasText: 'feature' }).click();
    assert.deepEqual((await rows()).slice(6, 9), ['▾ feature', 'a', 'b']);
    await page.screenshot({ path: path.join(OUT, 'branches-popup-sections.png') });

    await page.fill('#branchSearch', 'fb');
    assert.deepEqual(await rows(), ["＋ New branch 'fb'", 'Local', '▾ feature', 'b']);
    assert.deepEqual(await page.locator('#branchList .bp-match').allTextContents(), ['b']);
    await page.screenshot({ path: path.join(OUT, 'branches-popup-search.png') });
    await page.fill('#branchSearch', 'tag');
    assert.deepEqual(await page.locator('#branchList .bp-action .bp-match').allTextContents(), ['T', 'a', 'g']);
    assert.equal(await page.locator('#branchList .bp-action', { hasText: 'New Branch…' }).count(), 0);

    // ↓ skips the Recent header; → opens dev's Git.Branch submenu; Esc closes it, then the popup.
    await page.fill('#branchSearch', '');
    await page.press('#branchSearch', 'ArrowDown');
    await page.press('#branchSearch', 'ArrowDown');
    assert.equal(await page.locator('#branchList .item.active').textContent(), 'dev');
    await page.press('#branchSearch', 'ArrowRight');
    assert.equal(await page.locator('.ctxmenu .mi > span:first-child').first().textContent(), 'Checkout');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.ctxmenu').count(), 0);
    // ← on a child collapses its group; → expands it again.
    for (let k = 0; k < 3; k++) await page.press('#branchSearch', 'ArrowDown');
    assert.equal(await page.locator('#branchList .item.active').textContent(), 'a');
    await page.press('#branchSearch', 'ArrowLeft');
    assert.equal(await page.locator('#branchList .item.active').textContent(), '▸ feature');
    await page.press('#branchSearch', 'ArrowRight');
    assert.equal(await page.locator('#branchList .item.active').textContent(), '▾ feature');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#branchPopup'), false);

    // ↩ on New Branch… runs the Git menu's item.
    await open();
    await page.press('#branchSearch', 'Enter');
    await page.locator('.dialog[aria-label="Create New Branch"] input[name="checkout"]:checked').waitFor();
    await page.keyboard.press('Escape');

    // A tag row: New Branch from 'v1'… makes a branch at the tag; Checkout detaches there.
    await open();
    await page.locator('#branchList .bp-tag', { hasText: 'v1' }).click();
    await page.locator('.ctxmenu .mi', { hasText: "New Branch from 'v1'…" }).click();
    await page.fill('.dialog input[name="name"]', 'hotfix');
    await page.press('.dialog input[name="name"]', 'Enter');
    await page.locator('#branchBtn', { hasText: 'hotfix' }).waitFor();
    assert.equal(git(repo, 'rev-parse', 'hotfix'), git(repo, 'rev-parse', 'v1'));
    await open();
    await page.locator('#branchList .bp-tag', { hasText: 'v1' }).click();
    await page.locator('.ctxmenu .mi', { hasText: /^Checkout$/ }).click();
    await page.locator('#branchBtn', { hasText: 'detached HEAD' }).waitFor();
    assert.match(git(repo, 'status'), /HEAD detached at v1/);

    // Checkout Tag or Revision… from the popup: an unknown ref reaches the error bar, a real one detaches.
    git(repo, 'checkout', '-q', 'main');
    await page.keyboard.press('Meta+r');
    await page.locator('#branchBtn', { hasText: 'main' }).waitFor();
    await open();
    await page.locator('#branchList .bp-action', { hasText: 'Checkout Tag or Revision…' }).click();
    await page.fill('.dialog[aria-label="Checkout Tag or Revision"] input[name="ref"]', 'nope');
    await page.press('.dialog input[name="ref"]', 'Enter');
    await page.locator('#errorText', { hasText: 'fatal: invalid reference: nope' }).waitFor();
    assert.equal(git(repo, 'branch', '--show-current'), 'main\n');
    await open();
    await page.locator('#branchList .bp-action', { hasText: 'Checkout Tag or Revision…' }).click();
    await page.fill('.dialog input[name="ref"]', 'v1');
    await page.press('.dialog input[name="ref"]', 'Enter');
    await page.locator('#branchBtn', { hasText: 'detached HEAD' }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});

test('branches popup in an unborn repo: New Branch… disabled, no Recent or Tags', async () => {
  const repo = tempRepo();
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await openApp(page, repo);
    await page.click('#branchBtn');
    await page.locator('#branchList .bp-action', { hasText: 'Checkout Tag or Revision…' }).waitFor();
    await page.waitForTimeout(200); // let branchPopupRefs answer
    assert.deepEqual(await page.locator('#branchList > div').allTextContents(), ['New Branch…', 'Checkout Tag or Revision…']);
    assert.equal(await page.locator('#branchList .bp-action.disabled').textContent(), 'New Branch…');
    assert.equal(await page.isVisible('#errorBar'), false);
  } finally {
    await browser.close();
    await srv.close();
  }
});
