// WebStorm 2024.3 menus (ChangesViewPopupMenu, Vcs.Log.ContextMenu, Git.Branch, Vcs.Log.ChangesBrowser.Popup, Git.MainMenu) as data.
// Pure: every effect goes through ctx.app, so this module loads in node for tests.
//
// Item = '-' | (ctx) => Item[] (inline dynamic group) | { label, keys?, visible?, enabled?, items?, run? }
// ctx = { app, files, commit, branch, current, headHash, branches, upstream, remotes, commits, selectedCommits, showFile }

const value = (v, ctx, d) => (typeof v === 'function' ? v(ctx) : v ?? d);

// Visible items with labels evaluated; separators collapsed (no leading, trailing or double).
// Resolving an already resolved list is a no-op, so a submenu may carry its own ctx.
export function resolve(items, ctx) {
  const out = [];
  for (const it of items.flatMap((i) => (typeof i === 'function' ? i(ctx) : [i]))) {
    if (it === '-') { if (out.length && out.at(-1) !== '-') out.push('-'); continue; }
    if (it.visible && !it.visible(ctx)) continue;
    out.push({
      label: value(it.label, ctx),
      keys: it.keys,
      enabled: value(it.enabled, ctx, true),
      items: it.items && resolve(value(it.items, ctx), ctx),
      run: it.run && (() => it.run(ctx)),
    });
  }
  if (out.at(-1) === '-') out.pop();
  return out;
}

// 'origin/feat/x' -> ['origin', 'feat/x']; the longest remote name wins because names may contain '/'.
export function splitRemote(name, remotes) {
  const r = remotes.map((x) => x.name).filter((n) => name.startsWith(`${n}/`)).sort((a, b) => b.length - a.length)[0];
  return r ? { remote: r, branch: name.slice(r.length + 1) } : {};
}

