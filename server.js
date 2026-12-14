// Localhost API that runs the system git. Importable as start({ token }) or run standalone.
import http from 'node:http';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseStatus, parseLog, parseBranches, parseNameStatus, splitDiff, buildPatch, LOG_FORMAT, BRANCH_FORMAT } from './git.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// Literal pathspecs: a file named '*' or ':/' must not widen a restore or add.
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1' };

class GitError extends Error {}

function git(cwd, args, { ok = [0], input, env = ENV } = {}) {
  return new Promise((resolve, reject) => {
    const p = execFile('git', args, { cwd, env, maxBuffer: 256 << 20 }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
      if (ok.includes(code)) resolve(stdout);
      else reject(new GitError(stderr.trim() || err.message));
    });
    p.stdin.end(input ?? '');
  });
}

const fail = (msg) => { throw new GitError(msg); };
const ref = (r) => (typeof r === 'string' && r && !r.startsWith('-') ? r : fail(`invalid ref: ${r}`));
const hash = (h) => (typeof h === 'string' && /^[0-9a-f]{4,64}$/.test(h) ? h : fail(`invalid hash: ${h}`));
function relPath(p) {
  if (typeof p !== 'string' || !p || path.isAbsolute(p) || path.normalize(p).split(path.sep)[0] === '..') fail(`invalid path: ${p}`);
  return p;
}
const paths = (ps) => (Array.isArray(ps) ? ps.map(relPath) : fail('paths must be an array'));

const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/'];

async function inHead(cwd, p) {
  return git(cwd, ['cat-file', '-e', `HEAD:${p}`]).then(() => true, () => false);
}

// Working tree diff vs HEAD; files not in HEAD (untracked, added, unborn) diff against /dev/null.
async function worktreeDiff(cwd, p) {
  const out = (await inHead(cwd, p))
    ? await git(cwd, [...DIFF, 'HEAD', '--', p])
    : await git(cwd, [...DIFF, '--no-index', '--', '/dev/null', p], { ok: [0, 1] });
  return splitDiff(out);
}

const IN_PROGRESS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'];

const parentsOf = async (cwd, h) => (await git(cwd, ['rev-list', '--parents', '-n1', h, '--'])).trim().split(' ').slice(1);

