import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp, git } from '../../../test/helpers.ts';

const SHOTS = path.join(import.meta.dirname, '../../../test-results');

test('annotate: Changes ▸ Annotate, gutters and ages, hover, click to log, revision tab, refresh, errors', async () => {
  const repo = tempRepo(({ git: g, write }) => {
    write('a.txt', 'one\ntwo\n'); write('b.txt', '<b>x</b>\n'); write('c.txt', 'c\n'); g('add', '.');
    g('commit', '-q', '--author=Alice <a@example.com>', '--date=2024-01-01T12:00:00', '-m', 'add a');
    write('a.txt', 'one\nTWO\n'); g('commit', '-q', '--author=Bob <b@example.com>', '--date=2024-02-01T12:00:00', '-am', 'Fix two\n\nLonger reason');
    g('switch', '-q', '--orphan', 'other'); g('commit', '-q', '--allow-empty', '-m', 'unrelated'); g('switch', '-q', 'main');
    write('a.txt', 'one\nTWO\nthree\n'); write('c.txt', 'C\n'); write('new.txt', 'n\n');
  });
  const [c2, c1] = git(repo, 'log', '--format=%H', 'main').trim().split('\n');
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page, repo);
    const item = (label: string) => page.locator('.ctxmenu .mi', { has: page.locator('span:first-child', { hasText: new RegExp(`^${label}$`) }) });
    const tab = (id: string) => page.locator(`[data-window="git"] .tab[data-tab="${id}"]`);
    const panel = page.locator('.tabpanel[data-tab="annotate:a.txt"]');
    const line = (n: number) => panel.locator('.annotate-line').nth(n);
    const annotateChange = async (file: string) => {
      await page.click(`#changeTree .file[data-path="${file}"]`, { button: 'right' });
      await item('Annotate').click();
    };

    // Unversioned file: Annotate is disabled.
    await page.click('#changeTree .file[data-path="new.txt"]', { button: 'right' });
    assert.ok(await item('Annotate').evaluate((el) => el.classList.contains('disabled')));
    await page.keyboard.press('Escape');

    // Changes ▸ Annotate: one gutter per line, newest tinted strongest, the local line Not Committed Yet.
    await annotateChange('a.txt');
    await line(2).waitFor();
    assert.ok((await tab('annotate:a.txt').textContent())!.startsWith('Annotate: a.txt'));
    assert.equal(await tab('annotate:a.txt').locator('[role="tab"]').getAttribute('aria-selected'), 'true');
    const gutters = await panel.locator('.annotate-gutter').allTextContents();
    assert.match(gutters[0], new RegExp(`^${c1.slice(0, 8)} Alice 2024-01-01$`));
    assert.match(gutters[1], new RegExp(`^${c2.slice(0, 8)} Bob 2024-02-01$`));
    assert.equal(gutters[2], 'Not Committed Yet');
    assert.deepEqual(await panel.locator('.annotate-text').allTextContents(), ['one', 'TWO', 'three']);
    assert.deepEqual(await panel.locator('.annotate-num').allTextContents(), ['1', '2', '3']);
    const ages = await panel.locator('.annotate-line').evaluateAll((rows) => rows.map((r) => Number(r.dataset.age)));
    assert.ok(ages[2] === 0 && ages[1] > ages[2] && ages[0] > ages[1], `ages ${ages}`);
    assert.equal(await line(2).locator('.annotate-gutter[data-hash]').count(), 0);
    await page.screenshot({ path: path.join(SHOTS, 'annotate-tab.png') });

    // Reopen activates the one existing tab.
    await annotateChange('a.txt');
    assert.equal(await tab('annotate:a.txt').count(), 1);
    assert.equal(await tab('annotate:a.txt').locator('[role="tab"]').getAttribute('aria-selected'), 'true');

    // Hover C2's gutter: the tooltip has the full hash, author and body.
    await line(1).locator('.annotate-gutter').hover();
    await page.waitForFunction((h) => document.querySelector<HTMLElement>(`.annotate-gutter[data-hash="${h}"]`)?.title.includes('Longer reason'), c2);
    const title = (await line(1).locator('.annotate-gutter').getAttribute('title'))!;
    assert.ok(title.includes(c2) && title.includes('Bob'), title);

    // Click C1's hash: Log is active, C1 alone is selected and shown.
    await line(0).locator('.annotate-hash').click();
    await page.locator('#details .meta', { hasText: c1 }).waitFor();
    assert.equal(await tab('log').locator('[role="tab"]').getAttribute('aria-selected'), 'true');
    assert.deepEqual(await page.locator('#logTable tr.selected').evaluateAll((rows) => rows.map((r) => r.dataset.hash)), [c1]);

    // From C1's file list: a revision tab with C1's text; HTML in a line stays text.
    await page.locator('#details .file[data-path="a.txt"]').click({ button: 'right' });
    await item('Annotate').click();
    const rev = page.locator(`.tabpanel[data-tab="annotate:a.txt@${c1}"]`);
    await rev.locator('.annotate-line').nth(1).waitFor();
    assert.ok((await tab(`annotate:a.txt@${c1}`).textContent())!.startsWith(`Annotate: a.txt (${c1.slice(0, 8)})`));
    assert.deepEqual(await rev.locator('.annotate-text').allTextContents(), ['one', 'two']);
    assert.deepEqual(await rev.locator('.annotate-gutter').evaluateAll((g) => g.map((el) => el.dataset.hash)), [c1, c1]);
    await page.locator('[data-window="git"] .tab[data-tab="log"] [role="tab"]').click();
    await page.locator('#details .file[data-path="b.txt"]').click({ button: 'right' });
    await item('Annotate').click();
    const html = page.locator(`.tabpanel[data-tab="annotate:b.txt@${c1}"] .annotate-text`);
    await html.waitFor();
    assert.equal(await html.textContent(), '<b>x</b>');
    assert.equal(await html.locator('b').count(), 0);

    // Edit line 1 on disk, then ⌘R: the working-tree tab reloads, the revision tab does not.
    fs.writeFileSync(path.join(repo, 'a.txt'), 'ONE\nTWO\nthree\n');
    await tab('annotate:a.txt').locator('[role="tab"]').click();
    await page.keyboard.press('Meta+KeyR');
    await line(0).locator('.annotate-gutter', { hasText: 'Not Committed Yet' }).waitFor();
    assert.deepEqual(await rev.locator('.annotate-text').allTextContents(), ['one', 'two']);

    // C1 is outside a log filtered to the unrelated branch.
    await page.locator('[data-window="git"] .tab[data-tab="log"] [role="tab"]').click();
    await page.click('#branchTree [data-name="other"]');
    // The unfiltered log already lists 'unrelated' (all branches): wait for the filter to drop C2 instead.
    await page.locator(`#logTable tr[data-hash="${c2}"]`).waitFor({ state: 'detached' });
    await tab('annotate:a.txt').locator('[role="tab"]').click();
    await line(1).locator('.annotate-hash').click();
    await page.locator('#errorText', { hasText: `commit ${c2.slice(0, 8)} is not in the log` }).waitFor();

    // A file deleted on disk since the last refresh: git's error, no tab.
    fs.rmSync(path.join(repo, 'c.txt'));
    await annotateChange('c.txt');
    await page.locator('#errorText', { hasText: "Cannot lstat 'c.txt'" }).waitFor();
    assert.equal(await tab('annotate:c.txt').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.close();
  }
});
