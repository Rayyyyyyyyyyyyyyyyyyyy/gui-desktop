# Building a feature

A feature is one folder, `features/<name>/`. The server and the page discover it at startup; nothing else lists it. A parity change adds only `features/<name>/**` and `openspec/changes/<name>/**`. Two changes may also edit one core module on purpose: `diff-viewer-parity` edits `public/diff.ts`, and `branches-popup-parity` edits `public/branches.ts`. Any other core edit needs the user's approval first.

Read `docs/spec.md` for the app's rules (security boundary, commit model, WebStorm labels) and `docs/parity.md` for the WebStorm actions still missing.

## Folder

| File | Role | Served to the page |
|---|---|---|
| `server.ts` | `export const ops = { name: async (ctx, body) => result }` | no |
| `client.ts` | `export function install(app)` | yes |
| `style.css` | linked into the page before `install` runs | yes |
| `ui/**` | any other client file: more modules, templates, images | yes |
| `test/*.test.ts` | node:test unit and API tests, run by `npm test` | no |
| `test/*.e2e.ts` | Playwright e2e, run by `npm run e2e` | no |

Every file is optional. A client module that `client.ts` imports goes under `ui/` (`import { x } from './ui/x.ts'`), because only `client.ts`, `style.css` and `ui/**` are served.

## Lifecycle

1. `start()` reads `features/*/` in name order and imports each `server.ts`. An op name already taken, by core or another feature, rejects `start()` with `duplicate op <op>: <first> and <second>`. Prefix op names with the feature (`stashList`, `rebasePlan`).
2. The page fetches `GET /features.json` (`[{ name, client, css }]`), links each `style.css`, imports each `client.ts`, and calls `install(app)` once per feature, in name order. This runs after the core UI is wired and before the first refresh.
3. If a feature fails to import or `install` throws, the error bar shows `Feature <name> failed to load: <message>` and the other features still load.

## Server: `server.ts`

```ts
import type { Ops } from '../../server.ts';

export const ops: Ops = {
  async fooList(ctx, body) { /* validate body, run git, return JSON */ },
};
```

The page calls an op with `app.api('fooList', { ... })`, which sends `POST /api/fooList`. The server checks the token and resolves `body.repo` to the repo's top level, the same as for core ops, and then calls the op with `(ctx, body)`. Return any JSON value, or `{}` when there is nothing to return.

`ctx`:

| Member | What it does |
|---|---|
| `cwd` | Absolute repo top level for this request |
| `git(args, opts?)` | Runs `git` in `cwd` and resolves to stdout. `opts`: `{ ok: [0], input, env }`. `env` is merged over the app's git env (`GIT_TERMINAL_PROMPT=0`, `GIT_LITERAL_PATHSPECS=1`). A non-`ok` exit rejects with git's stderr, and the API answers 400 with `{ error }` |
| `exec(cmd, args, opts?)` | The same for any program |
| `fail(msg)` | Throws, and the API answers 400 with `{ error: msg }` |
| `ref(r)` | Returns `r`, or fails `invalid ref: r` when it is not a non-empty string or starts with `-` |
| `hash(h)` | Returns `h`, or fails `invalid hash: h` unless it matches `/^[0-9a-f]{4,64}$/` |
| `relPath(p)` | Returns `p`, or fails `invalid path: p` when it is absolute or leaves the repo |
| `paths(ps)` | `relPath` over an array; fails `paths must be an array` |
| `message(m)` | Returns `m`, or fails `commit message is empty` |
| `worktreeDiff(path)` | Diff of the working-tree file against HEAD: `{ header, hunks: string[], binary }` |
| `remote(name)` | Async. Returns the name if it is a remote configured in the repo, else fails `unknown remote: <name>`. Use it for every op that pushes, pulls or fetches: `ref()` alone lets a URL or path through |
| `splitDiff(text)` | Splits `git diff` output of one file into `{ header, hunks, binary }` |

Rules:

