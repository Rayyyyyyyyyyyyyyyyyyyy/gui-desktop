// WebStorm 2024.3 menus (ChangesViewPopupMenu, Vcs.Log.ContextMenu, Git.Branch, Vcs.Log.ChangesBrowser.Popup, Git.MainMenu) as data.
// Pure: every effect goes through ctx.app, so this module loads in node for tests.
//
// Item = '-' | (ctx) => Item[] (inline dynamic group) | { label, keys?, visible?, enabled?, items?, run? }
// ctx = { app, files, commit, branch, current, headHash, branches, upstream, remotes, commits, selectedCommits, showFile }

import type { App, BranchFavorites } from './core.ts';
import type { Change, Commit, Branch, Remote } from '../git.ts';

/** Every menu's ctx has these. */
export interface BaseCtx { app: App; branches: Branch[]; current: string; headHash: string; remotes: Remote[]; commits: Commit[]; upstream: string }
/** The extra ctx each menu adds (docs/features.md, menu table). */
export interface MenuExtras {
  main: Record<never, never>;
  change: { files: Change[]; group?: string };
  commit: { commit: Commit; selectedCommits: Commit[] };
  branch: { branch: Branch };
  tag: { tag: string };
  changesBrowser: { commit?: Pick<Commit, 'hash' | 'parents'>; files: Change[]; showFile(file: Change): unknown };
}
export type MenuId = keyof MenuExtras;
export type MenuCtx<M extends MenuId = MenuId> = BaseCtx & MenuExtras[M];
/** A menu entry before resolve(). A resolved item is one too, so a submenu may carry its own ctx. */
export interface MenuItemSpec<C> {
  label: string | ((ctx: C) => string);
  keys?: string;
  visible?(ctx: C): boolean;
  enabled?: boolean | ((ctx: C) => boolean);
  items?: MenuItem<C>[] | ((ctx: C) => MenuItem<C>[]);
  run?(ctx: C): unknown;
}
/** '-' is a separator; a function is an inline dynamic group. */
export type MenuItem<C = MenuCtx> = '-' | MenuItemSpec<C> | ((ctx: C) => ('-' | MenuItemSpec<C>)[]);
/** What resolve() returns and openMenu() shows. */
export interface ResolvedItem { label: string; keys?: string; enabled: boolean; items?: Resolved[]; run?: () => unknown }
export type Resolved = '-' | ResolvedItem;
/** contribute()'s position, like IntelliJ add-to-group. */
export interface MenuPosition { anchor?: 'first' | 'last' | 'before' | 'after' | 'replace'; relativeTo?: string }

// The cast holds: T is a label, a flag or an item list, never a function, and each call gives v or d.
const value = <T, C>(v: T | ((ctx: C) => T) | undefined, ctx: C, d?: T) => (typeof v === 'function' ? (v as (ctx: C) => T)(ctx) : (v ?? d) as T);

// Visible items with labels evaluated; separators collapsed (no leading, trailing or double).
// Resolving an already resolved list is a no-op, so a submenu may carry its own ctx.
export function resolve<C>(items: MenuItem<C>[], ctx: C): Resolved[] {
  const out: Resolved[] = [];
  for (const it of items.flatMap((i) => (typeof i === 'function' ? i(ctx) : [i]))) {
    if (it === '-') { if (out.length && out.at(-1) !== '-') out.push('-'); continue; }
    if (it.visible && !it.visible(ctx)) continue;
    out.push({
      label: value(it.label, ctx),
      keys: it.keys,
      enabled: value(it.enabled, ctx, true),
      items: it.items && resolve(value(it.items, ctx), ctx),
      run: it.run && (() => it.run!(ctx)), // checked just before
    });
  }
  if (out.at(-1) === '-') out.pop();
  return out;
}

