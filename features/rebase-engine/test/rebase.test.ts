import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { EDITOR } from '../server.ts';
import type { Initial } from '../ui/plan.ts';
import type { RepoSetup } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

// main: c1..cn, commit i writes f<i>. Returns { repo, c: [, c1, c2, ...] } (1-based hashes).
function linear(n: number, extra?: (g: RepoSetup['git'], write: RepoSetup['write']) => unknown) {
  const repo = tempRepo(({ git: g, write }) => {
    for (let i = 1; i <= n; i++) { write(`f${i}`, `${i}\n`); g('add', '.'); g('commit', '-q', '-m', `c${i}`); }
    extra?.(g, write);
  });
  const c = [, ...git(repo, 'rev-list', '--reverse', 'main').trim().split('\n')] as string[]; // the hole at 0 is never read
  return { repo, c };
}
const subjects = (repo: string, n: number) => git(repo, 'log', `-${n}`, '--format=%s').trim().split('\n');
const ok = async <T>(op: string, body: Record<string, unknown>) => { const r = await callOp<T>(op, body); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const err = async (op: string, body: Record<string, unknown>) => { const r = await callOp<{ error: string }>(op, body); assert.equal(r.status, 400); return r.body.error; };
// A 200 answers { stopped }, a 400 { error }.
const run = (repo: string, base: string, ...rows: [string, string, string?][]) => callOp<{ stopped: boolean; error: string }>('rebaseRun', { repo, base, rows: rows.map(([action, hash, message = '']) => ({ action, hash, message })) });

test('rebasePlan: linear range with full messages, pushed and moved', async () => {
  const { repo, c } = linear(2, (g, write) => { write('f3', '3\n'); g('add', '.'); g('commit', '-q', '-m', 'c3', '-m', 'body'); });
  const h3 = git(repo, 'rev-parse', 'HEAD').trim();
  assert.deepEqual(await ok('rebasePlan', { repo, hash: c[2] }), {
    base: c[1], rows: [{ action: 'pick', hash: c[2], message: 'c2' }, { action: 'pick', hash: h3, message: 'c3\n\nbody' }], pushed: [], moved: false,
  });
  git(repo, 'update-ref', 'refs/remotes/origin/main', c[2]);
  assert.deepEqual((await ok<Initial>('rebasePlan', { repo, hash: c[2] })).pushed, [c[2]]);
});

test('rebasePlan onto another branch: base is its commit and moved is true', async () => {
  const { repo, c } = linear(2, (g, write) => {
    g('switch', '-q', '-c', 'feat', 'HEAD~1');
    for (const f of ['f1x', 'f2x']) { write(f, `${f}\n`); g('add', '.'); g('commit', '-q', '-m', f.slice(0, 2)); }
  });
  const plan = await ok<Initial>('rebasePlan', { repo, onto: 'main' });
  assert.equal(plan.base, c[2]);
  assert.deepEqual(plan.rows.map((r) => r.message), ['f1', 'f2']);
  assert.equal(plan.moved, true);
  assert.equal(await err('rebasePlan', { repo, onto: 'feat' }), 'Nothing to rebase onto feat');
  assert.equal(await err('rebasePlan', { repo, onto: '-x' }), 'invalid ref: -x');
});

test('rebasePlan refusals', async () => {
  const { repo, c } = linear(2, (g, write) => {
    g('switch', '-q', '-c', 'side');
    write('s', 's\n'); g('add', '.'); g('commit', '-q', '-m', 'side');
    g('switch', '-q', 'main');
    write('m', 'm\n'); g('add', '.'); g('commit', '-q', '-m', 'm');
  });
  const side = git(repo, 'rev-parse', 'side').trim();
  assert.equal(await err('rebasePlan', { repo, hash: side }), 'The commit is not in the current branch');
  assert.equal(await err('rebasePlan', { repo, hash: c[1] }), `Commit ${c[1].slice(0, 8)} has 0 parents`);
  git(repo, 'merge', '-q', '--no-edit', 'side');
  const merge = git(repo, 'rev-parse', 'HEAD').trim();
  assert.equal(await err('rebasePlan', { repo, hash: c[2] }), `Commit ${merge.slice(0, 8)} has 2 parents`);
  assert.equal(await err('rebasePlan', { repo, hash: 'zz' }), 'invalid hash: zz');

  const conflicted = tempRepo(({ git: g, write }) => {
    write('a', '0\n'); g('add', '.'); g('commit', '-q', '-m', 'c1');
    g('switch', '-q', '-c', 'x'); write('a', 'x\n'); g('commit', '-qam', 'x');
    g('switch', '-q', 'main'); write('a', 'y\n'); g('commit', '-qam', 'y');
  });
  assert.throws(() => execFileSync('git', ['merge', 'x'], { cwd: conflicted, stdio: 'ignore' }));
  assert.equal(await err('rebasePlan', { repo: conflicted, hash: git(conflicted, 'rev-parse', 'HEAD').trim() }), 'Cannot rebase during merge');
});

test('rebaseRun: reorder keeps the tree; unchanged plan keeps HEAD', async () => {
  const { repo, c } = linear(3);
  const tree = git(repo, 'rev-parse', 'HEAD^{tree}');
  assert.deepEqual(await ok('rebaseRun', { repo, base: c[1], rows: [{ action: 'pick', hash: c[2] }, { action: 'pick', hash: c[3] }] }), { stopped: false });
  assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), c[3]);
  await ok('rebaseRun', { repo, base: c[1], rows: [{ action: 'pick', hash: c[3] }, { action: 'pick', hash: c[2] }] });
  assert.deepEqual(subjects(repo, 2), ['c2', 'c3']);
  assert.equal(git(repo, 'rev-parse', 'HEAD^{tree}'), tree);
});

