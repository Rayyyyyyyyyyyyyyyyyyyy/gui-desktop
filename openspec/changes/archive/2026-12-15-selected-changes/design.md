## Context

WebStorm's changes-browser menu (`Vcs.Log.ChangesBrowser.Popup`) applies or reverse-applies the chosen files of one commit to the working tree, without committing. Core has `Cherry-Pick` and `Revert Commit` for whole commits only. `feature-modules` gives the `changesBrowser` menu with `ctx = { commit, files, showFile }`.

## Goals / Non-Goals

**Goals:**
- `Revert Selected Changes` and `Cherry-Pick Selected Changes` on the selected files of the commit shown in the changes browser.

**Non-Goals:**
- Creating a commit. WebStorm leaves the result as local changes, and so does this.
- Several commits at once. The changes browser shows one commit.
- A merge dialog for conflicts. Markers are left for `conflict-list` / `merge-viewer`.

## Decisions

1. **Data shape.** Input is `{ hash, paths: string[], reverse: boolean }`. Output is `{}`. The patch is built and applied on the server, so it never travels to the page.

2. **Ops** (`features/selected-changes/server.js`; `DIFF` = `--no-color --no-ext-diff --no-renames --binary --src-prefix=a/ --dst-prefix=b/`):

   | Op | Body | git |
   |---|---|---|
   | `selectedChangesApply` | `{ hash, paths, reverse }` | first parent `p0` from `git rev-list --parents -n1 hash --`. Diff: `git diff DIFF p0 hash -- paths`, or for a root commit `git diff-tree -p DIFF --root hash -- paths`. Empty diff → fail `no changes in the selected files`. Touched paths from `git apply --numstat -z -`; tracked subset `git ls-files -z -- paths`; `git add -A -- tracked`; then `git apply --3way [-R] -` |

   The `git add` step is the same as in `patches`: `--3way` implies `--index` and refuses files whose working tree differs from the index (verified). The index carries no user state in this app. A merge commit uses its first parent, which is what the changes browser shows.

   The apply sequence is duplicated from `patches` (about ten lines) instead of shared. `docs/features.md` gives features no way to import each other, and the two changes ship independently.

3. **Client** (`features/selected-changes/client.js`):
   - `app.contribute('changesBrowser', ['-', revert, cherryPick], { anchor: 'after', relativeTo: 'Show Diff' })`. WebStorm's order is Revert, then Cherry-Pick.
   - `visible: (ctx) => !!ctx.commit?.hash && Array.isArray(ctx.commit.parents)`.
   - `run` calls `app.api('selectedChangesApply', { hash: ctx.commit.hash, paths: ctx.files.map((f) => f.path), reverse })` inside `try … finally ctx.app.refresh()`.
   - No confirm dialog: the result is local changes, merged three-way, so nothing is lost.

## Risks / Trade-offs

- [`git add` of touched files changes the index] → invisible in this app's commit model; terminal staging for those files is replaced, as the core commit already does.
- [Other features add items after `Show Diff` too] → the final order among features depends on name order. Each feature checks only its own items in e2e, as `docs/features.md` asks.

## Open Questions

- WebStorm may ask for a target changelist before Cherry-Pick Selected Changes. This app has no changelists, so the step is skipped.
