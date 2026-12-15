import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';
import type { Browser, Page } from 'playwright';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer, browser: Browser;
before(async () => { srv = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser.close(); await srv.close(); });

const commits = (...specs: [string, string, string][]) => tempRepo(({ git: g, write }) => {
  for (const [msg, file, text] of specs) { write(file, text); g('add', '.'); g('commit', '-q', '-m', msg); }
});
const linear = () => commits(['c1', 'f1', '1\n'], ['c2', 'f2', '2\n'], ['c3', 'f3', '3\n']);
const hashOf = (repo: string, rev: string) => git(repo, 'rev-parse', rev).trim();

async function page(repo: string) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openApp(p, repo);
  await p.locator('#logTable tr').first().waitFor();
  return p;
}
const ITEM = 'Interactively Rebase from Here…';
async function rightClick(p: Page, hash: string) {
  await p.click(`#logTable tr[data-hash="${hash}"] td.subject`, { button: 'right' });
  return p.locator('.ctxmenu .mi', { hasText: ITEM });
}
async function openDialog(p: Page, hash: string) {
  await (await rightClick(p, hash)).click();
  await p.locator('.rebase-dialog').waitFor();
}
const rows = (p: Page) => p.locator('.rebase-row').evaluateAll((els) => els.map((e) => [e.querySelector('.rebase-action')!.textContent, e.querySelector('.rebase-subject')!.textContent]));
const row = (p: Page, subject: string) => p.locator('.rebase-row').filter({ has: p.locator('.rebase-subject', { hasText: new RegExp(`^${subject}$`) }) });
async function act(p: Page, subject: string, action: string, message?: string) {
  await row(p, subject).click();
  await p.click(`.rebase-toolbar [data-action="${action}"]`);
  if (message === undefined) return;
  await p.fill('.rebase-editor textarea', message);
  await p.keyboard.press('Meta+Enter');
}
const logSubjects = (p: Page, n: number) => p.locator('#logTable tr td.subject').evaluateAll((tds: HTMLElement[], n) => tds.slice(0, n).map((td) => td.title), n);

test('reorder with ⌥↓, reword inline, Start Rebasing', async () => {
  const repo = linear();
  const p = await page(repo);
  await openDialog(p, hashOf(repo, 'HEAD~1'));
  assert.equal(await p.textContent('.rebase-dialog .title'), 'Rebasing Commits');
  assert.deepEqual(await rows(p), [['Pick', 'c3'], ['Pick', 'c2']]);
  await row(p, 'c3').click();
  await p.keyboard.press('Alt+ArrowDown');
  assert.deepEqual(await rows(p), [['Pick', 'c2'], ['Pick', 'c3']]);
  await row(p, 'c2').click();
  await p.click('.rebase-toolbar [data-action="reword"]');
  assert.equal(await p.inputValue('.rebase-editor textarea'), 'c2');
  await p.fill('.rebase-editor textarea', 'better');
  fs.mkdirSync('test-results', { recursive: true });
  await p.screenshot({ path: 'test-results/rebase-engine-dialog.png' });
  await p.keyboard.press('Meta+Enter');
  assert.deepEqual(await rows(p), [['Reword', 'better'], ['Pick', 'c3']]);
  await p.click('[data-start]');
  await p.locator('.rebase-dialog').waitFor({ state: 'detached' });
  await p.locator('#logTable tr:first-child td.subject', { hasText: 'better' }).waitFor();
  assert.deepEqual(await logSubjects(p, 2), ['better', 'c3']);
  await p.screenshot({ path: 'test-results/rebase-engine-log.png' });
});

