// Localhost API that runs the system git. Importable as start({ token, featuresDir, stateDir }) or run standalone.
import http from 'node:http';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile, access, readdir, mkdir, rename } from 'node:fs/promises';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { changedIdx } from './public/diffmodel.ts';
import type { Change, FileDiff } from './git.ts';
import { parseStatus, parseLog, parseBranches, parseNameStatus, splitDiff, buildPatch, selectLines, LOG_FORMAT, BRANCH_FORMAT } from './git.ts';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES: Record<string, string> = { '.html': 'text/html', '.ts': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
// Literal pathspecs: a file named '*' or ':/' must not widen a restore or add.
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1' };

class GitError extends Error {}

/** `git`/`exec` options. `env` is merged over the app's git env for a feature. */
export interface GitOpts { ok?: number[]; input?: string; env?: NodeJS.ProcessEnv }
/** A request body: JSON from the page, unchecked until a validator narrows a field. */
export type Body = Record<string, unknown>;
/** What a feature op receives as `ctx` (docs/features.md). Validators take `unknown` and return the narrowed value. */
export interface FeatureCtx {
  cwd: string;
  git(args: string[], opts?: GitOpts): Promise<string>;
  exec(cmd: string, args: string[], opts?: GitOpts): Promise<string>;
  fail(msg: string): never;
  ref(r: unknown): string;
  hash(h: unknown): string;
  relPath(p: unknown): string;
  paths(ps: unknown): string[];
  message(m: unknown): string;
  worktreeDiff(p: unknown): Promise<FileDiff>;
  remote(name: unknown): Promise<string>;
  splitDiff(text: string): FileDiff;
}
/** A feature op. Its result is sent as JSON. */
export type Op = (ctx: FeatureCtx, body: Body) => unknown;
/** A feature server.ts: `export const ops: Ops = { ... }`. */
export type Ops = Record<string, Op>;
/** A core op, and a feature op once bound to its ctx. */
type CoreOp = (cwd: string, body: Body) => unknown;
/** A feature as `GET /features.json` lists it. */
export interface FeatureEntry { name: string; client: string | null; css: string | null }
/** What `start()` resolves to. */
export interface RunningServer { url: string; token: string; close(): Promise<unknown> }

function exec(cmd: string, cwd: string, args: string[], { ok = [0], input, env = ENV }: GitOpts = {}) {
  return new Promise<string>((resolve, reject) => {
    const p = execFile(cmd, args, { cwd, env, maxBuffer: 256 << 20 }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
      if (ok.includes(code)) resolve(stdout);
      // A conflicting merge prints CONFLICT lines to stdout and nothing to stderr.
      // `ok` always holds 0, so a rejection has an err.
      else reject(new GitError(stderr.trim() || stdout.trim() || err!.message));
    });
    // git may exit before reading stdin (EPIPE); its exit code already reports any real failure.
    // execFile pipes stdin, so p.stdin is set.
    p.stdin!.on('error', () => {});
    p.stdin!.end(input ?? '');
  });
}
const git = (cwd: string, args: string[], opts?: GitOpts) => exec('git', cwd, args, opts);

const fail: (msg: string) => never = (msg) => { throw new GitError(msg); };
const ref = (r: unknown) => (typeof r === 'string' && r && !r.startsWith('-') ? r : fail(`invalid ref: ${r}`));
const hash = (h: unknown) => (typeof h === 'string' && /^[0-9a-f]{4,64}$/.test(h) ? h : fail(`invalid hash: ${h}`));
function relPath(p: unknown) {
  if (typeof p !== 'string' || !p || path.isAbsolute(p) || path.normalize(p).split(path.sep)[0] === '..') fail(`invalid path: ${p}`);
  return p;
}
const paths = (ps: unknown) => (Array.isArray(ps) ? ps.map(relPath) : fail('paths must be an array'));
const message = (m: unknown) => (typeof m === 'string' && m.trim() ? m : fail('commit message is empty'));
const RESET_MODES = ['soft', 'mixed', 'hard', 'keep'];
const mode = (m: unknown) => (typeof m === 'string' && RESET_MODES.includes(m) ? m : fail(`invalid reset mode: ${m}`));

const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/'];

async function inHead(cwd: string, p: string) {
  return git(cwd, ['cat-file', '-e', `HEAD:${p}`]).then(() => true, () => false);
}