test('rebaseRun: reword below HEAD, drop', async () => {
  let { repo, c } = linear(3);
  assert.equal((await run(repo, c[1], ['reword', c[2], 'better'], ['pick', c[3]])).status, 200);
  assert.deepEqual(subjects(repo, 2), ['c3', 'better']);

  ({ repo, c } = linear(3));
  assert.equal((await run(repo, c[1], ['pick', c[2]], ['drop', c[3]])).status, 200);
  assert.deepEqual(subjects(repo, 1), ['c2']);
  assert.equal(fs.existsSync(path.join(repo, 'f3')), false);
});

test('rebaseRun: squash with an edited message and fixup', async () => {
  const { repo, c } = linear(4);
  assert.equal((await run(repo, c[1], ['pick', c[2], 'c2'], ['squash', c[3], 'two and three'], ['fixup', c[4], 'c4'])).status, 200);
  assert.equal(git(repo, 'rev-parse', 'HEAD~1').trim(), c[1]);
  assert.equal(git(repo, 'log', '-1', '--format=%B').trim(), 'two and three');
  assert.deepEqual(git(repo, 'ls-tree', '--name-only', 'HEAD').trim().split('\n'), ['f1', 'f2', 'f3', 'f4']);
});

test('rebaseRun: edit stops', async () => {
  const { repo, c } = linear(3);
  assert.deepEqual((await run(repo, c[1], ['edit', c[2]], ['pick', c[3]])).body, { stopped: true });
  assert.ok(fs.existsSync(path.join(repo, '.git/rebase-merge')));
  assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), c[2]);
  assert.equal((await run(repo, c[1], ['pick', c[2]])).body.error, 'Cannot rebase during rebase');
});

test('rebaseRun: a conflict answers 400, and continue keeps a later reword', async () => {
  const lines = (first: string, last: string) => `${first}\nm1\nm2\nm3\n${last}\n`;
  const repo = tempRepo(({ git: g, write }) => {
    for (const [msg, text] of [['c1', lines('a', 'z')], ['c2', lines('b', 'z')], ['c3', lines('c', 'y')]]) { write('x', text); g('add', '.'); g('commit', '-q', '-m', msg); }
  });
  const [c1, c2, c3] = git(repo, 'rev-list', '--reverse', 'main').trim().split('\n');
  const r = await run(repo, c1, ['pick', c3], ['reword', c2, 'better']);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /could not apply/);
  fs.writeFileSync(path.join(repo, 'x'), lines('a', 'y'));
  git(repo, 'add', 'x');
  if (fs.existsSync(path.join(import.meta.dirname, '../../repo-state-banner'))) await ok('repoStateContinue', { repo });
  else execFileSync('git', ['rebase', '--continue'], { cwd: repo, env: { ...process.env, GIT_EDITOR: EDITOR }, stdio: 'ignore' }); // the same editor contract repo-state-banner uses
  assert.equal(fs.existsSync(path.join(repo, '.git/rebase-merge')), false);
  assert.deepEqual(subjects(repo, 2), ['better', 'c3']);
  assert.equal(fs.readFileSync(path.join(repo, 'x'), 'utf8'), lines('b', 'y'));
});

test('rebaseRun: dirty worktree, stale plan, invalid input', async () => {
  const { repo, c } = linear(3);
  fs.writeFileSync(path.join(repo, 'f2'), 'dirty\n');
  assert.match(await err('rebaseRun', { repo, base: c[1], rows: [{ action: 'pick', hash: c[3] }, { action: 'pick', hash: c[2] }] }), /cannot rebase/);
  git(repo, 'commit', '-qam', 'c4');
  assert.equal(await err('rebaseRun', { repo, base: c[1], rows: [{ action: 'pick', hash: c[3] }, { action: 'pick', hash: c[2] }] }), 'plan is out of date, reopen the dialog');
  assert.equal(await err('rebaseRun', { repo, base: c[1], rows: [{ action: 'exec', hash: c[2] }] }), 'invalid action: exec');
  assert.equal(await err('rebaseRun', { repo, base: c[1], rows: [{ action: 'pick', hash: '-x' }] }), 'invalid hash: -x');
  assert.equal(await err('rebaseRun', { repo, base: '-x', rows: [] }), 'invalid hash: -x');
  assert.equal(await err('rebaseRun', { repo, base: c[1], rows: [{ action: 'squash', hash: c[2], message: 'm' }] }), `cannot squash ${c[2].slice(0, 8)} without a previous commit`);
});
