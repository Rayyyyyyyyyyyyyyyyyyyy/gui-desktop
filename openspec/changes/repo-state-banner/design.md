## Context

A stopped merge, rebase, cherry-pick or revert can today only be finished in a terminal. Core `commit` refuses while one is in progress (`merge/rebase in progress: finish it in the terminal`). This change adds the WebStorm actions that end those states. It is one feature folder, `features/repo-state-banner/`, built on the `app` API in `docs/features.md`.

## Goals / Non-Goals

**Goals:**
- Detect the state on every refresh and show it in a banner with the applicable actions.
- The same actions in the Git main menu in WebStorm order.

**Non-Goals:**
- Resolving conflicts (`conflict-list`, `merge-viewer`) and the interactive rebase dialog (`rebase-engine`).
- `git am` sessions (`rebase-apply/applying`). They are reported as `null` and left to the terminal.
- Continue for cherry-pick and revert. WebStorm's menus only offer Abort for them.

## Decisions

1. **Data shape.** `RepoState = { op: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null, branch?: string, stopped?: { hash, subject } }`. One table drives the banner, the menu and the ops, so a state is added in one place (Model the Domain):

   | op | git-path probe | text | banner buttons | abort args |
   |---|---|---|---|---|
   | rebase | `rebase-merge`, `rebase-apply` | `Rebasing <b>` | Continue Rebase, Skip Commit, Abort Rebase | `rebase --abort` |
   | merge | `MERGE_HEAD` | `Merging <b>` | Abort Merge | `merge --abort` |
   | cherry-pick | `CHERRY_PICK_HEAD` | `Cherry-picking in <b>` | Abort Cherry-Pick | `cherry-pick --abort` |
   | revert | `REVERT_HEAD` | `Reverting in <b>` | Abort Revert | `revert --abort` |

   Rows are checked in this order. Rebase comes first because an interactive rebase that picks a conflicting commit can also leave `CHERRY_PICK_HEAD`. The texts are WebStorm's `git.status.bar.widget.text.*` strings.

2. **Ops** (`features/repo-state-banner/server.js`):

   | op | body | git |
   |---|---|---|
   | `repoState` | — | `rev-parse --git-path rebase-merge --git-path rebase-apply --git-path MERGE_HEAD --git-path CHERRY_PICK_HEAD --git-path REVERT_HEAD`, then `fs.access` each (relative to `ctx.cwd`). Rebase: read `<rebase dir>/head-name`; `log -1 --format=%h%x1f%s REBASE_HEAD --` when `REBASE_HEAD` exists. Else `branch --show-current`, falling back to `rev-parse --short=8 HEAD` |
   | `repoStateAbort` | `{ op }` | Re-reads the state, fails `no <op> in progress` on mismatch, then the abort args above |
   | `repoStateContinue` | — | `rebase --continue` with `env.GIT_EDITOR` = the keep-or-substitute editor (Decision 4) |
   | `repoStateSkip` | — | `rebase --skip` |

   `op` is validated against the table keys (`invalid operation: <op>`). Every op runs through `ctx.git`, so `GIT_TERMINAL_PROMPT=0` applies.

3. **UI contribution points.**
   - `app.onRefresh(async () => …)` calls `repoState` and then `app.banner('repo-state', html | null)`. Buttons are wired on the returned element with `app.run`. Branch and subject go through `app.esc`.
   - `app.contribute('main', ['-', { label: 'Merge', items: [Abort Merge] }, { label: 'Rebase', items: [Abort Rebase, Continue Rebase, Skip Commit] }], { anchor: 'after', relativeTo: 'Fetch' })`. Each submenu is `visible` only in its state. This feature owns both submenus (`docs/features.md` Limits), so `pull-merge-rebase-dialogs` adds its Merge… and Rebase… as top-level items, not inside them.
   - `app.contribute('main', ['-', Abort Revert, Abort Cherry-Pick], { anchor: 'last' })`, each `visible` only in its state.
   - Menu `visible` needs the state synchronously, so the client keeps the last `repoState` result in a module variable that the refresh hook updates. Menus only open after the first refresh.
   - Confirms use `app.dialog({ title, message, ok })`. Every action refreshes in `finally`, as `docs/features.md` asks.

4. **Continue uses a substituting editor, not `true`.** `GIT_EDITOR` is a shell function that reads the hash of the last line of `rebase-merge/done` and copies `<git-path gui-rebase-messages>/<hash>` over the message file when it exists, and otherwise leaves the message unchanged. Without that file it behaves like `GIT_EDITOR=true`. `rebase-engine` writes those files, so a reword planned after a conflicting commit still gets its new message when the user clicks Continue Rebase here. Alternative: `GIT_EDITOR=true`. Rejected because the planned message would be silently lost.

5. **Skip Commit keeps its confirm.** WebStorm does not ask, but skip drops the stopped commit's changes from the result, and there is no undo for that in this app. The user approved keeping the confirm for that reason (2026-12-15).

## Risks / Trade-offs

- [The banner state is at most one refresh old, so a menu can show Abort Merge after a terminal already finished the merge] → the op re-reads the state and fails with `no merge in progress`. The error bar shows it and the refresh clears the item.
- [Separator layout differs slightly from WebStorm when `conflict-list` is also installed (see Open Questions)] → cosmetic only.
- [The editor contract `gui-rebase-messages/<hash>` is shared with `rebase-engine`] → it is a path, not an import. When the folder is missing the editor keeps git's message, so each feature works alone. A cross-feature API test lives in `rebase-engine`.

## Open Questions

- WebStorm's `Git.MainMenu.MergeActions` group has no `popup="true"`. Only `Git.MainMenu.RebaseActions` has it. So Abort Merge may be an inline item rather than a `Merge` submenu. The proposal asks for both as submenus, and this design follows it. Decide from a real WebStorm during a merge.
- Label anchors cannot target a separator. With `conflict-list` installed, the menu reads `Fetch, —, Merge ▸, Rebase ▸, —, Resolve Conflicts…, —, New Branch…`. WebStorm has no separator between Rebase ▸ and Resolve Conflicts…. Exact layout needs either a separator anchor in `contribute` or a cross-feature anchor. The `test/menu.test.js` anchor check rejects a cross-feature anchor until both features are merged.
- The banner does not offer Resolve Conflicts…. WebStorm shows that in the Changes view, so this design leaves it to `conflict-list`.
