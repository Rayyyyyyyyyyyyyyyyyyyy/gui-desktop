## Context

The log shows one commit at a time. WebStorm compares any two versions: two commits, a commit with the working tree, or a file with HEAD or with one of its revisions. `feature-modules` is merged. This change is one folder, `features/compare-commits/`, built against `docs/features.md`. Every result goes to `app.showChanges({ title, files, diffFor, commit? })`, which already gives a closable tab, a file list, a diff pane and the `changesBrowser` menu on right-click.

## Goals / Non-Goals

**Goals:**
- All six actions in the proposal, each ending in one `showChanges` call (one per parent for merges).
- One pair of ops covers commit to commit and commit to working tree.

**Non-Goals:**
- Untracked files on the working-tree side. `git diff <commit>` skips them, and so does this feature.
- Rename detection. Like core, everything runs with `--no-renames`.
- Compare with Specified Revision…, Compare with Latest Repository Version, and directory comparison.

## Decisions

1. **Data shape.** `Comparison = { title, from, to: ref | null, files: Change[] }`, where `to: null` means the working tree. The client turns it into `app.showChanges({ title, files, diffFor: (f) => app.api('compareCommitsDiff', { from, to, path: f.path }), commit })`. `Revision = { hash, author, time, subject }`.
2. **Ops.** The list parser is core `parseNameStatus`, imported from `../../git.js`. The diff is split with `ctx.splitDiff`.

   | Op | git |
   |---|---|
   | `compareCommitsFiles { from, to?, paths? }` | `git diff --name-status -z --no-renames <from> [<to>] -- [paths]` |
   | `compareCommitsDiff { from, to?, path }` | `git diff --no-color --no-ext-diff --no-renames --src-prefix=a/ --dst-prefix=b/ <from> [<to>] -- <path>` |
   | `compareCommitsRevisions { path }` | `git log -n 50 --format=%H%x1f%an%x1f%at%x1f%s -- <path>` |
   | core `diff { path }` | reused for Compare with the Same Repository Version |

   `from` and `to` use `ctx.ref`, not `ctx.hash`, so `HEAD` and branch names work and a `-` prefix is still refused.
3. **Actions.**

   | Label | Menu | Enabled | from → to | Title |
   |---|---|---|---|---|
   | `Compare Versions` | `commit` | `ctx.selectedCommits.length === 2` | older → newer (`selectedCommits` is in log order, newest first) | `Compare <old> and <new>` |
   | `Compare with Local` | `commit` | `ctx.selectedCommits.length <= 1` | `ctx.commit` → working tree | `Compare <c> with Local` |
   | `Compare with Local` | `changesBrowser` | files selected | `ctx.commit` → working tree, `paths` = selected | same |
   | `Compare Before with Local` | `changesBrowser` | parent exists, files selected | `ctx.commit.parents[0]` → working tree | `Compare <p> with Local` |
   | `Show Changes to Parents` | `changesBrowser` | visible when `parents.length >= 2` | each parent → `ctx.commit` | `Compare <p> and <m>` |
   | `Compare with the Same Repository Version` | `change` | a tracked file selected | HEAD → working tree via core `diff` | `Compare HEAD with Local` |
   | `Compare with Revision…` | `change` | one file of kind `M` or `D` | picked revision → working tree | `Compare <r> with Local` |

   Short hashes are 8 characters. `commit` is passed to `showChanges` when the right side is a commit (Compare Versions, Show Changes to Parents), so the changes-browser menu in that tab acts on the newer commit.
4. **Menu positions.** Commit menu: both items after `Checkout`, the place WebStorm gives `Vcs.Log.CompareRevisions` (just after Git.Log.ContextMenu.CheckoutBrowse). Changes browser: `Compare with Local` and `Compare Before with Local` after `Show Diff`, `Show Changes to Parents` last. Changes menu: both file items and a trailing `'-'` before `Refresh`. WebStorm puts the two file items under Git ▸ Current File. A submenu here would belong to one feature (`docs/features.md` Limits), so they stay flat.
5. **Compare with Revision… picker.** `app.dialog` with one `radio` field. Options are `{ value: hash, label: '<short> <subject>', hint: '<author>, <YYYY-MM-DD>' }`. The 50-revision cap keeps the dialog short.

## Risks / Trade-offs

- [`ctx.commit` in a changes-browser menu opened from a `showChanges` tab with no `commit` is undefined] → this feature's `enabled` checks guard on `ctx.commit`. Other features' items must do the same. Flagged for the reviewer.
- [Show Changes to Parents opens one tab per parent, while WebStorm groups both parents in one view] → No grouping in `showChanges`. Separate tabs keep each file list exact.
- [Working-tree comparisons of large repos list many files] → Same cost as `git diff --name-status`. No cap.

## Open Questions

- WebStorm's titles for these diff views are not extracted. The `Compare <a> and <b>` / `Compare <a> with Local` titles are this design's choice.
- `showChanges` does not say whether a second call with the same `title` replaces the tab or adds another. This design expects a replace, like `addTab` with the same id.
