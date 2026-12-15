import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RunningServer } from '../../../server.ts';

// test/helpers.ts pins GIT_AUTHOR_EMAIL before server.ts snapshots the env, which would hide the no-identity case.
// So this file sets up its own env without it and gives each repo its identity through config.
Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com' });
delete process.env.GIT_AUTHOR_EMAIL;
const { start } = await import('../../../server.ts');

function repo(config: Record<string, string>, commits: string[][]) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gui-test-')));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  for (const [k, v] of Object.entries(config)) git('config', k, v);
  for (const [email, message] of commits) git('commit', '-q', '--allow-empty', `--author=X <${email}>`, '-m', message);
  return dir;
}

let srv: RunningServer;
before(async () => { srv = await start(); });
after(() => srv.close());
const history = async (dir: string): Promise<string[]> => {
  const res = await fetch(`${srv.url}/api/commitMessageHistory`, { method: 'POST', headers: { 'x-token': srv.token }, body: JSON.stringify({ repo: dir }) });
  assert.equal(res.status, 200);
  return (await res.json()).messages;
};

test('lists the author\'s messages newest first, once each, with full bodies', async () => {
  const dir = repo({ 'user.email': 'Me@X' }, [
    ['me@x', 'fix typo'], ['you@x', 'yours'], ['me@x', 'feat: b\n\nbody line'], ['ME@x', 'fix typo'], ['me@x', 'fix: a'],
  ]);
  assert.deepEqual(await history(dir), ['fix: a', 'fix typo', 'feat: b\n\nbody line']);
});

test('keeps at most 25 messages', async () => {
  const dir = repo({ 'user.email': 'me@x' }, Array.from({ length: 30 }, (_, i) => ['me@x', `m${i}`]));
  const messages = await history(dir);
  assert.equal(messages.length, 25);
  assert.equal(messages[0], 'm29');
});

test('unborn repo lists nothing', async () => {
  assert.deepEqual(await history(repo({ 'user.email': 'me@x' }, [])), []);
});

test('no identity lists nothing', async () => {
  assert.deepEqual(await history(repo({ 'user.useConfigOnly': 'true' }, [['me@x', 'mine']])), []);
});