- Validate every body field with these validators before it reaches git. Put paths after `--`. Never build a shell string.
- Never import `server.ts`. The pure parsers in `git.ts` (`parseStatus`, `parseLog`, `LOG_FORMAT`, `parseBranches`, `BRANCH_FORMAT`, `parseNameStatus`, `splitDiff`, `buildPatch`) may be imported with `import { parseLog, LOG_FORMAT } from '../../git.ts'`.
- A git command that opens an editor must get one through `env`, for example `GIT_SEQUENCE_EDITOR` or `GIT_EDITOR`. There is no terminal.

## Client: `client.ts`

```ts
import type { App } from '../../public/core.ts';

export function install(app: App) {
  app.contribute('main', [{ label: 'Do Foo…', run: (ctx) => doFoo(ctx) }], { anchor: 'after', relativeTo: 'Fetch' });
}
```

Rules:

- `install` only registers things through `app`: menu items, tabs, key bindings, refresh hooks. DOM work goes in the callbacks it registers (`render`, `run`, hooks, handlers). Do not import core modules from `client.ts` or `ui/`: the page serves `public/` at the root, so `../../menu.ts` works in the browser but resolves to a missing file in node. Reach core through `app`, and keep pure helpers in your own `ui/`. `test/menu.test.ts` imports every `client.ts` in node and runs `install` against a stub `app`, so a top-level DOM access or a throwing `install` fails `npm test`.
- `app.state` is read-only. Change state through `app` methods.
- Escape every repo-derived string you put into HTML with `app.esc`.
- Wrap event handlers in `app.run(fn)` so failures reach the error bar. Menu `run` callbacks and `bindKey` handlers are already wrapped.
- Labels, `…` suffixes, shortcuts and order follow WebStorm. `docs/parity.md` gives the exact labels, and `tools/parity.py` counts a label as done once it appears in `features/`.
- Scope CSS under your own class names (`.stash-row`, not `.row`). Reuse the theme variables in `public/style.css`: `--bg`, `--panel`, `--text`, `--dim`, `--line`, `--accent`, `--added`, `--removed`, `--modified`, `--unversioned`. The shared classes are `.dim`, `.pad`, `button.primary`, the `.k-M`/`.k-A`/`.k-D`/`.k-U` kind colors, and `.browser .file`.

### `app` reference

`install(app)` receives the same object that menu items see as `ctx.app`. The proposal and spec call it `api`.

**Data**

| Member | Shape |
|---|---|
| `repo` | Absolute repo path from the URL |
| `state.changes` | `Change[]`: `{ path, kind: 'M' \| 'A' \| 'D' \| 'U' \| '?' }`. `U` is an unmerged (conflicted) file. It gets no hunk checkboxes |
| `state.sel` | `Map<path, { on, excluded: Set<hunk>, lines: Map<hunk, Set<idx>> }>`: commit checkboxes, hunks excluded whole, and the excluded line indexes (body lines after `@@`, from 0) of partly included hunks. Read it with `hunkState` and change it only with the helpers in `public/diffmodel.ts` (`resetFile`, `setHunk`, `setLine`, `prune`). Files in a `checkable: false` group stay `on: false` and are never committed |
| `state.current` | What the diff pane shows: `{ source: 'local' \| 'browser', path, label?, diff }`, or null |
| `state.commits` | The loaded log, at most 1000: `{ hash, parents, author, email, time, refs: string[], subject }[]` |
| `state.logRef` | Branch filter of the log, null for all |
| `state.branches` | `{ name, remote, current, upstream, track }[]` |
| `state.currentBranch`, `state.head`, `state.remotes` | Current branch name ('' when detached), HEAD hash ('' when unborn), `{ name, url }[]` |
| `state.selectedHash` | Commit shown in the details pane |
| `state.selectedFiles`, `state.selectedCommits` | Selection `Set`s of paths and hashes |
| `selectedFiles()` | Selected `Change[]` in tree order |
| `selectedCommits()` | Selected log commits in log order |

**Server and refresh**