// Working tree diff vs HEAD; files not in HEAD (untracked, added, unborn) diff against /dev/null.
// A remote name configured in this repo. A URL or path would let a push, pull or fetch reach anywhere.
async function remote(cwd: string, r: unknown) {
  if (!(await git(cwd, ['remote'])).split('\n').includes(ref(r))) fail(`unknown remote: ${r}`);
  return r as string; // ref(r) above returned it, so it is a string
}

async function worktreeDiff(cwd: string, p: string) {
  const out = (await inHead(cwd, p))
    ? await git(cwd, [...DIFF, 'HEAD', '--', p])
    : await git(cwd, [...DIFF, '--no-index', '--', '/dev/null', p], { ok: [0, 1] });
  return splitDiff(out);
}

const IN_PROGRESS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'];

const parentsOf = async (cwd: string, h: string) => (await git(cwd, ['rev-list', '--parents', '-n1', h, '--'])).trim().split(' ').slice(1);
const firstRemote = async (cwd: string) => (await git(cwd, ['remote'])).split('\n')[0] || fail('no remote configured');

const ops: Record<string, CoreOp> = {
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
    const remotes = [...(await git(cwd, ['remote', '-v'])).matchAll(/^(\S+)\t(\S+) \(fetch\)$/gm)].map(([, name, url]) => ({ name, url }));
    const head = (await git(cwd, ['rev-parse', '-q', '--verify', 'HEAD'], { ok: [0, 1] })).trim(); // empty when unborn
    return { branches, current: (await git(cwd, ['branch', '--show-current'])).trim(), head, remotes };
  },
  async headMessage(cwd) {
    return (await git(cwd, ['log', '-1', '--format=%B'])).trim();
  },
  async commitDetails(cwd, { hash: raw }) {
    const h = hash(raw);
    const [, parents, author, email, time, refs, body] = (await git(cwd, ['show', '-s', '--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%B', h, '--'])).split('\x1f');
    const p0 = parents.split(' ')[0];
    const files = parseNameStatus(await git(cwd, ['diff-tree', '--no-commit-id', '-r', '-z', '--name-status', '--no-renames', ...(p0 ? [p0, h] : ['--root', h])]));
    return { hash: h, parents: parents ? parents.split(' ') : [], author, email, time: Number(time), refs, body: body.trim(), files };
  },
  async commitDiff(cwd, { hash: raw, path: p }) {
    const h = hash(raw);
    const [p0] = await parentsOf(cwd, h);
    const args = p0 ? [...DIFF, p0, h, '--', relPath(p)] : ['show', '--format=', ...DIFF.slice(1), h, '--', relPath(p)];
    return splitDiff(await git(cwd, args));
  },
  async commit(cwd, { message: raw, amend, files }) {
    const msg = message(raw);
    if (!Array.isArray(files)) fail('no files selected');
    const whole = paths(files.filter((f) => !f.hunks).map((f) => f.path));
    const partial = files.filter((f) => f.hunks);
    paths(partial.map((f) => f.path));
    // hunks items: a hunk text sent whole, or { hunk, lines } with the included body indexes of its +/- lines.
    const picks = new Map(partial.map((f): [unknown, Map<string, Set<number> | null>] => {
      if (!Array.isArray(f.hunks)) fail(`${f.path}: file changed, refresh`);
      // JSON from the page: each field is checked here before use.
      return [f, new Map(f.hunks.map((h: string | { hunk?: unknown; lines?: unknown } | null): [string, Set<number> | null] => {
        if (typeof h === 'string') return [h, null];
        // The casts hold: the typeof and Array.isArray checks come first.
        const valid = typeof h?.hunk === 'string' && Array.isArray(h.lines) && h.lines.length && h.lines.every((i) => Number.isInteger(i) && changedIdx(h.hunk as string).includes(i));
        return valid ? [h.hunk as string, new Set(h.lines as number[])] : fail(`invalid line selection: ${f.path}`);
      }))];
    }));
    // The reset below would drop MERGE_HEAD and conflict stages, so a merge commit would lose its second parent.
    const states = (await git(cwd, ['rev-parse', ...IN_PROGRESS.flatMap((n) => ['--git-path', n])])).trim().split('\n');
    const exists = await Promise.all(states.map((s) => access(path.resolve(cwd, s)).then(() => true, () => false)));
    const active = IN_PROGRESS.filter((_, i) => exists[i]);
    if (active.length === 1 && active[0] === 'MERGE_HEAD' && !(await git(cwd, ['ls-files', '-u'])).trim()) {
      // A resolved merge: commit the index as is, so MERGE_HEAD gives the second parent and cleanly merged files stay in.
      if (partial.length) fail('partial commit is not possible during a merge');
      if (amend) fail('cannot amend during a merge');
      if (whole.length) await git(cwd, ['add', '-A', '--', ...whole]);
      await git(cwd, ['commit', '-q', '-m', msg]);
      return {};
    }
    if (active.length) fail('merge/rebase in progress: finish it in the terminal');
    if (!files.length && !amend) fail('no files selected');
    // Unselected intent-to-add files (Add to VCS) would become unversioned after the reset, so re-add them below.
    const selected = new Set(files.map((f) => f.path));
    // The cast holds: status resolves to parseStatus().
    const intents = (await ops.status(cwd, {}) as Change[]).filter((c) => c.kind === 'A' && !selected.has(c.path)).map((c) => c.path);
    // Replaces whatever the index held with the selection (IntelliJ model).
    await git(cwd, ['reset', '-q']);
    if (whole.length) await git(cwd, ['add', '-A', '--', ...whole]);
    for (const f of partial) {
      const d = await worktreeDiff(cwd, f.path);
      const pick = picks.get(f)!; // picks has every partial file
      if ([...pick.keys()].some((h) => !d.hunks.includes(h))) fail(`${f.path}: file changed, refresh`);
      const chosen = d.hunks.filter((h) => pick.has(h)).map((h) => (pick.get(h) ? selectLines(h, pick.get(h)!) : h));
      await git(cwd, ['apply', '--cached', '-'], { input: buildPatch(d.header, chosen) });
    }
    if (intents.length) await git(cwd, ['add', '-N', '--', ...intents]);
    await git(cwd, ['commit', '-q', '-m', msg, ...(amend ? ['--amend'] : [])]);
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
  async checkout(cwd, { name: raw, remote, create }) {
    const name = ref(raw);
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
    else await git(cwd, ['push', '-u', await firstRemote(cwd), 'HEAD']);
    return {};
  },
  // /usr/bin/trash takes no `--` (it trashes a file named "--"); absolute paths cannot be read as options.
  async trash(cwd, { paths: ps }) {
    await exec('/usr/bin/trash', cwd, paths(ps).map((p) => path.join(cwd, p)));
    return {};
  },
  async openInIde(cwd, { paths: ps }) {
    await exec('open', cwd, ['-b', 'com.jetbrains.WebStorm', ...paths(ps).map((p) => path.join(cwd, p))]);
    return {};
  },
  async ignore(cwd, { paths: ps }) {
    const file = path.join(cwd, '.gitignore');
    const old = await readFile(file, 'utf8').catch((e) => (e.code === 'ENOENT' ? '' : Promise.reject(e)));
    // One anchored pattern per path, glob characters escaped so it matches only that file.
    const add = paths(ps).map((p) => `/${p.replace(/[\\*?[]/g, '\\$&')}\n`).join('');
    await writeFile(file, old + (old && !old.endsWith('\n') ? '\n' : '') + add);
    return {};
  },
  async patch(cwd, { paths: ps }) {
    const diffs = await Promise.all(paths(ps).map((p) => worktreeDiff(cwd, p)));
    return { patch: diffs.map((d) => d.header + d.hunks.join('')).join('') };
  },
  async updateBranch(cwd, { name, remote: r, branch }) {
    const current = (await git(cwd, ['branch', '--show-current'])).trim();
    await git(cwd, ref(name) === current ? ['pull', '--ff-only'] : ['fetch', await remote(cwd, r), `${ref(branch)}:refs/heads/${name}`]);
    return {};
  },
  async pushBranch(cwd, { name: raw, remote: r, branch }) {
    const name = ref(raw);
    await git(cwd, r ? ['push', await remote(cwd, r), `refs/heads/${name}:refs/heads/${ref(branch)}`] : ['push', '-u', await firstRemote(cwd), `refs/heads/${name}`]);
    return {};
  },
};

