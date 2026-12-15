# gui-desktop v1 spec

Goal: a personal Git GUI that replaces SourceTree, with IntelliJ (WebStorm 2024.3) Git UX. v1 = the core daily loop only.

## Stack (decided, do not change)

- Electron 45 (`main.ts`, ESM, `"type":"module"`). No framework, no bundler, no build step. Dev dependencies: `electron`, `playwright` and `typescript`; no runtime dependencies.
- TypeScript, strict (`tsconfig.json`), erasable syntax only. Electron's Node 24 runs the `.ts` files directly, `server.ts` strips types before it serves a module to the page, and `tsc --noEmit` only checks. Rules for typing code: `docs/ts-migration.md`.
- `server.ts`: Node `http` server bound to `127.0.0.1`, random port. It runs the system `git` via `execFile` with an args array. It is importable as `start({ token }) → { url, close }` and runnable standalone (`node server.ts`, prints the URL) so tests need no Electron.
- `public/`: `index.html`, `app.ts` (ES module), `style.css`, plus `graph.ts`, shared by browser and tests.
- `git.ts`: pure parsers and patch builder. No I/O in parsers.

## Security boundary (server)

- Each start generates a random token. Every `/api/*` request must carry header `x-token`, otherwise 403. No CORS headers.
- Static files are served only from `public/`, with no path traversal.
- `repo` param: must be absolute. Resolve with `git -C repo rev-parse --show-toplevel` and use the result as cwd for that request.
- File paths are always passed after `--`. Refs and branch names starting with `-` are rejected. Hashes must match `/^[0-9a-f]{4,64}$/`.
- Env for git: `GIT_TERMINAL_PROMPT=0` so push/pull never hang; `GIT_OPTIONAL_LOCKS=0` for status.
- Errors return `{ error: stderr }` with status 400. The UI shows them in a dismissible error bar. Never swallow them.

## Data shapes

- Change: `{ path, kind: 'M'|'A'|'D'|'?', }`. From `git status --porcelain=v1 -z --untracked-files=all --no-renames`. `?` = unversioned. Otherwise kind = Y if Y≠' ' else X.
- Commit row: `{ hash, parents: string[], author, email, time (unix s), refs: string[], subject }`. From `git log --topo-order -n 1000 --format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1e [--all | <ref>]`. An unborn repo returns `[]`.
- Branch: `{ name, remote: bool, current: bool, upstream, track }`. From `git for-each-ref refs/heads refs/remotes` (skip `*/HEAD`).
- Diff: `{ header: string, hunks: string[], binary: bool }`. Each hunk is its full text starting at `@@`. Tracked files: `git diff HEAD --no-renames --no-color -- path`. Untracked, or unborn HEAD: `git diff --no-index -- /dev/null path` (exit code 1 is normal).
- Patch for a hunk subset = `header + selected hunks`, ending with a newline. Verified: `git apply --cached` accepts a subset even when earlier hunks are skipped.

## Commit model (IntelliJ checkbox model, no staging area)

- Client selection per path: `{ on: bool, excluded: Set<hunkText> }`. Checked = on with no current hunk excluded. Indeterminate = on with some excluded. Unchecked = !on. New paths default: Changes on, Unversioned off. Unchecking the last included hunk sets on=false.
- `POST commit {repo, message, amend, files:[{path, hunks?: (string | {hunk, lines: number[]})[]}]}`. `hunks` is absent for a whole file. A `{hunk, lines}` item commits only the listed changed lines of that hunk (body indexes after `@@`; diff-line-selection). The server:
  1. `git reset -q` resets the index to HEAD. Verified on an unborn repo too.
  2. Whole files: `git add -A -- paths`.
  3. Partial files: re-diff, keep the hunks whose text is in `hunks`, cut line-selected hunks down with `selectLines` (git.ts), then `git apply --cached`. A line index that is not a changed line of its hunk is rejected. If any sent hunk is missing, error "file changed, refresh".
  4. `git commit -m message [--amend]`. An empty selection is allowed only with amend, or to finish a resolved merge (conflict-list).
- Documented trade-off: index content staged from a terminal is replaced by the selection. This matches IntelliJ.
- Amend checkbox prefills the message from `git log -1 --format=%B`.

## Other operations

- rollback (checked tracked files only; unversioned files ignored): `git restore --source=HEAD --staged --worktree -- paths`, after `confirm()`.
- checkout local: `git switch name`. Remote `origin/x`: `git switch --track origin/x`. New branch: `git switch -c name`.
- fetch `git fetch --all --prune`. Update (pull): `git pull` (respects user config, shows stderr on failure). Push: `git push`; with no upstream, `git push -u <first remote> HEAD`.
- Commit details: `git show -s --format=...` plus `git diff-tree -r -z --name-status --no-renames <parent0> <hash>` (root commit: `--root <hash>`). File diff in commit: `git diff --no-renames <parent0> <hash> -- path`.