const ops = {
  async status(cwd) {
    return parseStatus(await git(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], { env: { ...ENV, GIT_OPTIONAL_LOCKS: '0' } }));
  },
  async diff(cwd, { path: p }) {
    return worktreeDiff(cwd, relPath(p));
  },
  async log(cwd, { ref: r }) {
    // shortcut: capped at 1000 commits with no virtualization; page or virtualize when history browsing needs more.
    return parseLog(await git(cwd, ['log', '--topo-order', '-n', '1000', `--format=${LOG_FORMAT}`, r ? ref(r) : '--all', '--']));
  },
  async branches(cwd) {
    const branches = parseBranches(await git(cwd, ['for-each-ref', `--format=${BRANCH_FORMAT}`, 'refs/heads', 'refs/remotes']));
    return { branches, current: (await git(cwd, ['branch', '--show-current'])).trim() };
  },
  async headMessage(cwd) {
    return (await git(cwd, ['log', '-1', '--format=%B'])).trim();
  },
  async commitDetails(cwd, { hash: h }) {
    hash(h);
    const [, parents, author, email, time, refs, body] = (await git(cwd, ['show', '-s', '--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%B', h, '--'])).split('\x1f');
    const p0 = parents.split(' ')[0];
    const files = parseNameStatus(await git(cwd, ['diff-tree', '--no-commit-id', '-r', '-z', '--name-status', '--no-renames', ...(p0 ? [p0, h] : ['--root', h])]));
    return { hash: h, parents: parents ? parents.split(' ') : [], author, email, time: Number(time), refs, body: body.trim(), files };
  },
  async commitDiff(cwd, { hash: h, path: p }) {
    const [p0] = await parentsOf(cwd, hash(h));
    const args = p0 ? [...DIFF, p0, h, '--', relPath(p)] : ['show', '--format=', ...DIFF.slice(1), h, '--', relPath(p)];
    return splitDiff(await git(cwd, args));
  },
  async commit(cwd, { message, amend, files }) {
    if (typeof message !== 'string' || !message.trim()) fail('commit message is empty');
    if (!Array.isArray(files) || (!files.length && !amend)) fail('no files selected');
    const whole = paths(files.filter((f) => !f.hunks).map((f) => f.path));
    const partial = files.filter((f) => f.hunks);
    paths(partial.map((f) => f.path));
    // The reset below would drop MERGE_HEAD and conflict stages, so a merge commit would lose its second parent.
    const states = (await git(cwd, ['rev-parse', ...IN_PROGRESS.flatMap((n) => ['--git-path', n])])).trim().split('\n');
    for (const s of states) if (await access(path.resolve(cwd, s)).then(() => true, () => false)) fail('merge/rebase in progress: finish it in the terminal');
    // Replaces whatever the index held with the selection (IntelliJ model).
    await git(cwd, ['reset', '-q']);
    if (whole.length) await git(cwd, ['add', '-A', '--', ...whole]);
    for (const f of partial) {
      const d = await worktreeDiff(cwd, f.path);
      if (!Array.isArray(f.hunks) || f.hunks.some((h) => !d.hunks.includes(h))) fail(`${f.path}: file changed, refresh`);
      await git(cwd, ['apply', '--cached', '-'], { input: buildPatch(d.header, d.hunks.filter((h) => f.hunks.includes(h))) });
    }
    await git(cwd, ['commit', '-q', '-m', message, ...(amend ? ['--amend'] : [])]);
    return {};
  },
  async rollback(cwd, { paths: ps }) {
    const list = paths(ps);
    const tracked = await Promise.all(list.map((p) => inHead(cwd, p)));
    const restore = list.filter((_, i) => tracked[i]);
    // Paths not in HEAD (added) are unstaged and kept on disk, like IntelliJ; restoring them from HEAD would delete them.
    const unstage = list.filter((_, i) => !tracked[i]);
    if (restore.length) await git(cwd, ['restore', '--source=HEAD', '--staged', '--worktree', '--', ...restore]);
    if (unstage.length) await git(cwd, ['rm', '--cached', '-q', '--', ...unstage]);
    return {};
  },
  async checkout(cwd, { name, remote, create }) {
    ref(name);
    await git(cwd, create ? ['switch', '-c', name] : remote ? ['switch', '--track', name] : ['switch', name]);
    return {};
  },
  async fetch(cwd) {
    await git(cwd, ['fetch', '--all', '--prune']);
    return {};
  },
  async pull(cwd) {
    await git(cwd, ['pull']);
    return {};
  },
  async push(cwd) {
    const hasUpstream = await git(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).then(() => true, () => false);
    if (hasUpstream) await git(cwd, ['push']);
    else {
      const remote = (await git(cwd, ['remote'])).split('\n')[0] || fail('no remote configured');
      await git(cwd, ['push', '-u', remote, 'HEAD']);
    }
    return {};
  },
};

async function handleApi(op, body) {
  if (!Object.hasOwn(ops, op)) fail(`unknown operation: ${op}`);
  if (typeof body.repo !== 'string' || !path.isAbsolute(body.repo)) fail('repo must be an absolute path');
  const cwd = (await git(body.repo, ['rev-parse', '--show-toplevel'])).trim();
  return ops[op](cwd, body);
}

async function readBody(req) {
  let s = '';
  for await (const chunk of req) s += chunk;
  return s ? JSON.parse(s) : {};
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

export function start({ token = randomBytes(24).toString('hex') } = {}) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) {
      if (req.headers['x-token'] !== token) return send(res, 403, { error: 'forbidden' });
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
      try {
        return send(res, 200, await handleApi(url.pathname.slice(5), await readBody(req)));
      } catch (e) {
        return send(res, e instanceof GitError || e instanceof SyntaxError ? 400 : 500, { error: e.message });
      }
    }
    let file;
    try { file = path.join(PUBLIC, path.normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))); } catch {}
    if (!file?.startsWith(PUBLIC + path.sep)) return send(res, 404, 'not found', 'text/plain');
    readFile(file).then(
      (data) => send(res, 200, data, TYPES[path.extname(file)] ?? 'application/octet-stream'),
      () => send(res, 404, 'not found', 'text/plain'),
    );
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}`;
      resolve({ url, token, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url, token } = await start();
  console.log(`${url}/?token=${token}`);
}