test('Reset, Squash on the oldest row, drop and published confirms, disabled across a merge', async () => {
  const repo = linear();
  const [c2, c3] = [hashOf(repo, 'HEAD~1'), hashOf(repo, 'HEAD')];
  git(repo, 'update-ref', 'refs/remotes/origin/main', c2);
  const p = await page(repo);
  await openDialog(p, c2);
  await act(p, 'c3', 'drop');
  await act(p, 'c2', 'reword', 'x');
  await p.click('[data-reset]');
  assert.deepEqual(await rows(p), [['Pick', 'c3'], ['Pick', 'c2']]);
  await row(p, 'c2').click();
  assert.equal(await p.isDisabled('[data-action="squash"]'), true);
  assert.equal(await p.isDisabled('[data-action="fixup"]'), true);

  const confirm = async (title: string) => {
    const d = p.locator(`.dialog[aria-label="${title}"]`);
    await d.waitFor();
    const msg = await d.locator('.msg').textContent();
    await d.locator('[data-cancel]').click();
    return msg!; // the confirm dialog has a message
  };
  await act(p, 'c2', 'reword', 'better');
  await p.click('[data-start]');
  const published = await confirm('Rebasing Published Commit');
  assert.match(published, new RegExp(`${c2.slice(0, 8)} c2\n\nRebasing them would duplicate commits, which is not recommended and most likely unwanted.`));
  assert.equal(hashOf(repo, 'HEAD'), c3);
  await p.click('[data-reset]');
  await act(p, 'c3', 'drop');
  await p.click('[data-start]');
  assert.match(await confirm('Drop Commits'), new RegExp(`${c3.slice(0, 8)} c3`));
  assert.equal(await p.locator('.rebase-dialog').count(), 1);

  await p.click('[data-reset]');
  await act(p, 'c3', 'reword', 'c3b'); // c2 is pushed but untouched: no confirm
  await p.click('[data-start]');
  await p.locator('.rebase-dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await logSubjects(p, 2), ['c3b', 'c2']);

  git(repo, 'switch', '-q', '-c', 'side', 'HEAD~2');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'side');
  git(repo, 'switch', '-q', 'main');
  git(repo, 'merge', '-q', '--no-ff', '--no-edit', 'side');
  await p.reload();
  await p.locator('#logTable tr td.subject', { hasText: 'Merge' }).first().waitFor();
  assert.equal(await (await rightClick(p, c2)).getAttribute('aria-disabled'), 'true');
  await p.close();
});

test('rebase.interactive service, and a conflict leaves the rebase to the banner', async () => {
  const repo = commits(['c1', 'a', '1\n'], ['c2', 'b', '2\n']);
  git(repo, 'switch', '-q', '-c', 'feat', 'HEAD~1');
  for (const f of ['f1', 'f2']) { fs.writeFileSync(path.join(repo, f), f); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', f); }
  let p = await page(repo);
  // public/ is served at the page root, which TypeScript cannot resolve; the annotation names the module. rebase-engine provides the service.
  await p.evaluate(async () => { const { app }: typeof import('../../../public/core.ts') = await import('/core.ts' as string); return app.use<(onto: string) => unknown>('rebase.interactive')!('main'); });
  assert.deepEqual(await rows(p), [['Pick', 'f2'], ['Pick', 'f1']]);
  await p.click('[data-start]');
  await p.locator('.rebase-dialog').waitFor({ state: 'detached' });
  git(repo, 'merge-base', '--is-ancestor', 'main', 'feat');
  await p.close();

  const lines = (first: string, last: string) => `${first}\nm1\nm2\nm3\n${last}\n`;
  const conflicting = commits(['c1', 'x', lines('a', 'z')], ['c2', 'x', lines('b', 'z')], ['c3', 'x', lines('c', 'y')]);
  p = await page(conflicting);
  await openDialog(p, hashOf(conflicting, 'HEAD~1'));
  await row(p, 'c3').click();
  await p.keyboard.press('Alt+ArrowDown');
  await p.click('[data-start]');
  await p.locator('.rebase-dialog').waitFor({ state: 'detached' });
  await p.locator('#errorText', { hasText: 'could not apply' }).waitFor();
  assert.ok(fs.existsSync(path.join(conflicting, '.git/rebase-merge')));
  await p.close();
});