| Member | What it does |
|---|---|
| `api(op, body?)` | POSTs a core or feature op for this repo. Resolves to the JSON result. Rejects with `Error(serverMessage)` |
| `refresh()` | Reloads status, branches and log into `state`, re-renders, and runs every `onRefresh` hook |
| `onRefresh(fn)` | `fn()` (may be async) runs after each refresh, with `state` already updated. Refresh runs on ⌘R, window focus and after every action |
| `run(fn)` | Returns a handler that runs `fn(...args)` and sends a rejection to the error bar |
| `showError(e)` | Shows `e.message` in the error bar |
| `esc(s)` | HTML-escapes a string |

**Settings and services**

| Member | What it does |
|---|---|
| `settings.get(key)` | Resolves to the stored value, or undefined. Settings are global, as in WebStorm: shared by every repo and window, and kept across restarts in `settings.json` in the Electron userData folder. Keep per-repo data in `.git/gui-desktop.json` instead |
| `settings.set(key, value)` | Stores a JSON value and resolves when it is on disk. `key` is a string of 1 to 100 characters, and the value is at most 64 KB as JSON; otherwise it rejects. Prefix keys with the feature (`diff.mode`) |
| `provide(name, value)` | Registers a service another feature can call, such as a function. Providing a name twice throws `service <name> provided twice: <first> and <second>` |
| `use(name)` | Returns the provided value, or undefined when no loaded feature provides it. Call it when the user acts, not in `install`: features install in name order, so the provider may not be installed yet |

Core ops are listed in `server.ts`, in `ops` and `SIMPLE`, with their body fields. Examples: `status`, `diff { path }`, `log { ref? }`, `branches`, `commitDetails { hash }`, `commitDiff { hash, path }`, `checkout { name, remote?, create? }`, `branch { name, start, checkout? }`, `tag { name, hash }`, `merge { name }`, `rebase { onto, branch? }`, `reset { hash, mode }`, `patch { paths }`.

**Menus**

| Member | What it does |
|---|---|
| `contribute(menuId, items, position?)` | Inserts items into a menu, like IntelliJ `add-to-group`. `position` is `{ anchor: 'first' \| 'last' \| 'before' \| 'after' \| 'replace', relativeTo?: label }` and defaults to last. `'replace'` puts the items in place of the core item `relativeTo`; a second replace of the same label throws at install, naming both features. When `relativeTo` matches no item, the items go last and a warning prints |
| `resolve(items, ctx)` | Evaluates items for a ctx: drops hidden ones, evaluates labels, collapses separators |
| `openMenu(resolvedItems, x, y)` | Opens a popup menu at viewport coordinates. Use it for your own lists' context menus |
| `openMenuById(menuId, extra, x, y)` | Opens a core menu (table below) with every feature's contributions, for the ctx core builds plus `extra`. Use it when your own list shows the same things as a core list, such as commits or a commit's files. An unknown `menuId` throws |
| `closeMenus()` | Closes every open menu |
| `menuKey(menuId, keys, extra)` | Runs the enabled item of that menu whose `keys` equals `keys`, with `ctx` built from `extra`. Use it so a shortcut and its menu item stay one action |

An item is `'-'`, a function `(ctx) => Item[]` (an inline dynamic group), or:

```js
{ label: 'Text…' | (ctx) => string, keys?: '⌘D', visible?: (ctx) => bool, enabled?: (ctx) => bool, items?: Item[] | (ctx) => Item[], run?: (ctx) => Promise }
```

`items` makes a submenu. Separators collapse after contributions, so a contribution can start or end with `'-'`. `relativeTo` matches plain-string labels only, and position counts even when the anchor item is hidden for the current ctx. The anchors are:

