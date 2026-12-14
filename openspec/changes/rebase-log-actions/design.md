## Context

WebStorm's log offers one-click history edits. `rebase-engine` provides the plan model, `rebasePlan` / `rebaseRun`, the confirms (`runPlan`) and `linearRange`. This change adds the log menu items that build preset plans on top of them. Core already has `Edit Commit Message…` for HEAD (`git commit --amend --only`).

## Goals / Non-Goals

**Goals:**
- Fixup…, Squash Into…, Drop Commits, Squash Commits…, and Edit Commit Message… for commits below HEAD, enabled as WebStorm decides.

**Non-Goals:**
- Undo notifications ("Undo drop", "Undo squash"). Use the reflog or Reset Current Branch to Here….
- Protected-branch settings. The engine's published check covers pushed commits.
- Autosquashing `fixup!` / `squash!` commits. That is an interactive rebase the user starts.

## Decisions

1. **Data shape.** No new server data. Presets are pure functions in `features/rebase-log-actions/ui/presets.js` over the engine's `Plan`:
   - `drop(plan, hashes)`: the selected rows become `drop`.
   - `squash(plan, hashes, message)`: the oldest selected row becomes `reword` with `message`. The other selected rows are removed from their places and inserted right after it as `fixup`, in their original order.
   - `reword(plan, hash, message)`: that row becomes `reword`.

   `reword` + `fixup` is used instead of `pick` + `squash` because git then calls the editor once, on the `reword` line, and `fixup` keeps that message.

2. **Ops.** None of its own. It calls `rebasePlan { hash: oldest selected }` and, through the engine's `runPlan`, `rebaseRun`. Core `commitDetails { hash }` supplies the full message and author for Edit Commit Message…. The engine's server validation is the boundary.

3. **UI contribution points.**
   - `app.contribute('commit', [Fixup…, Squash Into…, Drop Commits, Squash Commits…], { anchor: 'after', relativeTo: 'Edit Commit Message…' })`. `rebase-engine` installs first (name order) and adds Interactively Rebase from Here… before `Push All up to Here…`, so the final order matches WebStorm's `Vcs.Log.ContextMenu`.
   - Enablement reads `ctx.selectedCommits` (log order) and `linearRange(ctx.commits, ctx.headHash, oldest.hash)`, imported from `../rebase-engine/ui/plan.js`. The `Drop Commits` label is `(ctx) => ctx.selectedCommits.length === 1 ? 'Drop Commit' : 'Drop Commits'`, which is WebStorm's `rebase.log.drop.action.custom.text`. The plain string `Drop Commits` stays in the source for the ledger.
   - Dialogs use `app.dialog` with a `textarea` field. Squash: title `Squashed Commit Message`, message `Edit message for squashed commit`. Reword: title `Edit Commit Message`, message `Edit message for commit <short> by <author>`.
   - Every run goes through `runPlan(app, plan, initial)` from `../rebase-engine/ui/run.js`, which confirms, runs and refreshes.

4. **The in-progress check stays on the server.** Menu `enabled` is synchronous and `app.state` has no repo-state field, so the items stay enabled during a merge. `rebasePlan` answers `Cannot rebase during merge`, which is WebStorm's own wording.

## Risks / Trade-offs

- [Squash of non-adjacent commits moves commits, which can conflict] → git's output goes to the error bar and `repo-state-banner` offers Continue, Skip and Abort.
- [Cross-feature imports from `rebase-engine/ui/`] → this change already depends on `rebase-engine`. Both are first-party.

## Open Questions

- **Edit Commit Message… for non-HEAD needs a core edit.** Core's item in `public/menu.js` is `enabled: isHead` and runs the amend. A feature cannot change another item, so a contributed item with the same label would show twice (core's disabled one plus this one). Options: (a) approve a small `public/menu.js` edit so core's item is `visible` only for HEAD, with this feature contributing the non-HEAD item right after it; (b) leave a duplicate disabled item. `docs/features.md` requires the user's approval for this core edit, and the proposal lists no core files.
- **Fixup… and Squash Into… need a message setter.** WebStorm puts `fixup! <subject>` into the commit message and does not rebase. The proposal said every action builds a rebase plan, which was wrong for these two and has been corrected. `app` has `focusMessage()` but no way to set the text, and the Limits forbid touching core elements directly. Options: (a) approve `app.setMessage(text)` in `public/changes.js`; (b) a dialog prefilled with `fixup! <subject>` that commits the checked changes through core `commit`. That would duplicate core's hunk selection logic. Tasks group 3 waits for this.
- WebStorm's exact enablement for Fixup… and Squash Into… (whether the commit must be on the current branch) was not checked against a running WebStorm. This design applies the same rule as the rebase actions.
- Where WebStorm places the squashed commit (at the oldest or the newest selected position) was not checked. This design uses the oldest.
