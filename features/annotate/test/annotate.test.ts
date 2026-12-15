import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { parseBlame } from '../server.ts';
import type { Blame } from '../server.ts';
import type { RunningServer } from '../../../server.ts';
import { ageBuckets } from '../ui/age.ts';

const A = 'a'.repeat(40), Z = '0'.repeat(40);

test('parseBlame keeps a repeated commit once and reads an uncommitted line', () => {
  const head = (h: string, n: number, author: string, time: number, summary: string) => `${h} ${n} ${n} 1\nauthor ${author}\nauthor-mail <x>\nauthor-time ${time}\nauthor-tz +0000\ncommitter ${author}\nsummary ${summary}\nfilename a.txt\n`;
  const out = head(A, 1, 'Alice', 100, 'add a') + '\tone\n' + `${A} 2 2\n\t\ttwo\n` + head(Z, 3, 'Not Committed Yet', 300, 'Version of a.txt from a.txt') + '\t\n';
  assert.deepEqual(parseBlame(out), {
    lines: [{ hash: A, text: 'one' }, { hash: A, text: '\ttwo' }, { hash: Z, text: '' }],
    commits: {
      [A]: { author: 'Alice', time: 100, summary: 'add a' },
      [Z]: { author: 'Not Committed Yet', time: 300, summary: 'Version of a.txt from a.txt' },
    },
  });
  assert.deepEqual(parseBlame(''), { lines: [], commits: {} });
});

test('ageBuckets ranks 1, 2 and 6 commits newest first into 5 buckets', () => {
  const ann = (...times: number[]) => ({ commits: Object.fromEntries(times.map((t) => [`c${t}`, { time: t }])) });
  assert.deepEqual(ageBuckets(ann(1)), { c1: 0 });
  assert.deepEqual(ageBuckets(ann(1, 2)), { c2: 0, c1: 2 });
  assert.deepEqual(ageBuckets(ann(3, 1, 6, 2, 5, 4)), { c6: 0, c5: 0, c4: 1, c3: 2, c2: 3, c1: 4 });
});

let srv: RunningServer, repo: string, c1: string, c2: string;
before(async () => {
  srv = await startServer();
  repo = tempRepo(({ git, write }) => {
    write('a.txt', 'one\ntwo\n'); git('add', '.'); git('commit', '--author=Alice <a@example.com>', '-q', '-m', 'add a');
    write('a.txt', 'one\nTWO\n'); git('commit', '--author=Bob <b@example.com>', '-q', '-am', 'edit a');
    write('a.txt', 'one\nTWO\nthree\n'); write('new.txt', 'n\n');
  });
  [c2, c1] = git(repo, 'log', '--format=%H').trim().split('\n');
});
after(() => srv.close());

test('annotateFile annotates the working tree: two authors and an uncommitted line', async () => {
  const { status, body } = await callOp<Blame>('annotateFile', { repo, path: 'a.txt' });
  assert.equal(status, 200);
  assert.deepEqual(body.lines, [{ hash: c1, text: 'one' }, { hash: c2, text: 'TWO' }, { hash: '0'.repeat(40), text: 'three' }]);
  assert.equal(body.commits[c1].author, 'Alice');
  assert.equal(body.commits[c2].author, 'Bob');
  assert.equal(body.commits['0'.repeat(40)].author, 'Not Committed Yet');
});

test('annotateFile at a revision', async () => {
  const { body } = await callOp<Blame>('annotateFile', { repo, path: 'a.txt', hash: c1 });
  assert.deepEqual(body.lines, [{ hash: c1, text: 'one' }, { hash: c1, text: 'two' }]);
  assert.deepEqual(Object.keys(body.commits), [c1]);
});

test('annotateFile fails on an untracked file and validates path and hash', async () => {
  const { status, body } = await callOp<{ error: string }>('annotateFile', { repo, path: 'new.txt' });
  assert.equal(status, 400);
  assert.match(body.error, /new\.txt/);
  assert.deepEqual(await callOp('annotateFile', { repo, path: '/etc/passwd' }), { status: 400, body: { error: 'invalid path: /etc/passwd' } });
  assert.deepEqual(await callOp('annotateFile', { repo, path: 'a.txt', hash: '-x' }), { status: 400, body: { error: 'invalid hash: -x' } });
});
