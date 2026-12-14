## Context

WebStorm's branch menu can compare a branch with the current one (commits on each side, plus the files) and diff a branch against the working tree. The Git menu does the same for a typed branch or tag. `feature-modules` is merged. This change is one folder, `features/compare-branches/`, built against `docs/features.md`. The client object is `app`.

## Goals / Non-Goals

**Goals:**
- `Compare with '<current>'`, `Show Diff with Working Tree` and `Compare with Branch or Tag…`, with WebStorm's labels and section texts.

**Non-Goals:**
- Swapping sides inside the tab, and the "Not Cherry-Picked Commits" deep compare.
- WebStorm's branch-and-tag search popup. A text field replaces it.
- Untracked files on the working-tree side, and rename detection (`--no-renames`, like core).

## Decisions

1. **Data shape.** `BranchCompare = { branch, current, only: CommitRow[], missing: CommitRow[], files: Change[] }`. `only` holds the commits in `branch` but not in `current`, and `missing` the reverse. `CommitRow` is the core log row (`parseLog`).
2. **Ops.** `parseLog`, `LOG_FORMAT` and `parseNameStatus` come from `../../git.js`. Diffs are split with `ctx.splitDiff`.

   | Op | git |
   |---|---|
   | `compareBranchesCommits { from, to }` | `git log --topo-order -n 1000 --format=<LOG_FORMAT> <from>..<to> --` |
   | `compareBranchesFiles { from, to? }` | `git diff --name-status -z --no-renames <from> [<to>] --` |
   | `compareBranchesDiff { from, to?, path }` | `git diff --no-color --no-ext-diff --no-renames --src-prefix=a/ --dst-prefix=b/ <from> [<to>] -- <path>` |

   `from` and `to` pass `ctx.ref` before the `..` range is built. The files diff is tip to tip (`<current> <branch>`), not from the merge base.
3. **Compare tab.** `Compare with '<current>'` builds a `BranchCompare` with two `compareBranchesCommits` calls (`current..branch` and `branch..current`) and one `compareBranchesFiles { from: current, to: branch }`. It opens `app.addTab('git', { id: 'compare:<branch>:<current>', title: 'Compare: <branch> and <current>', closable: true, render })` and then `app.showTab`. The tab is created on open. When its panel is still connected, the feature only calls `showTab`. Section headers use WebStorm's strings `Commits that exist in {0} but don't exist in {1}` and `{0} contains all commits from {1}`. A file click draws `compareBranchesDiff` with `app.renderDiff` inside the tab. Repo strings go through `app.esc` and handlers through `app.run`.
4. **Working-tree compare.** `Show Diff with Working Tree` and `Compare with Branch or Tag…` call `compareBranchesFiles { from: ref }` and `app.showChanges({ title: 'Compare <ref> with Local', files, diffFor: (f) => app.api('compareBranchesDiff', { from: ref, path: f.path }) })`. The title matches compare-commits' `Compare <x> with Local`.
5. **Menu contributions.**

   | Menu | Item | Visible | Position |
   |---|---|---|---|
   | `branch` | `` (ctx) => `Compare with '${ctx.current}'` `` | `ctx.current` set and `ctx.branch.name !== ctx.current` | `{ anchor: 'before', relativeTo: 'Update' }`, with a trailing `'-'` |
   | `branch` | `Show Diff with Working Tree` | `ctx.branch.name !== ctx.current` | same group |
   | `main` | `'-'`, `Compare with Branch or Tag…` | always | last |

   WebStorm's `Git.Branch` order puts `Compare with` and `Show Diff with Working Tree` after the rebase and merge group and before Update. Core's `Rebase`/`Merge` labels are functions, so the anchor is `Update`, a plain string. The Git menu item opens `app.dialog({ title: 'Compare with Branch or Tag', fields: [{ name: 'ref', type: 'text', label: 'Branch or tag:', value: '' }], ok: 'Compare' })`. The typed ref goes to the server unchanged, so `ctx.ref` is the only check.
6. **Refresh.** `app.onRefresh` rebuilds connected `Compare:` panels. On failure the error goes to `app.showError` and the old content stays.

## Risks / Trade-offs

- [The three ops repeat about 15 lines of compare-commits' ops] → Both changes run in parallel and may only add their own folder, and op names must be unique. Merge them in a later cleanup if both land.
- [Tip-to-tip files include changes made on `current` since the branch point] → Matches the commit sections, which also show both sides. See Open Questions.
- [`--topo-order -n 1000` on a long-lived branch] → Same cap as the core log. Add a `shortcut:` comment.

## Open Questions

- WebStorm's Files view for branch compare may diff from the merge base (three-dot) rather than tip to tip. Not confirmed from the jars. This design uses tip to tip.
- WebStorm names the tab `Compare` with the suffix `{0} and {1}`. Which branch is `{0}` is not confirmed. This design puts the compared branch first.
- WebStorm's `Compare with Branch or Tag…` acts on the editor's current file or directory. This app has no current file, so it compares the whole working tree, the same as invoking it on the project root.
