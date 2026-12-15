import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const OUT = path.join(import.meta.dirname, '..', '..', '..', 'test-results');

// A clone whose main is 1 ahead of and 2 behind the fetched origin/main, with dev, feature/a, feature/b and origin/dev.
function cloneRepo() {
  const upstream = tempRepo(({ git: g, write }) => { write('a.txt', '1\n'); g('add', '.'); g('commit', '-q', '-m', 'one'); g('branch', 'dev'); });
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-test-')));
  git(upstream, 'clone', '-q', upstream, repo);
  for (const b of ['dev', 'feature/a', 'feature/b']) git(repo, 'branch', '-q', '--no-track', b);
  fs.writeFileSync(path.join(repo, 'b.txt'), 'local\n');
  git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'local');
  for (const m of ['two', 'three']) git(upstream, 'commit', '-q', '--allow-empty', '-m', m);
  git(repo, 'fetch', '-q');
  return repo;
}

test('branch favorites: stars, favorites first, counts, persistence and the grouped branch tree', async () => {
  const repo = cloneRepo();
  const file = path.join(repo, '.git', 'gui-desktop.json');
  let srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    await page.locator('#branchBtn', { hasText: '↙2' }).waitFor();
    assert.equal(await page.textContent('#branchBtn'), 'main ↙2 ↗1');

    const local = async () => { const t = await page.locator('#branchList > div').allTextContents(); return t.slice(t.indexOf('Local') + 1, t.indexOf('Remote')); };
    const popupStar = (name: string) => page.locator(`#branchList .bp-branch[data-name="${name}"] .bf-star`);
    // A star that is off shows only while its row is hovered.
    const star = async (row: string) => { await page.hover(row); await page.click(`${row} .bf-star`); };
    await page.click('#branchBtn');
    await popupStar('main').waitFor();
    assert.deepEqual(await local(), ['main ↙2 ↗1', 'dev', '▸ feature']);
    assert.equal(await popupStar('main').getAttribute('aria-pressed'), 'true');
    assert.equal(await popupStar('dev').getAttribute('aria-pressed'), 'false');
    assert.equal(fs.existsSync(file), false);

    // Starring dev keeps the popup open on main and lists dev right after main.
    await star('#branchList .bp-branch[data-name="dev"]');
    await page.locator('#branchList .bp-branch[data-name="dev"] .bf-star.on').waitFor();
    assert.deepEqual(await local(), ['main ↙2 ↗1', 'dev', '▸ feature']);
    assert.equal(await page.isVisible('#branchPopup'), true);
    assert.equal(await page.locator('.ctxmenu').count(), 0);
    assert.equal(git(repo, 'branch', '--show-current'), 'main\n');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).favorites, ['refs/heads/main', 'refs/heads/master', 'refs/heads/dev']);
    // Unstarring main moves it out of the favorites.
    await star('#branchList .bp-branch[data-name="main"]');
    await page.locator('#branchList .bp-branch[data-name="main"] .bf-star:not(.on)').waitFor({ state: 'attached' });
    assert.deepEqual(await local(), ['dev', '▸ feature', 'main ↙2 ↗1']);
    await page.screenshot({ path: path.join(OUT, 'branch-favorites-popup.png') });

    // Both survive a server restart.
    await srv.close();
    srv = await startServer();
    await openApp(page, repo, srv);
    await page.locator('#branchBtn', { hasText: 'main' }).waitFor();
    await page.click('#branchBtn');
    await page.locator('#branchList .bp-branch[data-name="dev"] .bf-star.on').waitFor();
    assert.equal(await popupStar('main').getAttribute('aria-pressed'), 'false');
    await page.keyboard.press('Escape');

    // The tree: a group row toggles without filtering, a grouped row filters, a remote star is its own favorite.
    const tree = () => page.locator('#branchTree > div').allTextContents();
    assert.deepEqual(await tree(), ['All', 'Local', 'dev', '▸ feature', 'main', 'Remote', '▸ origin']);
    await page.click('#branchTree [data-group="group:local:feature"]');
    assert.deepEqual((await tree()).slice(3, 6), ['▾ feature', 'a', 'b']);
    assert.equal(await page.getAttribute('#branchTree [data-all]', 'class'), 'selected');
    await page.click('#branchTree [data-name="feature/a"]');
    await page.locator('#branchTree .selected[data-name="feature/a"]').waitFor();
    await page.locator('#logTable tr', { hasText: 'local' }).waitFor({ state: 'detached' });
    assert.equal(await page.locator('#logTable tr[data-hash]').count(), 1);
    await page.locator('#logTable tr', { hasText: 'one' }).waitFor();
    await page.click('#branchTree [data-group="group:remote:origin"]');
    await star('#branchTree [data-name="origin/dev"]');
    await page.locator('#branchTree [data-name="origin/dev"] .bf-star.on').waitFor();
    assert.deepEqual((await tree()).slice(-4), ['Remote', 'origin/dev', '▾ origin', 'main']);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).favorites, ['refs/heads/master', 'refs/heads/dev', 'refs/remotes/origin/dev']);
    await page.screenshot({ path: path.join(OUT, 'branch-favorites-tree.png') });

    // A file that does not parse hides the stars, shows the error and is left alone.
    fs.writeFileSync(file, '{oops');
    await page.keyboard.press('Meta+r');
    await page.locator('#errorText', { hasText: 'gui-desktop.json is not valid JSON' }).waitFor();
    await page.click('#branchBtn');
    await page.locator('#branchList .bp-branch[data-name="dev"]').waitFor();
    assert.equal(await page.locator('.bf-star').count(), 0);
    assert.equal(fs.readFileSync(file, 'utf8'), '{oops');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});

test('without the feature the branch widget shows counts and no stars', async () => {
  const repo = cloneRepo();
  const srv = await startServer({ featuresDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gui-nofeatures-')) });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await openApp(page, repo, srv);
    await page.locator('#branchBtn', { hasText: '↙2' }).waitFor();
    assert.equal(await page.textContent('#branchBtn'), 'main ↙2 ↗1');
    await page.click('#branchBtn');
    await page.locator('#branchList .bp-branch[data-name="main"]').waitFor();
    assert.equal(await page.locator('.bf-star').count(), 0);
    assert.deepEqual(await page.locator('#branchTree > div').allTextContents(), ['All', 'Local', 'dev', '▸ feature', 'main', 'Remote', '▸ origin']);
  } finally {
    await browser.close();
    await srv.close();
  }
});
