import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { drop, reword, squash } from '../ui/presets.ts';
import type { Initial, Plan } from '../../rebase-engine/ui/plan.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

// main: c1..c4, commit i writes f<i>. c[i] is the hash of ci.
function linear() {
  const repo = tempRepo(({ git: g, write }) => {
    for (let i = 1; i <= 4; i++) { write(`f${i}`, `${i}\n`); g('add', '.'); g('commit', '-q', '-m', `c${i}`); }
  });
  return { repo, c: [, ...git(repo, 'rev-list', '--reverse', 'main').trim().split('\n')] as string[] }; // the hole at 0 is never read
}
const subjects = (repo: string) => git(repo, 'log', '--format=%s').trim().split('\n');
const tree = (repo: string) => git(repo, 'rev-parse', 'HEAD^{tree}').trim();
async function apply(repo: string, oldest: string, preset: (plan: Initial) => Plan) {
  const plan = (await callOp<Initial>('rebasePlan', { repo, hash: oldest })).body;
  const { base, rows } = preset(plan);
  return callOp('rebaseRun', { repo, base, rows });
}

test('drop two commits removes them and their files', async () => {
  const { repo, c } = linear();
  assert.deepEqual(await apply(repo, c[2], (p) => drop(p, [c[3], c[2]])), { status: 200, body: { stopped: false } });
  assert.deepEqual(subjects(repo), ['c4', 'c1']);
  assert.ok(!fs.existsSync(path.join(repo, 'f2')) && !fs.existsSync(path.join(repo, 'f3')));
});

test('squash adjacent commits keeps the tree', async () => {
  const { repo, c } = linear();
  const before = tree(repo);
  assert.equal((await apply(repo, c[3], (p) => squash(p, [c[4], c[3]], 'three+four'))).status, 200);
  assert.deepEqual(subjects(repo), ['three+four', 'c2', 'c1']);
  assert.equal(git(repo, 'rev-parse', 'HEAD~1').trim(), c[2]);
  assert.equal(tree(repo), before);
});

test('squash non-adjacent commits moves the newer one down', async () => {
  const { repo, c } = linear();
  const before = tree(repo);
  assert.equal((await apply(repo, c[2], (p) => squash(p, [c[4], c[2]], 'two+four'))).status, 200);
  assert.deepEqual(subjects(repo), ['c3', 'two+four', 'c1']);
  assert.equal(tree(repo), before);
});

test('reword below HEAD changes only that message', async () => {
  const { repo, c } = linear();
  const before = tree(repo);
  assert.equal((await apply(repo, c[2], (p) => reword(p, c[2], 'two, better'))).status, 200);
  assert.deepEqual(subjects(repo), ['c4', 'c3', 'two, better', 'c1']);
  assert.equal(tree(repo), before);
});

test('empty message is refused and HEAD stays', async () => {
  const { repo, c } = linear();
  const r = await apply(repo, c[2], (p) => reword(p, c[2], ' '));
  assert.deepEqual(r, { status: 400, body: { error: `commit message is empty: ${c[2].slice(0, 8)}` } });
  assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), c[4]);
});

test('Cannot rebase during merge', async () => {
  const { repo, c } = linear();
  git(repo, 'switch', '-q', '-c', 'x', c[3]);
  fs.writeFileSync(path.join(repo, 'f4'), 'x\n'); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'x');
  git(repo, 'switch', '-q', 'main');
  assert.throws(() => execFileSync('git', ['merge', 'x'], { cwd: repo, stdio: 'ignore' }));
  assert.deepEqual(await callOp('rebasePlan', { repo, hash: c[3] }), { status: 400, body: { error: 'Cannot rebase during merge' } });
  assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), c[4]);
});
