## Context

Every WebStorm history edit (reorder, reword, squash, fixup, drop) is an interactive rebase with a prepared plan. The app has no terminal, so git's two editors must be fed through `env`, as `docs/features.md` requires. This change builds that engine and the **Interactively Rebase from Here…** dialog. `rebase-log-actions` reuses both, and `pull-merge-rebase-dialogs` opens the dialog through the `rebase.interactive` service.

## Goals / Non-Goals

**Goals:**
- A pure, unit-tested plan model and todo generation.
- A non-interactive `git rebase -i` runner that also works across conflicts and `edit` stops.
- The dialog with WebStorm's actions, reordering, inline messages and confirms.

**Non-Goals:**
- Rebasing across merges (`--rebase-merges`), root commits, `exec`, `break`, `label` and `update-ref` rows.
- Autostash. A dirty worktree gets git's own error.
- Protected-branch settings. Any remote-tracking branch counts as published.

## Decisions

1. **Data shape.** `Row = { action: 'pick'|'edit'|'reword'|'squash'|'fixup'|'drop', hash, message }`, `Plan = { base, rows: Row[] }`, rows in todo order (oldest first). The dialog shows them reversed (newest on top, like the log). It reverses only for display, so the model has one order. A squash group is a non-drop row plus the `squash`/`fixup` rows after it. The group's message is its last `squash` row's message, keyed in `messages()` by the group's last row, because that row is the last line of `rebase-merge/done` when git opens the editor. The pure functions live in `features/rebase-engine/ui/plan.js`: `todo`, `validate`, `messages`, `rewritten(plan, initial)` (the hashes from the first changed row on, or every row when `initial.moved`), and `linearRange(commits, head, hash)` (the single-parent chain from HEAD down to `hash`, or null). The server imports the same module, so client and server validate one way.

2. **Ops** (`features/rebase-engine/server.js`):

   | op | body | git |
   |---|---|---|
   | `rebasePlan` | `{ hash }` or `{ onto }` | in-progress probe (`rev-parse --git-path` of the four state names). With `hash`: `merge-base --is-ancestor <hash> HEAD`; `rev-list --parents -n1 <hash>` (parent count first, so `<hash>~1` exists); base is `<hash>~1`. With `onto`: `ctx.ref` on `onto`; base is `rev-parse --verify <onto>^{commit}`. Then `log --format=%H%x1f%P%x1f%B%x1e --reverse <base>..HEAD` with the parent count checked per row (empty → `Nothing to rebase onto <onto>`); `rev-list <base>..HEAD --not --remotes` → `pushed` is the range minus that set; `moved` is whether `base` differs from the oldest row's parent |
   | `rebaseRun` | `Plan` | `ctx.hash` on `base` and every row; action validator; `validate`; `rev-list --reverse <base>..HEAD` must equal the row hashes as a set; reset `<git-path gui-rebase-messages>/` and write `messages()` into it; todo into a `mkdtemp` file; `rebase -i --no-autosquash <base>` with `env: { GIT_SEQUENCE_EDITOR: 'cp "$GUI_REBASE_TODO"', GUI_REBASE_TODO: <file>, GIT_EDITOR: <substituting editor> }`; afterwards `stopped` is whether `rebase-merge/` exists |

   Git runs both editors as `sh -c '<editor> "$@"'`, so `cp "$GUI_REBASE_TODO"` gets the todo path appended and no path is ever spliced into a shell string. The substituting editor is the shell function described in `repo-state-banner`'s design (Decision 4). It reads the hash on the last line of `rebase-merge/done`, copies `gui-rebase-messages/<hash>` over the message file when that exists, and otherwise exits 0 and keeps git's message. `repo-state-banner`'s Continue uses the same editor, so a reword or squash after a conflict keeps its planned message. A stale message folder is harmless, because entries are keyed by full hash and the folder is reset at each run.

3. **UI contribution points.**
   - `app.contribute('commit', [Interactively Rebase from Here…], { anchor: 'before', relativeTo: 'Push All up to Here…' })`, `enabled: (ctx) => ctx.commit.parents.length === 1 && !!linearRange(ctx.commits, ctx.headHash, ctx.commit.hash)`.
   - The dialog is a feature-owned modal in `ui/dialog.js` (`.modal` plus `.rebase-*` classes). Its export is `openRebaseDialog(app, { hash } | { onto }, preset?)`, and `install` calls `app.provide('rebase.interactive', (onto) => openRebaseDialog(app, { onto }))`. Other features reach the dialog only through that service. Confirms go through `app.dialog`. On success or conflict it closes and calls `app.refresh()`.
   - `ui/run.js` exports `runPlan(app, plan, initial)`: the drop and published confirms, `rebaseRun`, and refresh in `finally`. The dialog and `rebase-log-actions` both call it, so the confirms cannot be skipped by a preset action. `rebase-log-actions` imports `ui/run.js` and `ui/plan.js` directly: it depends on this change, so the import stays inside one dependency chain. Features outside that chain use the `rebase.interactive` service.

4. **Confirms.** Drop is data loss and a rewrite of a pushed commit rewrites published history, so both confirm and name their commits. The published check uses `rewritten(plan, initial)` ∩ `pushed`, so rewording only unpushed commits never asks.

## Risks / Trade-offs

- [`git rebase -i` honours user config such as `rebase.autoSquash`, `rebase.updateRefs`, `rebase.instructionFormat`] → `--no-autosquash`, and the sequence editor replaces the whole todo, so injected `update-ref` lines are dropped. A `pre-rebase` hook can still refuse, and its stderr is shown.
- [`linearRange` reads the loaded log, which is capped at 1000 rows and may be filtered to another ref] → the item is disabled when the chain is not found. `rebasePlan` re-checks on the server.
- [The editor relies on the format of `rebase-merge/done` lines] → covered by the API tests for reword, squash, and continue after a conflict, which run against the installed git.

## Open Questions

- WebStorm's dialog row order (newest or oldest on top) and its column set were not checked against a running WebStorm. This design shows newest on top, like the log, with Action, Hash and Subject (the columns of its "View Git Commands" table).
- WebStorm's per-action keyboard shortcuts inside the dialog are not specified. Only ⌥↑ / ⌥↓ are bound.
