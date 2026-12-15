// Shared client state, the server call, refresh and its hooks. Every other module builds on this one.
import { layout } from './graph.ts';
import { resolve, MENUS, contribute, featureOf } from './menu.ts';
import type { MenuId, MenuExtras, BaseCtx, ResolvedItem } from './menu.ts';
import type { Change, Commit, Branch, Remote, FileDiff } from '../git.ts';
import type { GraphRow } from './graph.ts';
import type { FileSel, DiffView, TextRange } from './diffmodel.ts';
import type { dialog, openMenu, openMenuById, closeMenus, addTab, showTab, closeTab, banner } from './components.ts';
import type { renderDiff } from './diff.ts';
import type { showChanges } from './log.ts';

/** What the diff pane shows. `open`, `lines` and `textLoad` are the pane's own fold state for a local diff. */
export interface Current {
  source: 'local' | 'browser'; path: string; label?: string; diff: FileDiff;
  open?: Set<number>; lines?: string[]; textLoad?: Promise<void>;
}
/** `app.state` (docs/features.md). Features read it; core modules write it. */
export interface State {
  changes: Change[];
  sel: Map<string, FileSel>;
  diffs: Map<string, FileDiff>;
  current: Current | null;
  logRef: string | null;
  commits: Commit[]; rows: GraphRow[]; branches: Branch[]; currentBranch: string; head: string; remotes: Remote[];
  selectedHash: string | null;
  selectedFiles: Set<string>; fileAnchor: string | null;
  selectedCommits: Set<string>; commitAnchor: string | null;
}
export type KeyScope = 'changes' | 'log' | 'message' | 'global';
/** `app.addMessageAction` argument. */
export interface MessageAction { id: string; title: string; icon: string; run(): unknown }
/** `app.addChangesGroup` argument. */
export interface ChangesGroup { id: string; title: string; order?: 'first' | 'last'; match(change: Change): boolean; checkable?: boolean }
/** Favorite ref names, stored by the feature that provides `app.branchFavorites`. */
export interface BranchFavorites { get(): Promise<string[]>; set(refname: string, on: boolean): Promise<string[]> }

/** Everything `install(app)` and a menu's `ctx.app` reach. Core assembles it over several modules; docs/features.md lists each member. */
export interface App {
  repo: string | null;
  state: State;
  api<T = unknown>(op: string, body?: Record<string, unknown>): Promise<T>;
  refresh(): Promise<void>;
  onRefresh(fn: () => unknown): void;
  run<A extends unknown[]>(fn: (...args: A) => unknown): (...args: A) => void;
  showError(e: unknown): void;
  esc(s: unknown): string;
  contribute: typeof contribute;
  resolve: typeof resolve;
  copy(text: string): Promise<void>;
  open(url: string): unknown;
  settings: { get<T = unknown>(key: string): Promise<T | undefined>; set(key: string, value: unknown): Promise<unknown> };
  openRepo(path: string): void;
  provide(name: string, value: unknown): void;
  use<T = unknown>(name: string): T | undefined;
  bindKey(scope: KeyScope, combo: string, fn: (e: KeyboardEvent) => unknown): void;
  menuKey: typeof menuKey;
  dialog: typeof dialog;
  openMenu: typeof openMenu;
  openMenuById: typeof openMenuById;
  closeMenus: typeof closeMenus;
  addTab: typeof addTab;
  showTab: typeof showTab;
  closeTab: typeof closeTab;
  banner: typeof banner;
  rollback(paths?: string[]): Promise<void>;
  push(): Promise<unknown>;
  focusMessage(): void;
  selectedFiles(): Change[];
  addMessageAction(action: MessageAction): void;
  addChangesGroup(group: ChangesGroup): void;
  getMessage(): string;
  setMessage(text: string): void;
  showDiff(path: string): Promise<void>;
  include(paths: string[]): void;
  commitOnly(paths: string[]): void;
  renderDiff: typeof renderDiff;
  /** Read-only: change it with setDiffView. */
  diffView: DiffView;
  setDiffView(partial: Partial<DiffView>): void;
  diffText(path: string): Promise<string | null>;
  revertChunk: ((path: string, hunk: string, lines: [number, number]) => unknown) | null;
  tokenize: ((path: string, lines: string[]) => TextRange[][]) | null;
  selectCommit(hash: string): Promise<void>;
  selectedCommits(): Commit[];
  showChanges: typeof showChanges;
  checkout(name: string, remote?: boolean, create?: boolean): Promise<void>;
  branchPopupRefs(): Promise<{ recent: string[]; tags: string[] }>;
  checkoutRevision: ((ref?: string) => unknown) | null;
  branchFavorites: BranchFavorites | null;
}

const params = new URLSearchParams(location.search);
export const repo = params.get('repo');
const token = params.get('token')!; // main.ts and the tests always load the page with ?token
// The ids are in index.html; the caller names the element type.
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const kindClass = (k: string) => `k-${k === '?' ? 'U' : k}`;

export const state: State = {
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

export async function api<T = unknown>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`/api/${op}`, { method: 'POST', headers: { 'x-token': token, 'content-type': 'application/json' }, body: JSON.stringify({ repo, ...body }) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || res.statusText);
  return json;
}

