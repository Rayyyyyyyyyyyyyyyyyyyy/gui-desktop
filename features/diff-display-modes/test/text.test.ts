import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempRepo, startServer, callOp } from '../../../test/helpers.ts';
import { parseView } from '../client.ts';
import type { RunningServer } from '../../../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('parseView keeps legal stored fields and defaults the rest', () => {
  assert.deepEqual(parseView({ viewer: 'tabs', collapse: false }), { viewer: 'side-by-side', whitespace: 'none', highlight: 'words', collapse: false });
  assert.deepEqual(parseView(undefined), { viewer: 'side-by-side', whitespace: 'none', highlight: 'words', collapse: true });
  assert.deepEqual(parseView({ viewer: 'unified', whitespace: 'all', highlight: 'lines', collapse: 'no' }), { viewer: 'unified', whitespace: 'all', highlight: 'lines', collapse: true });
});

test('diffDisplayText reads a regular file and refuses symlinks and paths that leave the repo', async () => {
  const outside = tempRepo(({ write }) => write('secret.txt', 'secret\n'));
  const repo = tempRepo(({ dir, write }) => {
    write('src/a.txt', 'one\ntwo\n');
    fs.symlinkSync('src/a.txt', path.join(dir, 'link.txt'));
    fs.symlinkSync(outside, path.join(dir, 'out'));
  });
  assert.deepEqual(await callOp('diffDisplayText', { repo, path: 'src/a.txt' }), { status: 200, body: { text: 'one\ntwo\n' } });
  assert.deepEqual(await callOp('diffDisplayText', { repo, path: 'link.txt' }), { status: 200, body: { text: null } });
  assert.deepEqual(await callOp('diffDisplayText', { repo, path: 'out/secret.txt' }), { status: 200, body: { text: null } });
  assert.deepEqual(await callOp('diffDisplayText', { repo, path: 'src' }), { status: 200, body: { text: null } });
  assert.deepEqual(await callOp('diffDisplayText', { repo, path: 'gone.txt' }), { status: 200, body: { text: null } });
  assert.deepEqual(await callOp('diffDisplayText', { repo, path: '../x' }), { status: 400, body: { error: 'invalid path: ../x' } });
});
