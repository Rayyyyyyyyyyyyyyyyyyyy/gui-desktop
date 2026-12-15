import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');
const short = (h: string) => h.slice(0, 8);
const XSS = '<script>alert(1)</script>';

test('Show Repository at Revision browses a commit; Open Repository Version opens a file at a commit', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'one\n'); write('src/b.js', 'b\n'); write('x.html', `${XSS}\n`); write('img.bin', 'x\0y'); g('add', '.'); g('commit', '-q', '-m', 'C1');
    write('a.txt', 'two\n'); write('c.txt', 'c\n'); g('add', '.'); g('commit', '-q', '-m', 'C2');
    g('rm', '-q', 'c.txt'); g('commit', '-q', '-m', 'C3');
    write('a.txt', 'L\n');
  });
  const [c3, c2, c1] = git(repo, 'rev-list', 'HEAD').trim().split('\n');
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [], dialogs: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
    const row = (h: string) => page.locator(`#logTable tr[data-hash="${h}"]`);
    const tab = (id: string) => page.locator(`[data-window="git"] .tab[data-tab="${id}"]`);
    const active = (id: string) => tab(id).locator('[role="tab"][aria-selected="true"]');
    const panel = page.locator(`[data-window="git"] > .tabpanel[data-tab="repo:${c1}"]`);
    const content = panel.locator('.repo-content');
    const showRepo = async () => {
      await page.locator('[data-window="git"] .tab[data-tab="log"] [role="tab"]').click();
      await row(c1).click({ button: 'right' });
      await item('Show Repository at Revision').click();
      await active(`repo:${c1}`).waitFor();
    };

    // Right-click C1 ▸ Show Repository at Revision: folders first, collapsed, no c.txt.
    await showRepo();
    assert.equal(await tab(`repo:${c1}`).locator('[role="tab"]').textContent(), `Repository at ${short(c1)}`);
    assert.deepEqual(await panel.locator('.repo-tree > *').evaluateAll((els) => els.map((el) => (el.querySelector(':scope > summary') ?? el).textContent)), ['src', 'a.txt', 'img.bin', 'x.html']);
    assert.ok(!(await panel.locator('.repo-file[data-path="src/b.js"]').isVisible()));
    await panel.locator('summary', { hasText: 'src' }).click();
    await panel.locator('.repo-file[data-path="src/b.js"]').waitFor();

    // File content with line numbers; HTML stays text; binary says so.
    await panel.locator('.repo-file[data-path="a.txt"]').click();
    await content.locator('tr', { hasText: 'one' }).waitFor();
    assert.deepEqual(await content.locator('tr').evaluateAll((rs: HTMLTableRowElement[]) => rs.map((r) => [...r.cells].map((c) => c.textContent))), [['1', 'one']]);
    await panel.locator('.repo-file[data-path="x.html"]').click();
    await content.locator('td', { hasText: XSS }).waitFor();
    assert.equal(await content.locator('script').count(), 0);
    await panel.locator('.repo-file[data-path="img.bin"]').click();
    await content.locator('.dim', { hasText: 'Binary file' }).waitFor();
    await page.screenshot({ path: path.join(SHOTS, 'repo-at-revision.png') });

    // Reopening C1 activates the one existing tab.
    await showRepo();
    assert.equal(await tab(`repo:${c1}`).count(), 1);

    // C2 ▸ a.txt ▸ Open Repository Version shows C2's text, not the local one.
    await page.locator('[data-window="git"] .tab[data-tab="log"] [role="tab"]').click();
    await row(c2).click();
    await page.locator('#details .meta', { hasText: c2 }).waitFor();
    await page.locator('#details .file[data-path="a.txt"]').click({ button: 'right' });
    await item('Open Repository Version').click();
    await active(`rev:${c2}:a.txt`).waitFor();
    assert.equal(await tab(`rev:${c2}:a.txt`).locator('[role="tab"]').textContent(), `a.txt (${short(c2)})`);
    assert.equal(await page.locator(`[data-window="git"] > .tabpanel[data-tab="rev:${c2}:a.txt"] td:not(.repo-ln)`).textContent(), 'two');

    // A deleted file has no repository version at that commit.
    await page.locator('[data-window="git"] .tab[data-tab="log"] [role="tab"]').click();
    await row(c3).click();
    await page.locator('#details .meta', { hasText: c3 }).waitFor();
    await page.locator('#details .file[data-path="c.txt"]').click({ button: 'right' });
    assert.ok(await item('Open Repository Version').evaluate((el) => el.classList.contains('disabled')));
    await page.keyboard.press('Escape');

    assert.deepEqual(errors, []);
    assert.deepEqual(dialogs, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
