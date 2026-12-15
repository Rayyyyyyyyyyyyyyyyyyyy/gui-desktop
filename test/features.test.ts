import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { git, tempRepo, startServer } from './helpers.ts';
import type { RunningServer } from '../server.ts';

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
let srv: RunningServer;
before(async () => { srv = await startServer({ token: 'secret', featuresDir: path.join(FIXTURES, 'features') }); });
after(() => srv.close());

const post = (op: string, body: unknown, token = 'secret') => fetch(`${srv.url}/api/${op}`, { method: 'POST', headers: { 'x-token': token }, body: JSON.stringify(body) });

test('a feature op runs behind the token with ctx helpers and validators', async () => {
  const repo = tempRepo(({ write, git: g }) => { write('f.txt', 'x\n'); g('add', '.'); g('commit', '-q', '-m', 'init'); });
  const head = git(repo, 'rev-parse', 'HEAD').trim();
  const res = await post('demoPing', { repo, hash: head.slice(0, 8) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { cwd: repo, commit: head });
  assert.equal((await post('demoPing', { repo, hash: head }, 'nope')).status, 403);
  const bad = await post('demoPing', { repo, hash: '-x' });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'invalid hash: -x' });
});

test('serves the feature list and only client.ts, style.css and ui/**', async () => {
  const get = (p: string) => fetch(`${srv.url}${p}`);
  assert.deepEqual(await (await get('/features.json')).json(), [
    { name: 'broken', client: '/features/broken/client.ts', css: null },
    { name: 'demo', client: '/features/demo/client.ts', css: '/features/demo/style.css' },
  ]);
  const client = await get('/features/demo/client.ts');
  assert.equal(client.status, 200);
  assert.equal(client.headers.get('content-type'), 'text/javascript');
  assert.equal((await get('/features/demo/style.css')).status, 200);
  assert.equal(await (await get('/features/demo/ui/hello.txt')).text(), 'hello\n');
  for (const p of ['/features/demo/server.ts', '/features/demo/ui%2f..%2fserver.ts', '/features/nope/client.ts', '/features/demo/ui/%2e%2e%2f..%2f..%2fserver.ts']) {
    assert.equal((await get(p)).status, 404, p);
  }
  assert.equal((await get('/app.ts')).status, 200);
});

test('a duplicate op name aborts startup and names both features', async () => {
  await assert.rejects(startServer({ featuresDir: path.join(FIXTURES, 'dup-features') }), { message: 'duplicate op samePing: one and two' });
});
