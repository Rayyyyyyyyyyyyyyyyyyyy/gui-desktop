// Shared client state, the server call, refresh and its hooks. Every other module builds on this one.
import { layout } from './graph.ts';
import { resolve, MENUS, contribute, featureOf } from './menu.ts';

const params = new URLSearchParams(location.search);
export const repo = params.get('repo');
const token = params.get('token');
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const kindClass = (k) => `k-${k === '?' ? 'U' : k}`;

export const state = {
  changes: [],          // [{ path, kind }]
  sel: new Map(),       // path -> { on, excluded: Set<hunkText>, lines: Map<hunkText, Set<body index left out>> }
  diffs: new Map(),     // path -> last fetched worktree diff, cleared on refresh
  current: null,        // { source: 'local' | 'browser', path, label?, diff }: what the diff pane shows
  logRef: null,         // null = all refs
  commits: [], rows: [], branches: [], currentBranch: '', head: '', remotes: [],
  selectedHash: null,   // the commit the details pane shows
  selectedFiles: new Set(), fileAnchor: null,      // Changes tree selection (paths) and the ⇧-click anchor
  selectedCommits: new Set(), commitAnchor: null,  // log selection (hashes) and the ⇧-click anchor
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

// List selection: ⌘-click toggles key, ⇧-click selects order from anchor to key, a plain click selects key alone. Returns the new anchor.
export function pick(set, key, e, order, anchor) {
  if (e.shiftKey && order.includes(anchor)) {
    const [a, b] = [order.indexOf(anchor), order.indexOf(key)].sort((x, y) => x - y);
    if (!e.metaKey) set.clear();
    for (const k of order.slice(a, b + 1)) set.add(k);
    return anchor;
  }
  if (e.metaKey) { if (!set.delete(key)) set.add(key); return key; }
  set.clear();
  set.add(key);
  return key;
}
export const plainClick = (e) => !e.metaKey && !e.shiftKey;

export const branchNamed = (name) => state.branches.find((b) => b.name === name);

// The object menu items see as ctx.app and features receive in install(app). Each area module adds its own part.
// docs/features.md lists every member.
const services = new Map(); // name -> { value, by: feature }

export const app = {
  repo, state, api, refresh, onRefresh, run, showError, esc, contribute, resolve,
  copy: (text) => navigator.clipboard.writeText(text),
  open: (url) => window.open(url),
  // Global settings, shared by every repo and window, kept by the server in its stateDir.
  settings: {
    get: async (key) => (await api('settingsGet', { key })).value,
    set: (key, value) => api('settingsSet', { key, value }),
  },
  // main.ts sees the navigation and records the repo as this window's and in Open Recent.
  openRepo: (path) => { location.search = new URLSearchParams({ repo: path, token }); },
  // One feature calls another through a named service. use() runs at call time: features install in name order.
  provide(name, value) {
    const by = featureOf();
    if (services.has(name)) throw new Error(`service ${name} provided twice: ${services.get(name).by} and ${by}`);
    services.set(name, { value, by });
  },
  use: (name) => services.get(name)?.value,
};

export const ctx = (extra) => ({
  app, branches: state.branches, current: state.currentBranch, headHash: state.head, remotes: state.remotes, commits: state.commits,
  upstream: branchNamed(state.currentBranch)?.upstream ?? '', ...extra,
});

// Runs the enabled item of MENUS[menuId] that shows these keys, so a shortcut and its menu item stay one action.
export function menuKey(menuId, keys, extra) {
  const it = resolve(MENUS[menuId], ctx(extra)).find((i) => i !== '-' && i.keys === keys && i.enabled);
  return it?.run();
}

// ---------- keymap ----------

const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const SCOPES = { changes: '#changeTree', log: '#logScroll', message: '#message' };
const keymap = { changes: new Map(), log: new Map(), message: new Map(), global: new Map() };
const normCombo = (combo) => { const parts = combo.split('+'), code = parts.pop(); return [...MODS.filter((m) => parts.includes(m)), code].join('+'); };

// combo is modifiers plus a KeyboardEvent.code: 'Meta+KeyD', 'Alt+Meta+KeyA', 'Backspace', 'Shift+F7'. Codes, not keys, because ⌥ changes e.key.
// A scoped binding fires while focus is inside that list and wins over global. Binding a combo again replaces it.
export function bindKey(scope, combo, fn) {
  if (!keymap[scope]) throw new Error(`unknown key scope: ${scope}`);
  keymap[scope].set(normCombo(combo), fn);
}

document.addEventListener('keydown', (e) => {
  if (!repo) return;
  const combo = [...MODS.filter((m) => e[`${m.toLowerCase()}Key`]), e.code].join('+');
  const scope = Object.keys(SCOPES).find((s) => e.target.closest?.(SCOPES[s]));
  const fn = (scope && keymap[scope].get(combo)) ?? keymap.global.get(combo);
  if (!fn) return;
  e.preventDefault();
  run(fn)(e);
});

Object.assign(app, { bindKey, menuKey });