// Context-menu operations that are one git call each: op name -> git args from the request body.
const SIMPLE: Record<string, (b: Body) => string[]> = {
  addIntent: (b) => ['add', '-N', '--', ...paths(b.paths)],
  cherryPick: (b) => ['cherry-pick', hash(b.hash)],
  revert: (b) => ['revert', '--no-edit', hash(b.hash)],
  reset: (b) => ['reset', `--${mode(b.mode)}`, hash(b.hash)],
  undoCommit: () => ['reset', '--soft', 'HEAD^'],
  // --only with no paths amends the message alone and ignores the index.
  reword: (b) => ['commit', '-q', '--amend', '--only', '-m', message(b.message)],
  detach: (b) => ['switch', '--detach', hash(b.hash)],
  pushTo: (b) => ['push', ref(b.remote), `${hash(b.hash)}:refs/heads/${ref(b.branch)}`],
  branch: (b) => (b.checkout ? ['switch', '-c', ref(b.name), ref(b.start)] : ['branch', ref(b.name), ref(b.start)]),
  tag: (b) => ['tag', ref(b.name), hash(b.hash)],
  rebase: (b) => ['rebase', ref(b.onto), ...(b.branch ? [ref(b.branch)] : [])],
  merge: (b) => ['merge', ref(b.name)],
  pullFrom: (b) => ['pull', b.rebase ? '--rebase' : '--no-rebase', ref(b.remote), ref(b.branch)],
  renameBranch: (b) => ['branch', '-m', ref(b.name), ref(b.newName)],
  deleteBranch: (b) => (b.remote ? ['push', ref(b.remote), '--delete', ref(b.branch)] : ['branch', '-d', ref(b.name)]),
};
// pushTo, pullFrom and a remote deleteBranch name a remote: it must be configured.
for (const [name, args] of Object.entries(SIMPLE)) {
  ops[name] = async (cwd, body) => { if (body.remote) await remote(cwd, body.remote); await git(cwd, args(body)); return {}; };
}

