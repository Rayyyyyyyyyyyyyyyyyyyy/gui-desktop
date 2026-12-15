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

// main: c1..c4 (c<i> writes f<i>); other: one commit off c1.
const repoWith = () => tempRepo(({ git: g, write }) => {
  for (let i = 1; i <= 4; i++) { write(`f${i}`, `${i}\n`); g('add', '.'); g('commit', '-q', '-m', i === 2 ? 'two' : `c${i}`); }
  g('switch', '-q', '-c', 'other', 'HEAD~3'); write('o', 'o\n'); g('add', '.'); g('commit', '-q', '-m', 'o'); g('switch', '-q', 'main');
});
const hashOf = (repo: string, rev: string) => git(repo, 'rev-parse', rev).trim();
const ITEMS = ['Edit Commit Message…', 'Fixup…', 'Squash Into…', 'Drop Commit', 'Drop Commits', 'Squash Commits…'];

async function page(repo: string) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openApp(p, repo);
  await p.locator('#logTable tr').first().waitFor();
  return p;
}
const row = (p: Page, hash: string) => p.locator(`#logTable tr[data-hash="${hash}"] td.subject`);
// Right-clicks a row; returns our items in menu order as [label, disabled].
async function menu(p: Page, hash: string) {
  await row(p, hash).click({ button: 'right' });
  await p.locator('.ctxmenu').waitFor();
  return (await p.locator('.ctxmenu .mi').evaluateAll((els) => els.map((e): [string, boolean] => [e.textContent!.trim(), e.getAttribute('aria-disabled') === 'true'])))
    .filter(([l]) => ITEMS.includes(l));
}
const click = (p: Page, label: string) => p.locator('.ctxmenu .mi', { hasText: label }).click();
const submit = async (p: Page, title: string, text?: string) => {
  const d = p.locator(`.dialog[aria-label="${title}"]`);
  await d.waitFor();
  if (text !== undefined) await d.locator('textarea').fill(text);
  await d.locator('textarea').press('Meta+Enter');
  await d.waitFor({ state: 'detached' });
};
const logSubjects = (p: Page, n: number) => p.locator('#logTable tr td.subject').evaluateAll((tds: HTMLElement[], n) => tds.slice(0, n).map((td) => td.title), n);

test('Squash Commits… on c3+c4, then Fixup… on c2', async () => {
  const repo = repoWith();
  const p = await page(repo);
  const [c3, c4] = [hashOf(repo, 'HEAD~1'), hashOf(repo, 'HEAD')];
  await row(p, c3).click();
  assert.deepEqual(await menu(p, c3), [['Edit Commit Message…', false], ['Fixup…', false], ['Squash Into…', false], ['Drop Commit', false], ['Squash Commits…', true]]);
  await p.keyboard.press('Escape');
  await row(p, c4).click({ modifiers: ['Meta'] });
  assert.deepEqual(await menu(p, c4), [['Edit Commit Message…', true], ['Fixup…', true], ['Squash Into…', true], ['Drop Commits', false], ['Squash Commits…', false]]);
  fs.mkdirSync('test-results', { recursive: true });
  await p.screenshot({ path: 'test-results/rebase-log-actions-menu.png' });
  await click(p, 'Squash Commits…');
  const d = p.locator('.dialog[aria-label="Squashed Commit Message"]');
  await d.waitFor();
  assert.match((await d.textContent())!, /Edit message for squashed commit/);
  assert.equal(await d.locator('textarea').inputValue(), 'c3\n\nc4');
  await d.locator('textarea').fill('three+four');
  await p.screenshot({ path: 'test-results/rebase-log-actions-squash.png' });
  await submit(p, 'Squashed Commit Message');
  await p.locator('#logTable tr:first-child td.subject', { hasText: 'three+four' }).waitFor();
  assert.deepEqual(await logSubjects(p, 2), ['three+four', 'two']);

  const c2 = hashOf(repo, 'HEAD~1');
  await row(p, c2).click();
  await menu(p, c2);
  await click(p, 'Fixup…');
  assert.equal(await p.inputValue('#message'), 'fixup! two');
  assert.equal(await p.evaluate(() => document.activeElement!.id), 'message');
  assert.equal(hashOf(repo, 'HEAD~1'), c2);
  await p.close();
});

test('Edit Commit Message… below HEAD and on HEAD; other-branch commits are disabled', async () => {
  const repo = repoWith();
  const p = await page(repo);
  const other = hashOf(repo, 'other');
  assert.deepEqual((await menu(p, other)).map(([, d]) => d), [true, true, true, true, true]);
  await p.keyboard.press('Escape');

  const c2 = hashOf(repo, 'HEAD~2');
  await row(p, c2).click();
  await menu(p, c2);
  await click(p, 'Edit Commit Message…');
  assert.match((await p.locator('.dialog[aria-label="Edit Commit Message"]').textContent())!, new RegExp(`Edit message for commit ${c2.slice(0, 8)} by `));
  await submit(p, 'Edit Commit Message', 'two, better');
  await p.locator('#logTable tr td.subject', { hasText: 'two, better' }).waitFor();
  assert.deepEqual(git(repo, 'log', '--format=%s', 'main').trim().split('\n'), ['c4', 'c3', 'two, better', 'c1']);

  const head = hashOf(repo, 'HEAD');
  await row(p, head).click();
  assert.equal((await menu(p, head)).filter(([l]) => l === 'Edit Commit Message…').length, 1);
  await click(p, 'Edit Commit Message…');
  await submit(p, 'Edit Commit Message', 'four, better');
  await p.locator('#logTable tr:first-child td.subject', { hasText: 'four, better' }).waitFor();
  assert.equal(git(repo, 'log', '-1', '--format=%s %P').trim(), `four, better ${hashOf(repo, 'HEAD~1')}`);
  await p.close();
});