## Graph (`public/graph.ts`, pure)

`layout(commits) → rows[{ col, edges: [x1,y1,x2,y2][] }]`, y ∈ {0, .5, 1} within the row. Lane algorithm:

1. `before` = lanes. col = index of c.hash in lanes, else the first null slot, else push.
2. Top halves: each non-null `before[i]` draws `[i,0, before[i]===c.hash ? col : i, .5]`.
3. Null every lane equal to c.hash. For each parent: if it already has a lane, draw `[col,.5,thatLane,1]`. Otherwise put the first parent in col and the others in the first null slot (or push), then draw `[col,.5,slot,1]`.
4. Lanes that continue unchanged draw `[i,.5,i,1]`. Trim trailing nulls.

The renderer draws a small inline SVG per row. Color by lane index.

## UI (IntelliJ layout, Material Darker theme: bg #212121, panel #1A1A1A, text #B0BEC5, accent #FF9800, added #C3E88D, removed #F07178, modified #82AAFF, unversioned #E57373-ish)

- Toolbar: repo name, branch button (popup with search box, "＋ New branch '<typed>'", Local list, Remote list; click = checkout), Fetch, Update (⌘T), Commit (⌘K focuses message), Push (⌘⇧K).
- Left "Commit" pane (⌘0 toggles): tree groups "Changes" and "Unversioned Files" with checkboxes, colored by kind. Message textarea, Amend checkbox, [Commit] (⌘↩ in textarea), [Commit and Push]. Selecting a file shows its diff.
- Center diff viewer: side-by-side table (old line no, old text, new line no, new text). Pair runs of `-` with the following run of `+`. Each hunk header row has a checkbox, shown only for files in Changes with kind M. F7 / ⇧F7 = next/prev hunk. Read-only (no checkboxes) for commit diffs.
- Bottom "Git" pane (⌘9 toggles): left branch tree (click = filter log to that ref, "All" entry, double-click = checkout); middle log table (graph, subject + ref badges, author, date) with a text filter on subject/author/hash; right = selected commit's files + message/author/date/hash. Clicking a file shows its diff in the viewer.
- ⌥⌘Z rollback of the checked files. ⌘R and window focus refresh status, branches, and log.
- Repo comes from the URL query `?repo=<abs path>&token=...`. With no repo, show "⌘O to open a repository".

## Electron shell (`main.ts`)

- One window per repo (like IntelliJ projects). Custom menu: App (about, quit), File (Open… ⌘O via `dialog.showOpenDialog` directory, Open Recent submenu, Close Window ⌘W), Edit (`role: 'editMenu'`), View (toggle devtools ⌥⌘I). Do not include the default reload on ⌘R.
- Recent repos: `recent.json` in `app.getPath('userData')`, max 10. On launch, reopen the last repo, or an empty window.
- The renderer loads only the localhost URL. `contextIsolation: true`, `nodeIntegration: false`, no preload. `will-navigate` to non-localhost is blocked. External links open in `shell.openExternal`.

## Tests (must pass, `npm test` and `npm run e2e`)

- `test/unit.test.ts` (node:test): status parser, log parser, diff split and patch build, and graph layout on a merge history (asserts cols and that a merge row has 2 bottom edges).
- `test/api.test.ts`: start the server on a temp repo (`fs.mkdtemp` under `os.tmpdir()`, `git -c user.name -c user.email`, or `GIT_AUTHOR_*`/`GIT_COMMITTER_*` env). Assert: 403 without token; commit with one of two hunks → `git show HEAD` holds only that hunk and the worktree keeps the other; commit an untracked file in an unborn repo; amend; rollback; checkout new branch.
- `test/e2e.test.ts` (playwright lib, headless chromium, localhost only): open `?repo=` on a temp repo, uncheck one hunk, type a message, ⌘↩, then assert the top log row shows the message and `git show HEAD` matches. Write ≤5 screenshots (width 1280) of fixed states to `test-results/` (gitignored): changes+diff, log with a merge graph, branch popup.
- If Playwright needs a browser: cached chromium builds exist in `~/Library/Caches/ms-playwright`. If its version doesn't match, run `npx playwright install chromium`.

## Environment notes

- Electron binary: already downloaded. If it is missing, run `electron_config_cache=$TMPDIR/electron-cache node node_modules/electron/install.js` (`~/Library/Caches/electron` is not writable).
- Do not launch the Electron GUI or any non-headless browser. Do not use Claude in Chrome or computer-use. Verify `main.ts` with `node --check main.ts` plus a headless smoke test only if it can run without a window.

