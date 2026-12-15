import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, callOp, git } from '../../../test/helpers.ts';

const FEATURES = path.join(import.meta.dirname, 'fixtures');

// conflict.txt is unmerged (UU) without a merge in progress, so the commit op still runs; c.txt is modified.
function conflictedRepo() {
  return tempRepo(({ dir, git: g, write }) => {
    write('conflict.txt', 'base\n');
    write('c.txt', 'c\n');
    g('add', '.');
    g('commit', '-q', '-m', 'init');
    const blob = (text: string) => execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: dir, input: text, encoding: 'utf8' }).trim();
    const stages = [['0'.repeat(40), 0], [blob('base\n'), 1], [blob('ours\n'), 2], [blob('theirs\n'), 3]];
    const info = stages.map(([h, n]) => `${n ? '100644' : '0'} ${h}${n ? ` ${n}` : ''}\tconflict.txt\n`).join('');
    execFileSync('git', ['update-index', '--index-info'], { cwd: dir, input: info });
    write('conflict.txt', '<<<<<<< ours\nours\n=======\ntheirs\n>>>>>>> theirs\n');
    write('c.txt', 'changed\n');
  });
}

test('core hooks: Changes groups, message box, replace, openMenuById, services, settings, openRepo', async () => {
  const repo = conflictedRepo();
  assert.equal(git(repo, 'status', '--porcelain'), ' M c.txt\nUU conflict.txt\n');
  const other = tempRepo();
  const srv = await startServer({ featuresDir: FEATURES, stateDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gui-state-')) });
  await callOp('settingsSet', { key: 'alpha.other', value: other });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const file = (p: string) => `#changeTree .file[data-path="${p}"]`;
    const menuLabels = () => page.locator('.ctxmenu .mi > span:first-child').allTextContents();
    const gitMenu = async (label: string) => { await page.click('#gitMenuBtn'); await page.locator('.ctxmenu .mi', { hasText: label }).click(); };
    await page.locator(file('c.txt')).waitFor();

    // A service provided twice fails the second feature's install, naming both.
    assert.match((await page.textContent('#errorText'))!, /Feature beta failed to load: service alpha.greet provided twice: alpha and beta/);
    await page.click('#errorClose');

    // The feature group comes first, without checkboxes; the core group keeps the rest.
    assert.deepEqual((await page.locator('#changeTree .group').allTextContents()).map((t) => t.trim()), ['Merge Conflicts 1 file', 'Changes 1 file']);
    assert.equal(await page.locator('#changeTree .group[data-group="conflicts"] input').count(), 0);
    assert.equal(await page.locator(`${file('conflict.txt')} input`).count(), 0);
    await page.click(file('conflict.txt'), { button: 'right' });
    assert.ok((await menuLabels()).includes('Group conflicts'));
    await page.keyboard.press('Escape');
    await page.click(file('c.txt'), { button: 'right' });
    assert.ok((await menuLabels()).includes('Group changes'));
    await page.keyboard.press('Escape');
    // Its diff shows (status U, a conflict) without hunk checkboxes, so it cannot be included.
    await page.click(file('conflict.txt'));
    await page.locator('#diffBody tr.hunk').first().waitFor();
    assert.equal(await page.locator('#diffBody tr.hunk input').count(), 0);

    // Message toolbar (the second add with the same id replaced the first), setMessage, getMessage and the 'message' key scope.
    assert.equal(await page.locator('.message-actions button').count(), 1);
    await page.click('.message-actions button[title="Commit Message History"]');
    assert.equal(await page.inputValue('#message'), 'fixup! Add login');
    assert.equal(await page.$eval('#message', (m: HTMLTextAreaElement) => m.selectionStart), 'fixup! Add login'.length);
    await page.focus('#message');
    await page.keyboard.press('Alt+Meta+ArrowDown');
    assert.equal(await page.inputValue('#message'), 'fixup! Add login!');

    // Commit sends only the checkable file.
    await page.keyboard.press('Meta+Enter');
    await page.locator('#logTable tr:first-child td.subject', { hasText: 'fixup! Add login!' }).waitFor();
    assert.equal(git(repo, 'show', '--name-only', '--format=', 'HEAD'), 'c.txt\n');

    // 'replace' swapped the core log item.
    await page.click('#logTable tr:first-child td.subject', { button: 'right' });
    const commitMenu = await menuLabels();
    assert.ok(commitMenu.includes('Reword Here…') && !commitMenu.includes('Edit Commit Message…'));
    await page.keyboard.press('Escape');

    // openMenuById opens a core menu with contributions and the caller's ctx.
    await gitMenu('Open Browser Menu');
    assert.deepEqual(await menuLabels(), ['Show Diff', 'Annotate']);
    await page.locator('.ctxmenu .mi', { hasText: 'Annotate' }).click();
    assert.equal(await page.textContent('.hook-annotate'), 'abc x.txt true');

    // use() finds a provided service or undefined; settings round-trip through the server.
    await gitMenu('Use Services');
    assert.equal(await page.textContent('.hook-services'), 'hello undefined {"mode":"unified"}');

    // openRepo navigates this window to another repo.
    await gitMenu('Open Other Repo');
    await page.waitForURL((u) => u.searchParams.get('repo') === other);
    await page.locator('#repoName', { hasText: path.basename(other) }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