| `menuId` | Where | Extra ctx | Plain-string labels to anchor on |
|---|---|---|---|
| `main` | Toolbar **Git** button (`Git.MainMenu`) | none | Commit…, Push…, Update Project, Fetch, New Branch…, New Tag… |
| `change` | Right-click in the Changes tree (`ChangesViewPopupMenu`) | `files`: the selected `Change[]`, or a whole group. `group`: the id of the clicked row's group (`changes`, `unversioned`, or a feature group) | Commit File…, Rollback…, Show Diff, Jump to Source, Delete, Add to VCS, Add to .gitignore, Copy as Patch to Clipboard, Refresh |
| `commit` | Right-click a log row (`Vcs.Log.ContextMenu`) | `commit`: the clicked log commit. `selectedCommits`: every selected log commit, in log order | Copy Revision Number, Cherry-Pick, Checkout, Reset Current Branch to Here…, Revert Commit, Undo Commit…, Edit Commit Message…, Push All up to Here…, New Branch…, New Tag…, Go to Child Commit, Go to Parent Commit, Open on GitHub |
| `branch` | Branch popup row and log branch tree (`Git.Branch`) | `branch`: `{ name, remote, current, upstream, track }` | Checkout, Update, Push…, Rename…, Delete |
| `tag` | Tag row of the branches popup | `tag`: the tag name | none: Checkout and New Branch from '<tag>'… sit above, and contributions follow a separator |
| `changesBrowser` | Right-click files in commit details or a `showChanges` tab (`Vcs.Log.ChangesBrowser.Popup`) | `commit`: the `commitDetails` result `{ hash, parents, author, email, time, refs, body, files }`, or what `showChanges` was given. `files`: the selected `{ path, kind }[]`. `showFile(file)`: shows that file's diff | Show Diff |