// Global settings in <dir>/settings.json, shared by every repo and window. These ops take no repo.
const GLOBAL_OPS = ['settingsGet', 'settingsSet'];
function settingsOps(dir: string) {
  const file = path.join(dir, 'settings.json');
  const key = (k: unknown) => (typeof k === 'string' && k && k.length <= 100 ? k : fail(`invalid settings key: ${k}`));
  // A missing or corrupt file reads as empty and stays on disk until the next set replaces it.
  const read = (): Promise<Record<string, unknown>> => readFile(file, 'utf8').then(JSON.parse).then(
    (s) => (s && typeof s === 'object' && !Array.isArray(s) ? s : {}),
    (e) => (e.code === 'ENOENT' || e instanceof SyntaxError ? {} : Promise.reject(e)));
  let queue: Promise<unknown> = Promise.resolve(); // one read-modify-write at a time, so two concurrent sets both land
  return {
    async settingsGet(_: string, { key: k }: Body) {
      const s = await read();
      return { value: Object.hasOwn(s, key(k)) ? s[k as string] : undefined }; // key(k) checked it is a string
    },
    settingsSet(_: string, { key: raw, value }: Body) {
      const k = key(raw);
      if (Buffer.byteLength(JSON.stringify(value) ?? '') > 65536) fail(`setting ${k} is larger than 64 KB`);
      const write = async () => {
        const next = JSON.stringify({ ...await read(), [k]: value }, null, 2);
        await mkdir(dir, { recursive: true });
        const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
        await writeFile(tmp, next);
        await rename(tmp, file); // atomic: a reader sees the old file or the new one
        return {};
      };
      return (queue = queue.then(write, write));
    },
  };
}

// A feature op gets helpers bound to the request's repo and the same validators core ops use.
const featureCtx = (cwd: string): FeatureCtx => ({
  cwd, fail, splitDiff, ref, hash, relPath, paths, message,
  git: (args, opts = {}) => git(cwd, args, { ...opts, env: { ...ENV, ...opts.env } }),
  exec: (cmd, args, opts = {}) => exec(cmd, cwd, args, { ...opts, env: { ...ENV, ...opts.env } }),
  worktreeDiff: (p) => worktreeDiff(cwd, relPath(p)),
  remote: (r) => remote(cwd, r),
});

const exists = (f: string) => access(f).then(() => true, () => false);

