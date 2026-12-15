import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo, startServer, callOp, git } from '../../../test/helpers.ts';
import { parseHistory } from '../server.ts';
import type { HistoryRow } from '../server.ts';
import type { RunningServer } from '../../../server.ts';

test('parseHistory reads a rename and a root commit', () => {
  const rec = (hash: string, parents: string, subject: string, files: string) => `\x1e${hash}\x1f${parents}\x1fTest\x1ft@example.com\x1f100\x1f\x1f${subject}\0\n${files}`;
  const out = rec('c3', 'c2', 'rename', 'R100\0a.txt\0b.txt\0') + rec('c2', 'c1', 'edit a', 'M\0a.txt\0') + rec('c1', '', 'add a', 'A\0a.txt\0');
  assert.deepEqual(parseHistory(out, 'b.txt').map(({ hash, parents, subject, path, kind }) => ({ hash, parents, subject, path, kind })), [
    { hash: 'c3', parents: ['c2'], subject: 'rename', path: 'b.txt', kind: 'M' },
    { hash: 'c2', parents: ['c1'], subject: 'edit a', path: 'a.txt', kind: 'M' },
    { hash: 'c1', parents: [], subject: 'add a', path: 'a.txt', kind: 'A' },
  ]);
  assert.deepEqual(parseHistory('', 'x'), []);
});

let srv: RunningServer, repo: string;
before(async () => {
  srv = await startServer();
  repo = tempRepo(({ git, write }) => {
    write('a.txt', 'one\ntwo\n'); git('add', '.'); git('commit', '-q', '-m', 'add a');
    write('a.txt', 'one\nTWO\n'); git('commit', '-q', '-am', 'edit a');
    git('mv', 'a.txt', 'b.txt'); git('commit', '-q', '-m', 'rename');
  });
});
after(() => srv.close());

test('fileHistoryList follows a rename', async () => {
  const { status, body } = await callOp<HistoryRow[]>('fileHistoryList', { repo, path: 'b.txt' });
  assert.equal(status, 200);
  assert.deepEqual(body.map((r) => [r.subject, r.path, r.kind]), [['rename', 'b.txt', 'M'], ['edit a', 'a.txt', 'M'], ['add a', 'a.txt', 'A']]);
  assert.equal(body[0].hash, git(repo, 'rev-parse', 'HEAD').trim());
  assert.deepEqual(body[2].parents, []);
});

test('fileHistoryList starts at a commit', async () => {
  const hash = git(repo, 'rev-parse', 'HEAD~1').trim();
  const { body } = await callOp<HistoryRow[]>('fileHistoryList', { repo, path: 'a.txt', hash });
  assert.deepEqual(body.map((r) => r.subject), ['edit a', 'add a']);
});

test('fileHistoryList returns [] for a path no commit touched', async () => {
  assert.deepEqual(await callOp('fileHistoryList', { repo, path: 'nope.txt' }), { status: 200, body: [] });
});

test('fileHistoryList validates path and hash', async () => {
  assert.deepEqual(await callOp('fileHistoryList', { repo, path: '../x' }), { status: 400, body: { error: 'invalid path: ../x' } });
  assert.deepEqual(await callOp('fileHistoryList', { repo, path: 'a.txt', hash: '-x' }), { status: 400, body: { error: 'invalid hash: -x' } });
  const { status, body } = await callOp<{ error: string }>('fileHistoryList', { repo, path: 'a.txt', hash: 'deadbeef' });
  assert.equal(status, 400);
  assert.match(body.error, /deadbeef/);
});
