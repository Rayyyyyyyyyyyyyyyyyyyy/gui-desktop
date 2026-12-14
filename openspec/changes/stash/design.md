## Context

WebStorm stashes from Git ▸ Uncommitted Changes ▸ and from a Stash tab in the Commit tool window. This app has no stash support. The change is one feature folder, `features/stash/`, on the `app` API in `docs/features.md`.

## Goals / Non-Goals

**Goals:**
- Stash Changes…, Unstash Changes…, Show Git Stash, and the Stash tab with Pop, Apply, Unstash…, Drop and Clear.

**Non-Goals:**
- Shelf (excluded in the ledger), Stash Silently, stashing selected files only.
- The View, Drop and Clear buttons inside WebStorm's Unstash dialog. The Stash tab covers them.
- Cherry-picking single files out of a stash (the `Git.Stash.ChangesBrowser.ContextMenu` group).

## Decisions

1. **Data shape.** `Stash = { ref: 'stash@{n}', hash, time, branch, message }`, from `git stash list --format=%gd%x1f%H%x1f%ct%x1f%gs%x1e`. The subject is split with `/^(?:WIP on|On) ([^:]*): (.*)$/s`. Stash files use the core shape `{ path, kind }`, so `app.showChanges` takes them as they are. `ref` is validated with `/^stash@\{\d+\}$/` in the feature, because core has no stash validator.

2. **Ops** (`features/stash/server.js`):

   | op | body | git |
   |---|---|---|
   | `stashList` | — | `stash list --format=…` |
   | `stashPush` | `{ message?, keepIndex?, includeUntracked? }` | `rev-parse -q --verify refs/stash` before and after `stash push [-m <message>] [--keep-index] [--include-untracked]`. Unchanged → fail `No local changes to save` (git exits 0 in that case) |
   | `stashUnstash` | `{ ref, pop?, index?, branch? }` | `branch` → `stash branch <ref(branch)> <ref>`; else `stash pop\|apply [--index] <ref>` |
   | `stashDrop` | `{ ref }` | `stash drop <ref>` |
   | `stashClear` | — | `stash clear` |
   | `stashFiles` | `{ ref }` | `diff-tree -r -z --name-status --no-renames <ref>^1 <ref>` via `parseNameStatus`; when `rev-parse -q --verify <ref>^3` succeeds, add `ls-tree -r -z --name-only <ref>^3` as kind `A` |
   | `stashDiff` | `{ ref, path }` | `ls-tree <ref>^3 -- <path>` non-empty → `diff --no-color --no-renames <empty tree> <ref>^3 -- <path>` (empty tree from `hash-object -t tree /dev/null`); else `diff --no-color --no-renames <ref>^1 <ref> -- <path>`; `splitDiff` |

   `message` must be a string. An empty message is allowed and lets git write `WIP on …`. A conflicting pop exits non-zero with `CONFLICT` on stdout. Core `exec` already reports stdout when stderr is empty.

3. **UI contribution points.**
   - `app.contribute('main', ['-', { label: 'Uncommitted Changes', items: [Show Git Stash, Stash Changes…, Unstash Changes…] }], { anchor: 'after', relativeTo: 'New Tag…' })`. This feature owns the `Uncommitted Changes` submenu (see `docs/features.md` Limits). WebStorm's order inside it, without the excluded shelf items, is Show Git Stash, Stash Changes…, Unstash Changes…, Rollback….
   - `app.addTab('commit', { id: 'stash', title: 'Stash', render })` in `install`. The tab is not closable. Show Git Stash calls `app.showTab('commit', 'stash')`. An `app.onRefresh` hook re-renders it while it is visible.
   - Selecting a stash calls `app.showChanges({ title: ref, files, diffFor: (f) => app.api('stashDiff', { ref, path: f.path }) })`.
   - Right-click a row: `app.openMenu(app.resolve(STASH_MENU, { stash }), x, y)`. ⌫ is a `keydown` listener on the tab's own list element, because `bindKey` has no stash scope.
   - Dialogs use `app.dialog`. Stash: `message: 'Current branch: <b>'`, fields `message` (text, `Message:`), `keepIndex` and `includeUntracked` (checkbox), ok `Create Stash`. Unstash: field `ref` (radio, label `Stashes:`, options `{ value: ref, label: ref, hint: message }`), `pop`, `index` (checkbox), `branch` (text, `As new branch:`), ok `Apply Stash`.
   - Every action refreshes in `finally`.

4. **Drop and Clear confirm, Pop and Apply do not.** Drop and Clear delete stash commits. Pop only deletes after a clean apply, and git keeps the stash on conflict.

## Risks / Trade-offs

- [`stash@{n}` indexes shift after a drop, so a stale tab could act on the wrong stash] → the tab re-renders on every refresh, and every action refreshes. Ops also run against whatever `stash@{n}` is at call time, the same as git.
- [Keep index is close to meaningless in the checkbox commit model, where the index is rebuilt at each commit] → kept because WebStorm shows it and the proposal asks for it. It matters only for content staged from a terminal.

## Open Questions

- `Include untracked` is not a WebStorm label: WebStorm 2024.3's Stash dialog has only Message and Keep index. The proposal asks for it. Keep it, or drop it for strict parity?
- WebStorm's Unstash button text switches between `Apply Stash`, `Pop Stash` and `Branch` as the checkboxes change. `app.dialog` has a fixed `ok` label, so it stays `Apply Stash`.
- Rollback… belongs in WebStorm's Uncommitted Changes ▸ too. Only this feature can add to the submenu it owns. Adding a `Rollback…` item that calls `app.rollback()` would complete the group, but the proposal does not list it.
- Anchor order: `patches`, `pull-merge-rebase-dialogs` and `remotes-clone` may also contribute after `New Tag…` or last. Features install in name order, so `stash` (installed last) lands directly after `New Tag…`, above Reset HEAD… and Patch ▸. WebStorm puts Uncommitted Changes ▸ below them. Fixing that needs a cross-feature anchor once those features are merged.
- `app.showChanges` opens a new closable tab per call. Whether a second call with the same title replaces the first is not documented.