Every ctx also has `app`, `branches`, `current` (current branch name), `headHash`, `remotes`, `commits` (the loaded log, not the selection) and `upstream` (the current branch's upstream). `ctx.commits` keeps that meaning because core items such as Go to Child Commit read it. That is why the commit selection is `selectedCommits`.

A menu action that changes the repo should refresh even when it fails, because a conflicting merge still changed the repo:

```ts
run: async (ctx) => { try { await ctx.app.api('fooApply', { hash: ctx.commit.hash }); } finally { await ctx.app.refresh(); } }
```

**Tool windows, banners and dialogs**

| Member | What it does |
|---|---|
| `addTab(window, { id, title, closable?, render? })` | Adds a hidden tab to `'commit'` (left; core tab `commit`) or `'git'` (bottom; core tab `log`) and returns its panel element. An existing tab with that id is replaced. `render(panel)` runs each time the tab is shown |
| `showTab(window, id)` | Shows the tool window and activates the tab. Throws when the tab does not exist |
| `closeTab(window, id)` | Removes the tab. When it was active, the first tab is shown. The × of a closable tab does the same |
| `banner(id, html)` | Shows or replaces a strip under the toolbar and returns it, so you can wire its buttons. `html` null removes it. The html is trusted, so `esc` repo data |
| `addChangesGroup({ id, title, order?, match, checkable? })` | Adds a group to the Changes tree, `order: 'first'` above the core groups or `'last'` (default) below them. `match(change) => bool` claims a file: it then shows only in this group, not in Changes or Unversioned Files. With `checkable: false` the group and its files have no checkbox and are never committed. Call it in `install`. A duplicate id throws |
| `addMessageAction({ id, title, icon, run })` | Adds an icon button to the toolbar above the commit message box (WebStorm `Vcs.MessageActionGroup`). `title` is the tooltip; clicking calls `run()`, wrapped like `run`. Adding an id again replaces that button |
| `dialog({ title, message?, fields?, ok? })` | Modal form. `fields: [{ name, type: 'text' \| 'textarea' \| 'checkbox' \| 'radio', label?, options?: [{ value, label, hint }], value }]`. Resolves to `{ [name]: value }`, or null on Cancel or Esc. ↩ submits, and ⌘↩ submits from a textarea. Use it as the confirm for destructive actions |

Create a closable tab when it is opened, not in `install`: closing removes it, so it must be added again before `showTab`.

**Keys**

`bindKey(scope, combo, fn)` binds a shortcut. `scope` is `'changes'` (focus in the Changes tree), `'log'` (focus in the log), `'message'` (focus in the commit message box) or `'global'`. A scoped binding wins over a global one. `combo` is modifiers plus a `KeyboardEvent.code`, joined with `+`: `Meta` ⌘, `Alt` ⌥, `Shift` ⇧, `Ctrl` ⌃; codes such as `KeyD`, `Digit1`, `ArrowDown`, `Backspace`, `Enter`, `F7`. Modifier order does not matter. `fn(event)` is wrapped like `run`. Binding the same scope and combo again replaces the earlier binding, and features install after core, so a feature can take over a core key.

Core bindings: global `Escape`, `F7`, `Shift+F7`, `Meta+KeyK`, `Shift+Meta+KeyK`, `Meta+KeyT`, `Meta+KeyR`, `Alt+Meta+KeyZ`, `Meta+Digit0`, `Meta+Digit9`. In `changes`: `Meta+KeyD`, `Meta+ArrowDown`, `Backspace`, `Alt+Meta+KeyA`. In `log`: `ArrowLeft`, `ArrowRight`. ⌘↩ in the commit message box is bound on that element. An open menu or dialog takes all keys first.

**Diffs and changes**

| Member | What it does |
|---|---|
| `renderDiff(el, diff, { checked?, lineChecked? })` | Renders `{ hunks, binary }` into `el` with the diff toolbar's view. With `checked(hunk) => bool \| 'partial'`, each hunk header gets a checkbox (`'partial'` = indeterminate). With `lineChecked(hunk, idx) => bool`, each removed and added line gets a checkbox `Include removed line <n>` / `Include added line <n>` with `data-hunk` and `data-line=<idx>` |
| `showChanges({ title, files, diffFor, commit? })` | Opens a closable `title` tab in the Git window that lists `files` (`{ path, kind }[]`). Clicking a file shows `await diffFor(file)` in the diff pane, titled `path · title`. Right-click opens the `changesBrowser` menu with `ctx.commit = commit` |

**Core actions**

| Member | What it does |
|---|---|
| `checkout(name, remote?, create?)` | Switches branch, then refreshes |
| `selectCommit(hash)` | Selects that commit alone in the log and shows its details |
| `rollback(paths?)` | Confirms and rolls back. With no paths, it acts on the checked tracked files |
| `showDiff(path)` | Shows the local diff of a changed file |
| `include(paths)`, `commitOnly(paths)` | Checks these files / makes them the only checked files and focuses the message |
| `focusMessage()` | Shows the Commit tab and focuses the message box |
| `getMessage()`, `setMessage(text)` | Reads the commit message box; replaces its text and puts the caret at the end |
| `openRepo(path)` | Opens the repo at absolute `path` in this window, the way Clone does. Open Recent and window reuse follow it |
| `push()` | Pushes and refreshes. The toolbar Push, ⌘⇧K, Git ▸ Push… and Commit and Push all call `app.push()`, so a feature can replace it by assignment (`app.push = openPushDialog`) |
| `copy(text)`, `open(url)` | Clipboard write; open an external URL |

**Hooks a feature fills in** (core supplies a default; one feature owns each, assigned in `install`)

| Member | Default | What it does |
|---|---|---|
| `diffView` | `{ viewer: 'side-by-side', whitespace: 'none', highlight: 'words', collapse: true }` | The diff viewer's display settings. Read-only: change them with `setDiffView(partial)`, which re-renders (diff-display-modes stores them) |
| `diffText(path)` | resolves `null` | Whole file text for expanding a collapsed fold; `null` keeps the fold |
| `tokenize(path, lines)` | `null` | Syntax ranges per line, `[{ start, end, cls }][]`, painted under the word marks; `null` means no colours (diff-syntax) |
| `revertChunk(path, hunk, [first, last])` | absent | Shows » on each hunk of a modified file and reverts that hunk (diff-chunk-revert) |
| `branchPopupRefs()` | resolves `{ recent: [], tags: [] }` | The branch popup's Recent and Tags sections (branches-popup-layout) |
| `checkoutRevision(ref?)` | `null` | Checkout Tag or Revision…, and a tag's Checkout; `null` hides both |
| `branchFavorites` | `null` | `{ get(), set(refname, on) }` for ★ favorites; `null` shows no stars (branch-favorites-tracking) |

## Types

The code is strict TypeScript (`npx tsc -p .`). Import the shared shapes with `import type`, which is erased, so a feature never loads core at runtime. Do not redeclare them.

A validator narrows its argument only when you use its result: `const h = ctx.hash(body.hash)`. To narrow with `ctx.fail`, write `return ctx.fail(...)`, or annotate the op's parameter as `ctx: FeatureCtx`. TypeScript ignores a `never` call on a parameter whose type is only inferred from `Ops`.

| From | Types |
|---|---|
| `../../git.ts` | `Change`, `ChangeKind`, `Commit`, `Branch`, `Remote`, `CommitDetails`, `FileDiff` |
| `../../server.ts` | `Ops` (`export const ops: Ops = { ... }`), `Op`, `FeatureCtx`, `GitOpts`, `Body` (`Record<string, unknown>`: narrow each field with a `ctx` validator), `RunningServer`, `FeatureEntry` |
| `../../public/core.ts` | `App` (`export function install(app: App)`), `State`, `Current`, `KeyScope`, `MessageAction`, `ChangesGroup`, `BranchFavorites` |
| `../../public/menu.ts` | `MenuItem<C>`, `MenuItemSpec<C>`, `MenuCtx<'commit'>` and the other menu ids, `MenuId`, `MenuExtras`, `BaseCtx`, `MenuPosition`, `Resolved`, `ResolvedItem` |
| `../../public/components.ts` | `DialogField`, `DialogOption`, `DialogOpts`, `TabOptions`, `ToolWindow` |
| `../../public/diff.ts`, `diffmodel.ts`, `log.ts`, `graph.ts`, `branchmodel.ts` | `RenderDiffOpts`; `DiffView`, `TextRange`, `Row`, `FileSel`, `HunkPick`, `Fragment`; `ShowChangesOpts`; `GraphRow`; `PopupRow`, `PopupData` |
| `../../../test/helpers.ts` | `RepoSetup` |

`app.contribute('commit', items)` types each item's `ctx` as `MenuCtx<'commit'>`, so menu callbacks need no annotations. `app.api<T>(op, body)`, `app.dialog<T>(opts)`, `app.settings.get<T>(key)`, `app.use<T>(name)` and the test helper `callOp<T>` return what the caller names; the default is `unknown`.

## Tests

`test/helpers.ts` makes git hermetic (no user config, fixed author) and exports:

| Helper | What it does |
|---|---|
| `tempRepo(setup?)` | New repo on `main` in a temp dir. Returns its real path. `setup({ dir, git(...args), write(file, text) })` runs first; `write` creates parent dirs |
| `git(repo, ...args)` | Runs git synchronously and returns stdout |
| `startServer(opts?)` | `start(opts)`. By default it loads the real `features/`. `{ featuresDir }` points it elsewhere, `{ token }` fixes the token, and `{ stateDir }` is where `settings.json` lives (default: a fresh temp path per server) |
| `openApp(page, repo, srv?)` | Opens the app for `repo` in a Playwright page, on the server started last |
| `callOp(op, body, srv?)` | POSTs an op with the right token. Resolves to `{ status, body }` |

- API tests start the server and call your ops with `callOp`. Cover each validator's 400.
- E2E tests use headless `chromium` from `playwright`, localhost only. All features load together, so assert your own items (`hasText: 'Stash Changes…'`), never a whole menu or tab list. Core's own e2e (`test/app.e2e.ts`) runs with no features.
- `test/menu.test.ts` already checks that every `contribute` anchor in `features/` exists. Run `npm test` and `npm run e2e` before each commit.

## Example: Reflog

Git ▸ Show Reflog opens a closable Reflog tab in the Git window. Clicking an entry selects that commit in the log. These five files are the whole feature. They pass `npm test` and `npm run e2e` as written.

`features/reflog/server.ts`

```ts
// Reflog: where HEAD has been, newest first.
import type { Ops } from '../../server.ts';

export interface ReflogEntry { hash: string; subject: string }

export const ops: Ops = {
  async reflogList(ctx, { limit = 100 }): Promise<ReflogEntry[]> {
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 1000) return ctx.fail(`invalid limit: ${limit}`);
    const out = await ctx.git(['reflog', '-n', String(limit), '--format=%H%x1f%gs']);
    return out.split('\n').filter(Boolean).map((line) => {
      const [hash, subject] = line.split('\x1f');
      return { hash, subject };
    });
  },
};
```

`features/reflog/client.ts`

```ts
// Reflog: Git ▸ Show Reflog opens a closable tab in the Git tool window. Clicking an entry selects that commit in the log.
import type { App } from '../../public/core.ts';
import type { ReflogEntry } from './server.ts';

export function install(app: App) {
  async function render(el: HTMLElement) {
    const entries = await app.api<ReflogEntry[]>('reflogList', { limit: 100 });
    el.innerHTML = `<div class="reflog">${entries.map((e) =>
      `<div class="reflog-row" data-hash="${app.esc(e.hash)}"><span class="dim">${app.esc(e.hash.slice(0, 8))}</span> ${app.esc(e.subject)}</div>`).join('')}</div>`;
  }
  let panel: HTMLElement | undefined;
  function open() {
    panel = app.addTab('git', { id: 'reflog', title: 'Reflog', closable: true, render });
    panel.onclick = app.run(async (e: MouseEvent) => {
      const row = (e.target as Element).closest<HTMLElement>('[data-hash]');
      if (row) await app.selectCommit(row.dataset.hash!);
    });
    app.showTab('git', 'reflog');
  }
  app.contribute('main', [{ label: 'Show Reflog', run: open }], { anchor: 'after', relativeTo: 'Fetch' });
  app.onRefresh(() => (panel?.isConnected && !panel.hidden ? render(panel) : undefined));
}
```

`features/reflog/style.css`

```css
.reflog-row { padding: 2px 10px; white-space: nowrap; cursor: default; }
.reflog-row:hover { background: #323232; }
```

`features/reflog/test/reflog.test.ts`

```ts
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { tempRepo, startServer, callOp } from '../../../test/helpers.ts';
import type { RunningServer } from '../../../server.ts';
import type { ReflogEntry } from '../server.ts';

let srv: RunningServer;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('reflogList lists HEAD moves newest first and validates limit', async () => {
  const repo = tempRepo(({ git, write }) => { write('a.txt', 'a\n'); git('add', '.'); git('commit', '-q', '-m', 'first'); git('switch', '-q', '-c', 'side'); });
  const { status, body } = await callOp<ReflogEntry[]>('reflogList', { repo });
  assert.equal(status, 200);
  assert.deepEqual(body.map((e) => e.subject), ['checkout: moving from main to side', 'commit (initial): first']);
  assert.deepEqual(await callOp('reflogList', { repo, limit: 0 }), { status: 400, body: { error: 'invalid limit: 0' } });
});
```

`features/reflog/test/reflog.e2e.ts`

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { tempRepo, startServer, openApp } from '../../../test/helpers.ts';

test('Git ▸ Show Reflog opens the Reflog tab', async () => {
  const repo = tempRepo(({ git, write }) => { write('a.txt', 'a\n'); git('add', '.'); git('commit', '-q', '-m', 'first'); });
  const srv = await startServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await openApp(page, repo);
    await page.click('#gitMenuBtn');
    await page.locator('.ctxmenu .mi', { hasText: 'Show Reflog' }).click();
    await page.locator('.reflog-row', { hasText: 'commit (initial): first' }).waitFor();
    assert.equal(await page.isVisible('#logTab'), false);
  } finally {
    await browser.close();
    await srv.close();
  }
});
```

## Limits

- Feature code is first-party and is not sandboxed. A feature can reach into the DOM, but it should not touch core elements outside the `app` API.
- The error bar shows one message at a time.
- Two features cannot both add items to one submenu. A submenu (`{ label, items }`) belongs to the feature that contributes it, so coordinate shared groups such as Uncommitted Changes ▸ in the openspec change.
- There is no hot reload. Restart the server after adding a feature.