export function showError(e: unknown) {
  $('errorText').textContent = (e as Error | null)?.message ?? String(e); // a non-Error reads undefined, as before
  $('errorBar').hidden = false;
}
// Every user action goes through run() so a failure always reaches the error bar.
export const run = <A extends unknown[]>(fn: (...args: A) => unknown) => (...args: A) => { Promise.resolve().then(() => fn(...args)).catch(showError); };

const hooks: (() => unknown)[] = [];
// fn runs after every refresh has loaded status, branches and log into state.
export const onRefresh = (fn: () => unknown) => { hooks.push(fn); };

export async function refresh() {
  const [changes, br, commits] = await Promise.all([api<Change[]>('status'), api<{ branches: Branch[]; current: string; head: string; remotes: Remote[] }>('branches'), api<Commit[]>('log', { ref: state.logRef })]);
  Object.assign(state, { changes, branches: br.branches, currentBranch: br.current, head: br.head, remotes: br.remotes, commits, rows: layout(commits) });
  await Promise.all(hooks.map((h) => h()));
}

// List selection: ⌘-click toggles key, ⇧-click selects order from anchor to key, a plain click selects key alone. Returns the new anchor.
export function pick(set: Set<string>, key: string, e: MouseEvent, order: string[], anchor: string | null) {
  if (e.shiftKey && anchor !== null && order.includes(anchor)) {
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
export const plainClick = (e: MouseEvent) => !e.metaKey && !e.shiftKey;

export const branchNamed = (name: string) => state.branches.find((b) => b.name === name);

// The object menu items see as ctx.app and features receive in install(app). Each area module adds its own part.
// docs/features.md lists every member.
const services = new Map<string, { value: unknown; by: string }>(); // name -> { value, by: feature }

export const app = {
  repo, state, api, refresh, onRefresh, run, showError, esc, contribute, resolve,
  copy: (text) => navigator.clipboard.writeText(text),
  open: (url) => window.open(url),
  // Global settings, shared by every repo and window, kept by the server in its stateDir.
  settings: {
    get: async <T>(key: string) => (await api<{ value: T | undefined }>('settingsGet', { key })).value,
    set: (key, value) => api('settingsSet', { key, value }),
  },
  // main.ts sees the navigation and records the repo as this window's and in Open Recent.
  openRepo: (path) => { location.search = String(new URLSearchParams({ repo: path, token })); },
  // One feature calls another through a named service. use() runs at call time: features install in name order.
  provide(name, value) {
    const by = featureOf();
    if (services.has(name)) throw new Error(`service ${name} provided twice: ${services.get(name)!.by} and ${by}`);
    services.set(name, { value, by });
  },
  use: <T>(name: string) => services.get(name)?.value as T | undefined, // the provider and its callers agree on the service's type
} satisfies Partial<App> as App; // the area modules Object.assign the other members when they load, before any feature or menu runs

export const ctx = <E extends object = Record<never, never>>(extra?: E): BaseCtx & E => ({
  app, branches: state.branches, current: state.currentBranch, headHash: state.head, remotes: state.remotes, commits: state.commits,
  upstream: branchNamed(state.currentBranch)?.upstream ?? '', ...(extra as E), // spreading undefined adds nothing
});

// Runs the enabled item of MENUS[menuId] that shows these keys, so a shortcut and its menu item stay one action.
// shortcut: extra may lack fields the menu's items read (log ←/→ passes no selectedCommits), and such an item throws; pass the full ctx if that bites.
export function menuKey<M extends MenuId>(menuId: M, keys: string, extra: Partial<MenuExtras[M]>) {
  const it = resolve(MENUS[menuId], ctx(extra as MenuExtras[M])).find((i): i is ResolvedItem => i !== '-' && i.keys === keys && i.enabled);
  return it?.run!(); // an item without run throws, as before
}

// ---------- keymap ----------

const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const SCOPES: Record<string, string> = { changes: '#changeTree', log: '#logScroll', message: '#message' };
const keymap: Record<KeyScope, Map<string, (e: KeyboardEvent) => unknown>> = { changes: new Map(), log: new Map(), message: new Map(), global: new Map() };
const normCombo = (combo: string) => { const parts = combo.split('+'), code = parts.pop(); return [...MODS.filter((m) => parts.includes(m)), code].join('+'); };

// combo is modifiers plus a KeyboardEvent.code: 'Meta+KeyD', 'Alt+Meta+KeyA', 'Backspace', 'Shift+F7'. Codes, not keys, because ⌥ changes e.key.
// A scoped binding fires while focus is inside that list and wins over global. Binding a combo again replaces it.
export function bindKey(scope: KeyScope, combo: string, fn: (e: KeyboardEvent) => unknown) {
  if (!keymap[scope]) throw new Error(`unknown key scope: ${scope}`);
  keymap[scope].set(normCombo(combo), fn);
}

document.addEventListener('keydown', (e) => {
  if (!repo) return;
  // The casts hold: MODS lowercased plus Key are KeyboardEvent flags, a key event targets an element, and SCOPES keys are scopes.
  const combo = [...MODS.filter((m) => e[`${m.toLowerCase()}Key` as 'metaKey']), e.code].join('+');
  const scope = Object.keys(SCOPES).find((s) => (e.target as Element).closest?.(SCOPES[s]));
  const fn = (scope && keymap[scope as KeyScope].get(combo)) ?? keymap.global.get(combo);
  if (!fn) return;
  e.preventDefault();
  run(fn)(e);
});

Object.assign(app, { bindKey, menuKey });