## Out of scope v1

Line-level selection, stash, rebase/merge UI, conflict resolution, file history, annotate, resizable panes, log virtualization (cap 1000, with a `shortcut:` comment).

## Process

- Commit locally in small units, each one passing its tests: scaffold+parsers → graph → server+api tests → UI → electron shell → e2e. Never push. End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Report: what you built, test output (pass/fail counts), screenshot paths, deviations from this spec with the reason, known gaps.

## Review round 1 fixes (must do)

1. Commit during a merge, cherry-pick, revert or rebase: the step-1 `git reset` deletes MERGE_HEAD and conflict stages, so the merge commit silently loses its second parent. Before the reset, refuse with error `merge/rebase in progress: finish it in the terminal` when any of these exist: `MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `rebase-merge/`, `rebase-apply/` (resolve each with `git rev-parse --git-path <name>`, relative to cwd). API test: start a conflicting merge, commit returns 400, and MERGE_HEAD still exists.
2. Rollback of a file that is not in HEAD (kind A, e.g. `git add`ed new file): `git restore --source=HEAD --worktree` deletes it. Split the list: paths in HEAD → restore as now; paths not in HEAD → `git rm --cached -q --` (unstage, file kept on disk, becomes unversioned). This matches IntelliJ's default of keeping added files. API test: `git add new.txt`, rollback → file still on disk and shows as `?`.
3. Commit details pane: the full hash overflows the pane's right edge (screenshot 2). Wrap or ellipsize it.

Process: one commit per fix, run `npm test` and `npm run e2e` before each commit, then report the test counts and the diff summary in under 15 lines.

## v1.1 Context menus (WebStorm 2024.3 parity)

Source of truth: the action groups that ship in the user's WebStorm (`ChangesViewPopupMenu`, `Vcs.Log.ContextMenu`, `Git.Branch`). They were extracted with `/private/tmp/claude-502/s/227539368503/scratchpad/menus.py`. Keep WebStorm's order, labels (with `…`), separators and shortcuts. Items for subsystems this app lacks are dropped (listed per menu). Do not render them disabled.

### Data shape (Model the Domain)

- `public/menu.ts` (pure, ES module): `MENUS = { change: Item[], commit: Item[], branch: Item[] }`. An item is either `'-'` or `{ label: (ctx) => string | string, keys?, visible?: (ctx) => bool, enabled?: (ctx) => bool, items?: (ctx) => Item[], run?: (ctx) => Promise }`. `resolve(items, ctx)` returns the visible items with labels evaluated and separators collapsed (no leading, trailing or double). Unit-test `resolve`.
- ctx is built at right-click time: `{ files: Change[], commit, branch, current (branch name), headHash, branches, upstream, remotes }`.
- One HTML menu component in `app.ts`: styled like WebStorm's dark popup, shortcut text right-aligned, submenus open on hover or →, keys ↑ ↓ ↩ ← Esc, clamped to the viewport, closed on outside click or blur.
- One dialog component (Electron has no `prompt()`): `dialog({ title, fields: [{ name, type: 'text'|'checkbox'|'radio', label, options?, value }], ok })` → Promise of values or null. ↩ submits and Esc cancels. All text input goes through this. Destructive actions use it as the confirm.

### Changes menu (right-click a file → that file; right-click a group header → every file in the group)

| WebStorm item | Here |
|---|---|
| Commit File… | Make the selection exactly these files, then focus the message |
| Rollback… ⌥⌘Z | Existing rollback on these files (tracked only) |
| Show Diff ⌘D | Show diff of the file |
| Jump to Source ⌘↓ | Server `open -b com.jetbrains.WebStorm <abs file>`. Show the error if it fails |
| — | — |
| Delete ⌫ | Confirm, then server `/usr/bin/trash -- <abs files>` (recoverable) |
| Add to VCS ⌥⌘A | Unversioned only: `git add -N -- paths`. They move to Changes as added |
| Add to .gitignore | Unversioned only: append `/path` lines to `<toplevel>/.gitignore` (one leading `/`, keep a trailing newline) |
| — | — |
| Copy as Patch to Clipboard | Server returns the patch: `git diff HEAD` for tracked, no-index for untracked. Client writes it to the clipboard |
| — | — |
| Refresh | refresh() |

Dropped: Conflicts group, Rollback File, Move to Another Changelist, Show Diff in a New Tab, Remove from VCS, Check Out, all changelist items, Create Patch from Local Changes, Shelve, VCS/LVCS group.

Commit-model fix that Add to VCS needs: before step-1 `git reset`, record the paths of kind `A` that are not selected. After the selected content is in the index and before `git commit`, run `git add -N -- thosePaths`. Intent-to-add entries are not committed, and the files stay in Changes. API test for this.

### Commit menu (log row)

| WebStorm item | Here |
|---|---|
| Copy Revision Number | Full hash to the clipboard |
| Cherry-Pick | `git cherry-pick <hash>`. Disabled for the HEAD commit |
| — | — |
| Checkout ▸ | Submenu: each local branch pointing at this commit (`git switch b`), then `Checkout Revision '<short>'` (`git switch --detach <hash>`) |
| — | — |
| Reset Current Branch to Here… | Dialog radio Soft / Mixed / Hard / Keep (default Mixed, each with WebStorm's one-line description): `git reset --<mode> <hash>` |
| Revert Commit | `git revert --no-edit <hash>` |
| Undo Commit… | Enabled only for HEAD with a parent: `git reset --soft HEAD^` |
| — | — |
| Edit Commit Message… | Enabled only for HEAD: dialog prefilled with the body, then `git commit --amend --only -m <msg>` (message only, the index is ignored) |
| Push All up to Here… | Enabled when the current branch has an upstream and the commit is reachable from HEAD: `git push <remote> <hash>:refs/heads/<upstream branch>` |
| — | — |
| Branch ▸ (one submenu per branch at this commit, except current) | That branch's Branch menu |
| New Branch… | Dialog name + "Checkout branch" (checked): `git branch name <hash>` or `git switch -c name <hash>` |
| New Tag… | Dialog name: `git tag name <hash>` |
| — | — |
| Go to Child Commit ← / Go to Parent Commit → | Select the row. ← and → also work in the log table |
| — | — |
| Open on GitHub | Visible when a remote URL is github.com (https or ssh): open `https://github.com/<owner>/<repo>/commit/<hash>` through `window.open` (main.ts already routes it to the system browser) |

