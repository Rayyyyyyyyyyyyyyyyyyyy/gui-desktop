// Shared test helpers for core and feature tests: hermetic git, temp repos, the server and the page.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import type { RunningServer } from '../server.ts';

// No user config, fixed identity. Set before server.ts captures process.env.
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com',
});
const { start } = await import('../server.ts');

export const git = (repo: string, ...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

// A new repo on branch main in a temp dir. setup({ dir, git, write }) runs inside it.
/** What tempRepo's setup receives. */
export interface RepoSetup { dir: string; git(...args: string[]): string; write(file: string, text: string | Buffer): void }

export function tempRepo(setup?: (repo: RepoSetup) => unknown) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-test-')));
  git(dir, 'init', '-q', '-b', 'main');
  setup?.({
    dir,
    git: (...args) => git(dir, ...args),
    write: (file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); },
  });
  return dir;
}

let last: RunningServer | undefined;
// Same options as start(): { token, featuresDir }. openApp uses the server started last.
export async function startServer(opts?: Parameters<typeof start>[0]) {
  last = await start(opts);
  return last;
}

// A test starts a server before it opens the app or calls an op.
export async function openApp(page: Page, repo: string, srv: RunningServer = last!) {
  await page.goto(`${srv.url}/?repo=${encodeURIComponent(repo)}&token=${srv.token}`);
  // load can fire before app.ts's top-level await has installed features and refreshed.
  await page.waitForSelector('html[data-ready]', { state: 'attached' });
  return page;
}

// POSTs an op the way the page does. Resolves to { status, body }.
export async function callOp<T = unknown>(op: string, body: Record<string, unknown>, srv: RunningServer = last!): Promise<{ status: number; body: T }> {
  const res = await fetch(`${srv.url}/api/${op}`, { method: 'POST', headers: { 'x-token': srv.token }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
