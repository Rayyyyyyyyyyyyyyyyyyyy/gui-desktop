import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');
const short = (h: string) => h.slice(0, 8);

test('compare commits: Compare Versions, Compare with Local, Before with Local, Same Repository Version, Revision…, Changes to Parents', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'C1');
    write('b.txt', 'b\n'); g('add', '.'); g('commit', '-q', '-m', 'C2');
    write('a.txt', '3\n'); g('commit', '-q', '-am', 'C3');
    write('a.txt', 'L\n');
  });
  const [c3, c2, c1] = git(repo, 'rev-list', 'HEAD').trim().split('\n');
  const merge = tempRepo(({ git: g, write }) => {
    write('m.txt', '0\n'); write('f.txt', '0\n'); g('add', '.'); g('commit', '-q', '-m', 'base');
    g('switch', '-q', '-c', 'feature'); write('f.txt', 'f\n'); g('commit', '-q', '-am', 'P2');
    g('switch', '-q', 'main'); write('m.txt', 'm\n'); g('commit', '-q', '-am', 'P1');
    g('merge', '-q', '--no-ff', '-m', 'M', 'feature');
  });
  const [m, p1, p2] = git(merge, 'rev-list', '--parents', '-n1', 'HEAD').trim().split(' ');
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
    const disabled = (label: string) => item(label).evaluate((el) => el.classList.contains('disabled'));
    const row = (h: string) => page.locator(`#logTable tr[data-hash="${h}"]`);
    const panel = (title: string) => page.locator(`[data-window="git"] > .tabpanel[data-tab="changes:${title}"]`);
    const files = (title: string) => panel(title).locator('.file').allTextContents();
    const showDiff = async (title: string, file: string, del: string, add: string) => {
      await panel(title).locator(`.file[data-path="${file}"]`).click();
      await page.locator('#diffTitle', { hasText: `${file}  ·  ${title}` }).waitFor();
      assert.deepEqual(await page.locator('#diffBody td.del').allTextContents(), [del]);
      assert.deepEqual(await page.locator('#diffBody td.add').allTextContents(), [add]);
    };
    // Selects the tab first: of several tabs opened at once only the last one shows.
    const open = async (title: string) => {
      await page.locator(`[data-window="git"] .tab[data-tab="changes:${title}"] [role="tab"]`).click();
      await panel(title).waitFor();
      return files(title);
    };
    const toLog = () => page.locator('[data-window="git"] .tab[data-tab="log"] [role="tab"]').click();

    // One selected commit: Compare Versions is disabled.
    await row(c3).click();
    await row(c3).click({ button: 'right' });
    assert.ok(await disabled('Compare Versions'));
    await page.keyboard.press('Escape');

    // C3, ⌘-click C1, Compare Versions: older on the left.
    await row(c1).click({ modifiers: ['Meta'] });
    await row(c1).click({ button: 'right' });
    assert.ok(await disabled('Compare with Local'));
    await item('Compare Versions').click();
    const versions = `Compare ${short(c1)} and ${short(c3)}`;
    assert.deepEqual(await open(versions), ['a.txt', 'b.txt']);
    await showDiff(versions, 'a.txt', '1', '3');
    await page.screenshot({ path: path.join(SHOTS, 'compare-versions.png') });

    // Right-click C1 alone ▸ Compare with Local.
    await toLog();
    await row(c1).click();
    await page.locator('#details .meta', { hasText: c1 }).waitFor();
    await row(c1).click({ button: 'right' });
    await item('Compare with Local').click();
    const c1Local = `Compare ${short(c1)} with Local`;
    assert.deepEqual(await open(c1Local), ['a.txt', 'b.txt']);
    await showDiff(c1Local, 'a.txt', '1', 'L');

    // Root commit C1 in the changes browser: no parent, so Compare Before with Local is disabled; no merge item.
    await toLog();
    await page.locator('#details .file[data-path="a.txt"]').click({ button: 'right' });
    assert.ok(await disabled('Compare Before with Local'));
    assert.equal(await item('Show Changes to Parents').count(), 0);
    await page.keyboard.press('Escape');

    // C3's a.txt ▸ Compare with Local, and ▸ Compare Before with Local (C2).
    await row(c3).click();
    await page.locator('#details .meta', { hasText: c3 }).waitFor();
    await page.locator('#details .file[data-path="a.txt"]').click({ button: 'right' });
    await item('Compare with Local').click();
    const c3Local = `Compare ${short(c3)} with Local`;
    assert.deepEqual(await open(c3Local), ['a.txt']);
    await showDiff(c3Local, 'a.txt', '3', 'L');
    await toLog();
    await page.locator('#details .file[data-path="a.txt"]').click({ button: 'right' });
    await item('Compare Before with Local').click();
    const c2Local = `Compare ${short(c2)} with Local`;
    assert.deepEqual(await open(c2Local), ['a.txt']);
    await showDiff(c2Local, 'a.txt', '1', 'L');

    // Changes tree ▸ Compare with the Same Repository Version.
    await page.click('#changeTree .file[data-path="a.txt"]', { button: 'right' });
    await item('Compare with the Same Repository Version').click();
    assert.deepEqual(await open('Compare HEAD with Local'), ['a.txt']);
    await showDiff('Compare HEAD with Local', 'a.txt', '3', 'L');

    // Compare with Revision…: Esc opens nothing; picking C1 and ↩ opens its tab.
    const dialog = page.locator('.dialog[aria-label="Compare with Revision"]');
    const tabs = page.locator('[data-window="git"] .tab');
    await toLog();
    const before = await tabs.count();
    await page.click('#changeTree .file[data-path="a.txt"]', { button: 'right' });
    await item('Compare with Revision…').click();
    await dialog.waitFor();
    assert.deepEqual(await dialog.locator('label.check b').allTextContents(), [`${short(c3)} C3`, `${short(c1)} C1`]);
    assert.ok(await dialog.locator(`input[value="${c3}"]`).isChecked());
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await tabs.count(), before);
    await page.click('#changeTree .file[data-path="a.txt"]', { button: 'right' });
    await item('Compare with Revision…').click();
    await dialog.waitFor();
    await dialog.locator(`input[value="${c1}"]`).check();
    await page.keyboard.press('Enter');
    await page.locator('[data-window="git"] .tab[data-tab="changes:' + c1Local + '"] [role="tab"][aria-selected="true"]').waitFor();
    assert.deepEqual(await files(c1Local), ['a.txt']);
    await showDiff(c1Local, 'a.txt', '1', 'L');

    // Merge repo: Show Changes to Parents opens one tab per parent; clean HEAD ▸ Compare with Local is empty.
    await openApp(page, merge);
    await row(m).click();
    await page.locator('#details .meta', { hasText: m }).waitFor();
    await page.locator('#details .file').first().click({ button: 'right' });
    await item('Show Changes to Parents').click();
    assert.deepEqual(await open(`Compare ${short(p2)} and ${short(m)}`), ['m.txt']);
    assert.deepEqual(await open(`Compare ${short(p1)} and ${short(m)}`), ['f.txt']);
    await toLog();
    await row(m).click({ button: 'right' });
    await item('Compare with Local').click();
    await panel(`Compare ${short(m)} with Local`).locator('.dim', { hasText: 'No changes' }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