// Every directory in dir is a feature, loaded in name order. Its server.ts may export ops; a name taken twice aborts startup.
async function loadFeatures(dir: string, core: Record<string, CoreOp>) {
  const entries = await readdir(dir, { withFileTypes: true }).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)));
  const table = { ...core }, owner = new Map(Object.keys(core).map((op) => [op, 'core'])), list: FeatureEntry[] = [];
  for (const name of entries.filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const file = (f: string) => path.join(dir, name, f);
    if (await exists(file('server.ts'))) {
      for (const [op, fn] of Object.entries<Op>((await import(pathToFileURL(file('server.ts')).href)).ops ?? {})) {
        if (owner.has(op)) throw new Error(`duplicate op ${op}: ${owner.get(op)} and ${name}`);
        owner.set(op, name);
        table[op] = (cwd, body) => fn(featureCtx(cwd), body);
      }
    }
    const url = (f: string) => `/features/${encodeURIComponent(name)}/${f}`;
    list.push({ name, client: await exists(file('client.ts')) ? url('client.ts') : null, css: await exists(file('style.css')) ? url('style.css') : null });
  }
  return { table, list };
}

async function handleApi(table: Record<string, CoreOp>, op: string, body: Body) {
  if (!Object.hasOwn(table, op)) fail(`unknown operation: ${op}`);
  if (GLOBAL_OPS.includes(op)) return table[op]('', body); // global ops take no repo and ignore cwd
  if (typeof body.repo !== 'string' || !path.isAbsolute(body.repo)) fail('repo must be an absolute path');
  const cwd = (await git(body.repo, ['rev-parse', '--show-toplevel'])).trim();
  return table[op](cwd, body);
}

// A feature serves only client.ts, style.css and ui/**; its server.ts and tests stay private.
function staticFile(pathname: string, featuresDir: string, features: FeatureEntry[]) {
  const m = pathname.match(/^\/features\/([^/]+)\/(.+)$/);
  if (!m) {
    const file = path.join(PUBLIC, path.normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
    return file.startsWith(PUBLIC + path.sep) ? file : null;
  }
  const name = decodeURIComponent(m[1]), rel = path.normalize(decodeURIComponent(m[2]));
  const allowed = features.some((f) => f.name === name) && (rel === 'client.ts' || rel === 'style.css' || rel.startsWith(`ui${path.sep}`));
  return allowed ? path.join(featuresDir, name, rel) : null;
}

async function readBody(req: http.IncomingMessage): Promise<Body> {
  let s = '';
  for await (const chunk of req) s += chunk;
  return s ? JSON.parse(s) : {};
}

function send(res: http.ServerResponse, status: number, body: unknown, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

// stateDir holds settings.json. The default, a fresh temp path created on the first write, keeps tests and `node server.ts` apart.
export async function start({
  token = randomBytes(24).toString('hex'), featuresDir = path.join(ROOT, 'features'),
  stateDir = path.join(os.tmpdir(), `gui-desktop-state-${randomBytes(6).toString('hex')}`),
} = {}) {
  const { table, list } = await loadFeatures(featuresDir, { ...ops, ...settingsOps(stateDir) });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x'); // always set on a server request
    if (url.pathname.startsWith('/api/')) {
      if (req.headers['x-token'] !== token) return send(res, 403, { error: 'forbidden' });
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
      try {
        return send(res, 200, await handleApi(table, url.pathname.slice(5), await readBody(req)));
      } catch (e) {
        return send(res, e instanceof GitError || e instanceof SyntaxError ? 400 : 500, { error: (e as Error).message }); // ops throw Errors
      }
    }
    if (url.pathname === '/features.json') return send(res, 200, list);
    let file;
    try { file = staticFile(url.pathname, featuresDir, list); } catch {}
    if (!file) return send(res, 404, 'not found', 'text/plain');
    readFile(file).then(
      // The page runs the same .ts modules as Node: strip the types (whitespace keeps line and column) instead of a build step.
      (data) => file.endsWith('.ts')
        ? send(res, 200, stripTypeScriptTypes(data.toString()), TYPES['.ts'])
        : send(res, 200, data, TYPES[path.extname(file)] ?? 'application/octet-stream'),
      () => send(res, 404, 'not found', 'text/plain'),
    );
  });
  return new Promise<RunningServer>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; // a TCP listener
      resolve({ url, token, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url, token } = await start();
  console.log(`${url}/?token=${token}`);
}
