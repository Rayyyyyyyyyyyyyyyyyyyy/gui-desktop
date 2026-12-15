import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';
import type { Browser, Page } from 'playwright';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer, browser: Browser;
before(async () => { srv = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser.close(); await srv.close(); });

async function page(repo: string) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openApp(p, repo);
  await p.locator('#logTable tr').first().waitFor();
  return p;
}
async function gitMenu(p: Page, label: string) {
  await p.click('#gitMenuBtn');
  await p.locator('.ctxmenu .mi', { hasText: label }).click();
}
// The subject cell starts with the row's ref labels.
const topSubject = (p: Page) => p.textContent('#logTable tr td.subject');

// main: base, then side: side work (1 commit ahead).
const sided = () => tempRepo(({ git: g, write }) => {
  write('a.txt', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'base');
  g('switch', '-q', '-c', 'side'); write('s.txt', 's\n'); g('add', '.'); g('commit', '-q', '-m', 'side work');
  g('switch', '-q', 'main');
});

test('Git menu order, Merge… --no-ff with a message, then Reset HEAD… Hard to HEAD~1 after a confirm', async () => {
  const repo = sided();
  const p = await page(repo);
  await p.click('#gitMenuBtn');
  const rows = await p.locator('.ctxmenu').last().evaluate((m) => [...m.children].map((r) => (r.classList.contains('sep') ? '-' : r.firstChild!.textContent)));
  const after = (label: string) => rows[rows.indexOf(label) + 1];
  assert.equal(after('Update Project'), 'Pull…');
  assert.deepEqual(rows.slice(rows.indexOf('Fetch') + 1, rows.indexOf('Fetch') + 4), ['-', 'Merge…', 'Rebase…']);
  // stash installs later and also anchors after New Tag…, so its group lands between.
  assert.deepEqual(rows.slice(rows.indexOf('New Tag…') + 1, rows.indexOf('Reset HEAD…')).filter((r) => r !== '-' && r !== 'Uncommitted Changes'), []);
  assert.ok(rows.indexOf('Reset HEAD…') > rows.indexOf('New Tag…'));
  await p.keyboard.press('Escape');

  await gitMenu(p, 'Merge…');
  const merge = p.locator('.dialog[aria-label="Merge into main"]');
  await merge.locator('input[name=name]').fill('side');
  await merge.locator('input[name=mode][value=no-ff]').check();
  await merge.locator('textarea[name=message]').fill('Merge side');
  fs.mkdirSync('test-results', { recursive: true });
  await p.screenshot({ path: 'test-results/merge-dialog.png' });
  await merge.locator('button.primary').click();
  await p.locator('#logTable tr td.subject', { hasText: 'Merge side' }).first().waitFor();
  assert.match((await topSubject(p))!, /Merge side$/);
  assert.equal(git(repo, 'log', '-1', '--format=%P').trim().split(' ').length, 2);

  // The log shows every branch; without `side` the pre-merge commit is the newest one left after the reset.
  git(repo, 'branch', '-D', 'side');
  fs.writeFileSync(`${repo}/a.txt`, 'local\n');
  await gitMenu(p, 'Reset HEAD…');
  const reset = p.locator('.dialog[aria-label="Reset Head"]');
  assert.equal(await reset.locator('input[name=ref]').inputValue(), 'HEAD');
  assert.ok(await reset.locator('input[name=mode][value=mixed]').isChecked());
  await reset.locator('input[name=ref]').fill('HEAD~1');
  await reset.locator('input[name=mode][value=hard]').check();
  await p.screenshot({ path: 'test-results/reset-head-dialog.png' });
  await reset.locator('button.primary').click();
  const confirm = p.locator(`.dialog[aria-label="Reset to 'HEAD~1'?"]`);
  assert.equal(await confirm.locator('.msg').textContent(), 'Local changes will be lost.');
  await confirm.locator('button.primary', { hasText: 'Reset' }).click();
  await p.locator('#logTable tr td.subject', { hasText: 'Merge side' }).waitFor({ state: 'detached' });
  assert.match((await topSubject(p))!, /base$/);
  assert.equal(fs.readFileSync(`${repo}/a.txt`, 'utf8'), 'a\n');
  await p.close();
});

test('Reset HEAD… Hard cancelled keeps the local change; unknown commit shows the validation error', async () => {
  const repo = sided();
  fs.writeFileSync(`${repo}/a.txt`, 'local\n');
  const p = await page(repo);
  await gitMenu(p, 'Reset HEAD…');
  await p.locator('.dialog[aria-label="Reset Head"] input[name=mode][value=hard]').check();
  await p.locator('.dialog[aria-label="Reset Head"] button.primary').click();
  await p.locator(`.dialog[aria-label="Reset to 'HEAD'?"] [data-cancel]`).click();
  assert.equal(fs.readFileSync(`${repo}/a.txt`, 'utf8'), 'local\n');

  const head = git(repo, 'rev-parse', 'HEAD');
  await gitMenu(p, 'Reset HEAD…');
  await p.locator('.dialog[aria-label="Reset Head"] input[name=ref]').fill('nope');
  await p.locator('.dialog[aria-label="Reset Head"] button.primary').click();
  await p.locator('#errorText', { hasText: 'The specified commit expression did not pass validation.' }).waitFor();
  assert.equal(git(repo, 'rev-parse', 'HEAD'), head);
  await p.close();
});

test('Rebase… --interactive checks out the source branch and opens the rebase engine', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'a\n'); g('add', '.'); g('commit', '-q', '-m', 'c1');
    g('switch', '-q', '-c', 'feat'); write('f.txt', 'f\n'); g('add', '.'); g('commit', '-q', '-m', 'f1');
    g('switch', '-q', 'main'); write('b.txt', 'b\n'); g('add', '.'); g('commit', '-q', '-m', 'c2');
  });
  const p = await page(repo);
  await gitMenu(p, 'Rebase…');
  const dialog = p.locator('.dialog[aria-label="Rebase"]');
  await dialog.locator('input[name=onto]').fill('main');
  await dialog.locator('input[name=branch]').fill('feat');
  await dialog.locator('input[name=interactive]').check();
  await dialog.locator('button.primary', { hasText: 'Rebase' }).click();
  await p.locator('.rebase-dialog .title', { hasText: 'Rebasing Commits' }).waitFor();
  assert.match((await p.textContent('.rebase-dialog'))!, /f1/);
  assert.equal(git(repo, 'branch', '--show-current').trim(), 'feat');
  await p.close();
});