// 'origin/feat/x' -> ['origin', 'feat/x']; the longest remote name wins because names may contain '/'.
export function splitRemote(name: string, remotes: Remote[]): { remote?: string; branch?: string } {
  const r = remotes.map((x) => x.name).filter((n) => name.startsWith(`${n}/`)).sort((a, b) => b.length - a.length)[0];
  return r ? { remote: r, branch: name.slice(r.length + 1) } : {};
}

export function githubUrl(remotes: Pick<Remote, 'url'>[]) {
  for (const { url } of remotes) {
    const m = url.match(/(?:^|[@/])github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
    if (m) return `https://github.com/${m[1]}/${m[2]}`;
  }
}

// shortcut: walks only the loaded log (≤1000 rows, maybe ref-filtered), so a HEAD outside it reads as unreachable; ask `git merge-base --is-ancestor` if that bites.
export function reachable(commits: Pick<Commit, 'hash' | 'parents'>[], from: string, to: string) {
  const byHash = new Map(commits.map((c) => [c.hash, c]));
  const seen = new Set<string>(), stack = [from];
  while (stack.length) {
    const h = stack.pop()!; // stack is not empty
    if (h === to) return true;
    if (seen.has(h) || !byHash.has(h)) continue;
    seen.add(h);
    stack.push(...byHash.get(h)!.parents); // has(h) checked above
  }
  return false;
}

const q = (s: string) => `'${s}'`;
const pathsOf = (files: Change[]) => files.map((f) => f.path);
type ChangeCtx = MenuCtx<'change'>;
type CommitCtx = MenuCtx<'commit'>;
type BranchCtx = MenuCtx<'branch'>;
const tracked = (ctx: ChangeCtx) => ctx.files.filter((f) => f.kind !== '?');
const unversioned = (ctx: ChangeCtx) => ctx.files.filter((f) => f.kind === '?');
const onDisk = (ctx: ChangeCtx) => ctx.files.filter((f) => f.kind !== 'D');

// Run a server op, then refresh even on failure: a conflicting merge or rebase still changed the repo.
const op = <C extends BaseCtx>(name: string, body: (ctx: C) => Record<string, unknown> = () => ({})) => async (ctx: C) => {
  try { await ctx.app.api(name, body(ctx)); } finally { await ctx.app.refresh(); }
};

const newBranch = <C extends BaseCtx>(start: (ctx: C) => string) => async (ctx: C) => {
  const v = await ctx.app.dialog<{ name: string; checkout: boolean }>({
    title: 'Create New Branch',
    fields: [{ name: 'name', type: 'text', label: 'New branch name:', value: '' }, { name: 'checkout', type: 'checkbox', label: 'Checkout branch', value: true }],
    ok: 'Create',
  });
  if (v) await op('branch', () => ({ name: v.name.trim(), start: start(ctx), checkout: v.checkout }))(ctx);
};

const newTag = <C extends BaseCtx>(hash: (ctx: C) => string) => async (ctx: C) => {
  const v = await ctx.app.dialog<{ name: string }>({ title: 'Create New Tag', fields: [{ name: 'name', type: 'text', label: 'New tag name:', value: '' }], ok: 'Create' });
  if (v) await op('tag', () => ({ name: v.name.trim(), hash: hash(ctx) }))(ctx);
};

const RESET_MODES = [
  { value: 'soft', label: 'Soft', hint: "Files won't change, differences will be staged for commit." },
  { value: 'mixed', label: 'Mixed', hint: "Files won't change, differences won't be staged." },
  { value: 'hard', label: 'Hard', hint: 'Files will be reverted to the state of the selected commit. Warning: any local changes will be lost.' },
  { value: 'keep', label: 'Keep', hint: 'Files will be reverted to the state of the selected commit, but local changes will be kept intact.' },
];

const isHead = (ctx: CommitCtx) => ctx.commit.hash === ctx.headHash;
const at = (ctx: CommitCtx) => ctx.branches.filter((b) => b.name !== ctx.current && ctx.commit.refs.includes(b.name));
const child = (ctx: CommitCtx) => ctx.commits.findLast((c) => c.parents.includes(ctx.commit.hash));

const other = (ctx: BranchCtx) => ctx.branch.name !== ctx.current;
const local = (ctx: BranchCtx) => !ctx.branch.remote;
// Detached HEAD has no current branch, so items that name it are hidden.
const otherOnBranch = (ctx: BranchCtx) => other(ctx) && !!ctx.current;

const change: MenuItem<ChangeCtx>[] = [
  { label: 'Commit File…', run: (ctx) => ctx.app.commitOnly(pathsOf(ctx.files)) },
  { label: 'Rollback…', keys: '⌥⌘Z', enabled: (ctx) => tracked(ctx).length > 0, run: (ctx) => ctx.app.rollback(pathsOf(tracked(ctx))) },
  { label: 'Show Diff', keys: '⌘D', run: (ctx) => ctx.app.showDiff(ctx.files[0].path) },
  { label: 'Jump to Source', keys: '⌘↓', enabled: (ctx) => onDisk(ctx).length > 0, run: (ctx) => ctx.app.api('openInIde', { paths: pathsOf(onDisk(ctx)) }) },
  '-',
  {
    label: 'Delete', keys: '⌫', enabled: (ctx) => onDisk(ctx).length > 0,
    run: async (ctx) => {
      const ps = pathsOf(onDisk(ctx));
      const ok = await ctx.app.dialog({ title: `Delete ${ps.length} file${ps.length > 1 ? 's' : ''}?`, message: `They move to the Trash.\n\n${ps.join('\n')}`, ok: 'Delete' });
      if (ok) await op('trash', () => ({ paths: ps }))(ctx);
    },
  },
  {
    label: 'Add to VCS', keys: '⌥⌘A', enabled: (ctx) => unversioned(ctx).length > 0,
    run: async (ctx) => {
      const ps = pathsOf(unversioned(ctx));
      await ctx.app.api('addIntent', { paths: ps });
      ctx.app.include(ps);
      await ctx.app.refresh();
    },
  },
  { label: 'Add to .gitignore', enabled: (ctx) => unversioned(ctx).length > 0, run: op('ignore', (ctx) => ({ paths: pathsOf(unversioned(ctx)) })) },
  '-',
  { label: 'Copy as Patch to Clipboard', run: async (ctx) => ctx.app.copy((await ctx.app.api<{ patch: string }>('patch', { paths: pathsOf(ctx.files) })).patch) },
  '-',
  { label: 'Refresh', run: (ctx) => ctx.app.refresh() },
];

const branch: MenuItem<BranchCtx>[] = [
  { label: 'Checkout', visible: other, run: (ctx) => ctx.app.checkout(ctx.branch.name, ctx.branch.remote) },
  { label: (ctx) => `New Branch from ${q(ctx.branch.name)}…`, run: newBranch((ctx) => ctx.branch.name) },
  { label: (ctx) => `Checkout and Rebase onto ${q(ctx.current)}`, visible: (ctx) => local(ctx) && otherOnBranch(ctx), run: op('rebase', (ctx) => ({ onto: ctx.current, branch: ctx.branch.name })) },
  '-',
  { label: (ctx) => `Rebase ${q(ctx.current)} onto ${q(ctx.branch.name)}`, visible: otherOnBranch, run: op('rebase', (ctx) => ({ onto: ctx.branch.name })) },
  { label: (ctx) => `Merge ${q(ctx.branch.name)} into ${q(ctx.current)}`, visible: otherOnBranch, run: op('merge', (ctx) => ({ name: ctx.branch.name })) },
  '-',
  { label: 'Update', visible: (ctx) => local(ctx) && !!ctx.branch.upstream, run: op('updateBranch', (ctx) => ({ name: ctx.branch.name, ...splitRemote(ctx.branch.upstream, ctx.remotes) })) },
  { label: 'Push…', visible: local, run: op('pushBranch', (ctx) => ({ name: ctx.branch.name, ...splitRemote(ctx.branch.upstream, ctx.remotes) })) },
  { label: (ctx) => `Pull into ${q(ctx.current)} Using Rebase`, visible: (ctx) => ctx.branch.remote && !!ctx.current, run: op('pullFrom', (ctx) => ({ ...splitRemote(ctx.branch.name, ctx.remotes), rebase: true })) },
  { label: (ctx) => `Pull into ${q(ctx.current)} Using Merge`, visible: (ctx) => ctx.branch.remote && !!ctx.current, run: op('pullFrom', (ctx) => ({ ...splitRemote(ctx.branch.name, ctx.remotes), rebase: false })) },
  '-',
  {
    label: 'Rename…', visible: local,
    run: async (ctx) => {
      const v = await ctx.app.dialog<{ name: string }>({ title: `Rename Branch ${ctx.branch.name}`, fields: [{ name: 'name', type: 'text', label: 'New branch name:', value: ctx.branch.name }], ok: 'Rename' });
      if (v) await op('renameBranch', () => ({ name: ctx.branch.name, newName: v.name.trim() }))(ctx);
    },
  },
  {
    label: 'Delete', visible: other,
    run: async (ctx) => {
      const { name, remote } = ctx.branch;
      if (!await ctx.app.dialog({ title: `Delete branch ${q(name)}?`, message: remote ? 'The branch is deleted on the remote.' : '', ok: 'Delete' })) return;
      await op('deleteBranch', () => (remote ? splitRemote(name, ctx.remotes) : { name }))(ctx);
    },
  },
];

const commit: MenuItem<CommitCtx>[] = [
  { label: 'Copy Revision Number', run: (ctx) => ctx.app.copy(ctx.commit.hash) },
  { label: 'Cherry-Pick', enabled: (ctx) => !isHead(ctx), run: op('cherryPick', (ctx) => ({ hash: ctx.commit.hash })) },
  '-',
  {
    label: 'Checkout',
    items: (ctx) => [
      ...at(ctx).filter((b) => !b.remote).map((b) => ({ label: b.name, run: () => ctx.app.checkout(b.name) })),
      { label: `Checkout Revision ${q(ctx.commit.hash.slice(0, 8))}`, run: op('detach', () => ({ hash: ctx.commit.hash })) },
    ],
  },
  '-',
  {
    label: 'Reset Current Branch to Here…',
    run: async (ctx) => {
      const v = await ctx.app.dialog<{ mode: string }>({ title: 'Git Reset', fields: [{ name: 'mode', type: 'radio', options: RESET_MODES, value: 'mixed' }], ok: 'Reset' });
      if (v) await op('reset', () => ({ hash: ctx.commit.hash, mode: v.mode }))(ctx);
    },
  },
  { label: 'Revert Commit', run: op('revert', (ctx) => ({ hash: ctx.commit.hash })) },
  { label: 'Undo Commit…', enabled: (ctx) => isHead(ctx) && ctx.commit.parents.length > 0, run: op('undoCommit') },
  '-',
  {
    label: 'Edit Commit Message…', enabled: isHead,
    run: async (ctx) => {
      const v = await ctx.app.dialog<{ message: string }>({ title: 'Edit Commit Message', fields: [{ name: 'message', type: 'textarea', value: await ctx.app.api<string>('headMessage') }], ok: 'OK' });
      if (v) await op('reword', () => ({ message: v.message }))(ctx);
    },
  },
  {
    label: 'Push All up to Here…', enabled: (ctx) => !!ctx.upstream && reachable(ctx.commits, ctx.headHash, ctx.commit.hash),
    run: op('pushTo', (ctx) => ({ hash: ctx.commit.hash, ...splitRemote(ctx.upstream, ctx.remotes) })),
  },
  '-',
  (ctx) => at(ctx).map((b) => ({ label: `Branch ${q(b.name)}`, items: resolve(branch, { ...ctx, branch: b }) })),
  { label: 'New Branch…', run: newBranch((ctx) => ctx.commit.hash) },
  { label: 'New Tag…', run: newTag((ctx) => ctx.commit.hash) },
  '-',
  { label: 'Go to Child Commit', keys: '←', enabled: (ctx) => !!child(ctx), run: (ctx) => ctx.app.selectCommit(child(ctx)!.hash) }, // enabled only with a child
  { label: 'Go to Parent Commit', keys: '→', enabled: (ctx) => ctx.commit.parents.length > 0, run: (ctx) => ctx.app.selectCommit(ctx.commit.parents[0]) },
  '-',
  { label: 'Open on GitHub', visible: (ctx) => !!githubUrl(ctx.remotes), run: (ctx) => ctx.app.open(`${githubUrl(ctx.remotes)}/commit/${ctx.commit.hash}`) },
];

// Right-click on files in the commit details or any other changes browser.
const changesBrowser: MenuItem<MenuCtx<'changesBrowser'>>[] = [
  { label: 'Show Diff', keys: '⌘D', run: (ctx) => ctx.showFile(ctx.files[0]) },
];

// The toolbar Git button.
const main: MenuItem<MenuCtx<'main'>>[] = [
  { label: 'Commit…', keys: '⌘K', run: (ctx) => ctx.app.focusMessage() },
  { label: 'Push…', keys: '⌘⇧K', run: (ctx) => ctx.app.push() },
  { label: 'Update Project', keys: '⌘T', run: op('pull') },
  { label: 'Fetch', run: op('fetch') },
  '-',
  // Git.Branches: the toolbar's branch popup. run() is deferred, so the menu's own click has finished and cannot close it.
  { label: 'Branches…', run: () => document.getElementById('branchBtn')!.click() },
  { label: 'New Branch…', enabled: (ctx) => !!ctx.headHash, run: newBranch(() => 'HEAD') },
  { label: 'New Tag…', enabled: (ctx) => !!ctx.headHash, run: newTag((ctx) => ctx.headHash) },
];

// A tag row of the branches popup. Core puts Checkout and New Branch from '<tag>'… above these items (branches.ts tagMenu).
const tag: MenuItem<MenuCtx<'tag'>>[] = [];

export const MENUS: { [M in MenuId]: MenuItem<MenuCtx<M>>[] } = { change, commit, branch, changesBrowser, main, tag };

// The feature being installed; app.ts sets it around each install(app). Replace and provide are install-time calls.
export const installing = { name: 'core' };
export const featureOf = () => installing.name;

const replaced = new Map<string, string>(); // 'menuId\0label' -> feature that replaced it

// IntelliJ add-to-group: insert items into MENUS[menuId] at position { anchor: 'first'|'last'|'before'|'after'|'replace', relativeTo: label }.
// relativeTo matches a plain-string label. When it matches nothing the items go last, a warning fires, and the result is false.
// 'replace' puts the items in place of that item; replacing one label twice throws, naming both features.
export function contribute<M extends MenuId>(menuId: M, items: MenuItem<MenuCtx<M>>[], { anchor = 'last', relativeTo }: MenuPosition = {}) {
  const menu = MENUS[menuId];
  if (!menu) throw new Error(`unknown menu: ${menuId}`);
  if (anchor === 'first') { menu.unshift(...items); return true; }
  if (anchor === 'last') { menu.push(...items); return true; }
  if (anchor === 'replace') {
    const key = `${menuId}\0${relativeTo}`, by = featureOf();
    if (replaced.has(key)) throw new Error(`${menuId} item '${relativeTo}' replaced twice: ${replaced.get(key)} and ${by}`);
    replaced.set(key, by);
  }
  const at = menu.findIndex((it) => (it as { label?: unknown }).label === relativeTo); // '-' and a group read undefined, as before
  if (at < 0) {
    console.warn(`contribute: no item '${relativeTo}' in menu ${menuId}; added last`);
    menu.push(...items);
    return false;
  }
  menu.splice(at + Number(anchor === 'after'), anchor === 'replace' ? 1 : 0, ...items);
  return true;
}