Dropped: Create Patch, Show Repository at Revision, Compare Versions, Compare with Local, Fixup, Squash Into, Drop Commits, Squash Commits, Interactively Rebase from Here (rebase UI is out of scope).

### Branch menu (`Git.Branch`; used by the log branch tree, the toolbar branch popup items, and the commit menu's branch submenus). b = target, c = current

| WebStorm item | Visible | Here |
|---|---|---|
| Checkout | b ≠ c | existing checkout |
| New Branch from 'b'… | always | dialog name + checkout checkbox: `git branch`/`git switch -c name b` |
| Checkout and Rebase onto 'c' | local b ≠ c | `git rebase c b` |
| — | | |
| Rebase 'c' onto 'b' | b ≠ c | `git rebase b` |
| Merge 'b' into 'c' | b ≠ c | `git merge b` |
| — | | |
| Update | local b with upstream | b = c: `git pull --ff-only`; else `git fetch <remote> <rbranch>:<b>` |
| Push… | local b | upstream ? `git push <remote> b:<rbranch>` : `git push -u <first remote> b` |
| Pull into 'c' Using Rebase / Using Merge | remote b | `git pull --rebase|--no-rebase <remote> <rbranch>` |
| — | | |
| Rename… | local b | dialog prefilled: `git branch -m b new` |
| Delete | b ≠ c | confirm. Local: `git branch -d b` (show git's "not fully merged" error as is). Remote: `git push <remote> --delete <rbranch>` |

Dropped: Compare with 'c', Show Diff with Working Tree, Push Tags.

Toolbar branch popup: a click on a branch row opens that branch's submenu, as in WebStorm. Right-click works too.

### Server

Add the git commands above to the `ops` table. Keep validation at the boundary: `ref()` for every branch, tag or remote name, `hash()` for hashes, `relPath()` for paths, and mode ∈ {soft, mixed, hard, keep}. Every op runs inside `handleApi` as today. Long-running ops (rebase, merge, cherry-pick, pull) return git's stderr on failure. The UI shows it, and the existing merge guard handles the commit that follows.

### Tests

- unit: `resolve()` collapses separators and evaluates visible/enabled/labels. Assert the visible branch-menu labels for local-current, local-other and remote refs.
- api: one test per new op family (reset modes, revert, undo, reword-only-message, new branch/tag, rename, delete, merge, cherry-pick, add -N survives commit, gitignore append, trash moves the file off disk).
- e2e: right-click a file shows the Changes labels in order. Right-click a commit shows the commit labels in order. New Branch… from a commit through the dialog makes the branch. Add 2 screenshots (changes menu, commit menu with the Checkout submenu open), 5 total.

Process: commits in this order: menu.ts+dialog/menu components → server ops+api tests → wire the three menus → e2e. Report under 30 lines.
