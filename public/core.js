// Shared client state, the server call, refresh and its hooks. Every other module builds on this one.
import { layout } from './graph.js';

const params = new URLSearchParams(location.search);
export const repo = params.get('repo');
const token = params.get('token');
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const kindClass = (k) => `k-${k === '?' ? 'U' : k}`;

export const state = {
  changes: [],          // [{ path, kind }]
  sel: new Map(),       // path -> { on, excluded: Set<hunkText> }
  diffs: new Map(),     // path -> last fetched worktree diff, cleared on refresh
  current: null,        // { source: 'local' | 'commit', path, hash?, diff }
  logRef: null,         // null = all refs
  commits: [], rows: [], branches: [], currentBranch: '', head: '', remotes: [],
  selectedHash: null,
};

export async function api(op, body = {}) {
  const res = await fetch(`/api/${op}`, { method: 'POST', headers: { 'x-token': token, 'content-type': 'application/json' }, body: JSON.stringify({ repo, ...body }) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || res.statusText);
  return json;
}

export function showError(e) {
  $('errorText').textContent = e?.message ?? String(e);
  $('errorBar').hidden = false;
}
// Every user action goes through run() so a failure always reaches the error bar.
export const run = (fn) => (...args) => { Promise.resolve().then(() => fn(...args)).catch(showError); };

const hooks = [];
// fn runs after every refresh has loaded status, branches and log into state.
export const onRefresh = (fn) => { hooks.push(fn); };

export async function refresh() {
  const [changes, br, commits] = await Promise.all([api('status'), api('branches'), api('log', { ref: state.logRef })]);
  Object.assign(state, { changes, branches: br.branches, currentBranch: br.current, head: br.head, remotes: br.remotes, commits, rows: layout(commits) });
  await Promise.all(hooks.map((h) => h()));
}

export const branchNamed = (name) => state.branches.find((b) => b.name === name);

// The effects menu.js items may use as ctx.app. Each area module adds its own.
export const app = {
  api, refresh,
  copy: (text) => navigator.clipboard.writeText(text),
  open: (url) => window.open(url),
};

export const ctx = (extra) => ({
  app, branches: state.branches, current: state.currentBranch, headHash: state.head, remotes: state.remotes, commits: state.commits,
  upstream: branchNamed(state.currentBranch)?.upstream ?? '', ...extra,
});