export function githubUrl(remotes) {
  for (const { url } of remotes) {
    const m = url.match(/(?:^|[@/])github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
    if (m) return `https://github.com/${m[1]}/${m[2]}`;
  }
}

// shortcut: walks only the loaded log (≤1000 rows, maybe ref-filtered), so a HEAD outside it reads as unreachable; ask `git merge-base --is-ancestor` if that bites.
export function reachable(commits, from, to) {
  const byHash = new Map(commits.map((c) => [c.hash, c]));
  const seen = new Set(), stack = [from];
  while (stack.length) {
    const h = stack.pop();
    if (h === to) return true;
    if (seen.has(h) || !byHash.has(h)) continue;
    seen.add(h);
    stack.push(...byHash.get(h).parents);
  }
  return false;
}

const q = (s) => `'${s}'`;
const pathsOf = (files) => files.map((f) => f.path);
const tracked = (ctx) => ctx.files.filter((f) => f.kind !== '?');
const unversioned = (ctx) => ctx.files.filter((f) => f.kind === '?');
const onDisk = (ctx) => ctx.files.filter((f) => f.kind !== 'D');

// Run a server op, then refresh even on failure: a conflicting merge or rebase still changed the repo.
const op = (name, body = () => ({})) => async (ctx) => {
  try { await ctx.app.api(name, body(ctx)); } finally { await ctx.app.refresh(); }
};

const newBranch = (start) => async (ctx) => {
  const v = await ctx.app.dialog({
    title: 'Create New Branch',
    fields: [{ name: 'name', type: 'text', label: 'New branch name:', value: '' }, { name: 'checkout', type: 'checkbox', label: 'Checkout branch', value: true }],
    ok: 'Create',
  });
  if (v) await op('branch', () => ({ name: v.name.trim(), start: start(ctx), checkout: v.checkout }))(ctx);
};

const newTag = (hash) => async (ctx) => {
  const v = await ctx.app.dialog({ title: 'Create New Tag', fields: [{ name: 'name', type: 'text', label: 'New tag name:', value: '' }], ok: 'Create' });
  if (v) await op('tag', () => ({ name: v.name.trim(), hash: hash(ctx) }))(ctx);
};

const RESET_MODES = [
  { value: 'soft', label: 'Soft', hint: "Files won't change, differences will be staged for commit." },
  { value: 'mixed', label: 'Mixed', hint: "Files won't change, differences won't be staged." },
  { value: 'hard', label: 'Hard', hint: 'Files will be reverted to the state of the selected commit. Warning: any local changes will be lost.' },
  { value: 'keep', label: 'Keep', hint: 'Files will be reverted to the state of the selected commit, but local changes will be kept intact.' },
];

const isHead = (ctx) => ctx.commit.hash === ctx.headHash;
const at = (ctx) => ctx.branches.filter((b) => b.name !== ctx.current && ctx.commit.refs.includes(b.name));
const child = (ctx) => ctx.commits.findLast((c) => c.parents.includes(ctx.commit.hash));

const other = (ctx) => ctx.branch.name !== ctx.current;
const local = (ctx) => !ctx.branch.remote;
// Detached HEAD has no current branch, so items that name it are hidden.
const otherOnBranch = (ctx) => other(ctx) && !!ctx.current;

const change = [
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
  { label: 'Copy as Patch to Clipboard', run: async (ctx) => ctx.app.copy((await ctx.app.api('patch', { paths: pathsOf(ctx.files) })).patch) },
  '-',
  { label: 'Refresh', run: (ctx) => ctx.app.refresh() },
];

const branch = [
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
      const v = await ctx.app.dialog({ title: `Rename Branch ${ctx.branch.name}`, fields: [{ name: 'name', type: 'text', label: 'New branch name:', value: ctx.branch.name }], ok: 'Rename' });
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

const commit = [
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
      const v = await ctx.app.dialog({ title: 'Git Reset', fields: [{ name: 'mode', type: 'radio', options: RESET_MODES, value: 'mixed' }], ok: 'Reset' });
      if (v) await op('reset', () => ({ hash: ctx.commit.hash, mode: v.mode }))(ctx);
    },
  },
  { label: 'Revert Commit', run: op('revert', (ctx) => ({ hash: ctx.commit.hash })) },
  { label: 'Undo Commit…', enabled: (ctx) => isHead(ctx) && ctx.commit.parents.length > 0, run: op('undoCommit') },
  '-',
  {
    label: 'Edit Commit Message…', enabled: isHead,
    run: async (ctx) => {
      const v = await ctx.app.dialog({ title: 'Edit Commit Message', fields: [{ name: 'message', type: 'textarea', value: await ctx.app.api('headMessage') }], ok: 'OK' });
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
  { label: 'Go to Child Commit', keys: '←', enabled: (ctx) => !!child(ctx), run: (ctx) => ctx.app.selectCommit(child(ctx).hash) },
  { label: 'Go to Parent Commit', keys: '→', enabled: (ctx) => ctx.commit.parents.length > 0, run: (ctx) => ctx.app.selectCommit(ctx.commit.parents[0]) },
  '-',
  { label: 'Open on GitHub', visible: (ctx) => !!githubUrl(ctx.remotes), run: (ctx) => ctx.app.open(`${githubUrl(ctx.remotes)}/commit/${ctx.commit.hash}`) },
];

// Right-click on files in the commit details or any other changes browser.
const changesBrowser = [
  { label: 'Show Diff', keys: '⌘D', run: (ctx) => ctx.showFile(ctx.files[0]) },
];

// The toolbar Git button.
const main = [
  { label: 'Commit…', keys: '⌘K', run: (ctx) => ctx.app.focusMessage() },
  { label: 'Push…', keys: '⌘⇧K', run: (ctx) => ctx.app.push() },
  { label: 'Update Project', keys: '⌘T', run: op('pull') },
  { label: 'Fetch', run: op('fetch') },
  '-',
  // Git.Branches: the toolbar's branch popup. run() is deferred, so the menu's own click has finished and cannot close it.
  { label: 'Branches…', run: () => document.getElementById('branchBtn').click() },
  { label: 'New Branch…', enabled: (ctx) => !!ctx.headHash, run: newBranch(() => 'HEAD') },
  { label: 'New Tag…', enabled: (ctx) => !!ctx.headHash, run: newTag((ctx) => ctx.headHash) },
];

export const MENUS = { change, commit, branch, changesBrowser, main };

// The feature being installed; app.js sets it around each install(app). Replace and provide are install-time calls.
export const installing = { name: 'core' };
export const featureOf = () => installing.name;

const replaced = new Map(); // 'menuId\0label' -> feature that replaced it

// IntelliJ add-to-group: insert items into MENUS[menuId] at position { anchor: 'first'|'last'|'before'|'after'|'replace', relativeTo: label }.
// relativeTo matches a plain-string label. When it matches nothing the items go last, a warning fires, and the result is false.
// 'replace' puts the items in place of that item; replacing one label twice throws, naming both features.
export function contribute(menuId, items, { anchor = 'last', relativeTo } = {}) {
  const menu = MENUS[menuId];
  if (!menu) throw new Error(`unknown menu: ${menuId}`);
  if (anchor === 'first') { menu.unshift(...items); return true; }
  if (anchor === 'last') { menu.push(...items); return true; }
  if (anchor === 'replace') {
    const key = `${menuId}\0${relativeTo}`, by = featureOf();
    if (replaced.has(key)) throw new Error(`${menuId} item '${relativeTo}' replaced twice: ${replaced.get(key)} and ${by}`);
    replaced.set(key, by);
  }
  const at = menu.findIndex((it) => it.label === relativeTo);
  if (at < 0) {
    console.warn(`contribute: no item '${relativeTo}' in menu ${menuId}; added last`);
    menu.push(...items);
    return false;
  }
  menu.splice(at + (anchor === 'after'), anchor === 'replace' ? 1 : 0, ...items);
  return true;
}
