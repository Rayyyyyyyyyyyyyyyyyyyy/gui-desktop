# conflict-list Specification

## Purpose
TBD - created by archiving change conflict-list. Update Purpose after archive.
## Requirements
### Requirement: List conflicted files
The `conflictList` op SHALL return every unmerged path from `git ls-files -u -z` as `{ path, yours, theirs }`, sorted by path. `yours` and `theirs` SHALL each be `Modified` when that side has a stage and `Deleted` when it has none. "Yours" SHALL mean the current branch's side, except during a rebase, where it SHALL mean the commit being rebased (git's stage 3), as in WebStorm.

#### Scenario: Both modified
- **WHEN** `git merge other` stops with a conflict in `f.txt` that both branches edited
- **THEN** `conflictList` returns `[{ path: 'f.txt', yours: 'Modified', theirs: 'Modified' }]`

#### Scenario: Deleted by them
- **WHEN** `main` edited `g.txt`, `other` deleted it, and `git merge other` stops
- **THEN** `conflictList` returns `{ path: 'g.txt', yours: 'Modified', theirs: 'Deleted' }`

#### Scenario: Sides swap during a rebase
- **WHEN** `topic` deleted `g.txt`, `main` edited it, and `git rebase main` on `topic` stops on that commit
- **THEN** `conflictList` returns `{ path: 'g.txt', yours: 'Deleted', theirs: 'Modified' }`

#### Scenario: No conflicts
- **WHEN** `conflictList` runs on a repo with no unmerged paths
- **THEN** it returns `[]`

### Requirement: Merge Conflicts group in the Changes tree
While any path is unmerged, the Changes tree SHALL show a `Merge Conflicts` group above `Changes` that lists those paths with no checkbox, and SHALL not list them under `Changes`. The group SHALL be added with `app.addChangesGroup({ id: 'conflicts', title: 'Merge Conflicts', order: 'first', checkable: false, match })`. The group SHALL disappear when no path is unmerged.

#### Scenario: Conflicted file moves to its own group
- **WHEN** a merge stops with conflicts in `f.txt` and `g.txt` and the page refreshes
- **THEN** a `Merge Conflicts` group lists `f.txt` and `g.txt`, and the `Changes` group lists neither

#### Scenario: Group goes away after resolving
- **WHEN** the user accepts a side for every conflicted file
- **THEN** the `Merge Conflicts` group is gone and the files appear under `Changes` with checkboxes

### Requirement: Resolve Conflicts dialog
**Resolve Conflicts…** SHALL open a modal titled `Conflicts` with a table of the conflicted files (columns `Name`, `Yours`, `Theirs`) and the buttons `Accept Yours`, `Accept Theirs`, `Merge…` and `Close`. ⌘-click and ⇧-click SHALL select several rows. Accept Yours and Accept Theirs SHALL act on the selected rows, reload the table, and close the dialog when no conflict remains. `Merge…` SHALL be enabled only when exactly one row is selected, both sides are `Modified`, and `app.use('merge.tool')` is defined (see Merge tool service).

#### Scenario: Accept Theirs from the dialog
- **WHEN** `f.txt` conflicts and the user opens Git ▸ `Resolve Conflicts…`, selects `f.txt` and clicks `Accept Theirs`
- **THEN** `f.txt` on disk equals `git show other:f.txt`, `git ls-files -u` is empty, and the dialog closes

#### Scenario: Partial resolution keeps the dialog open
- **WHEN** `f.txt` and `g.txt` conflict and the user accepts Yours for `f.txt` only
- **THEN** the table lists only `g.txt` and the dialog stays open

#### Scenario: Merge… disabled without a merge tool
- **WHEN** no feature provides `merge.tool` and the user selects `f.txt` in the dialog
- **THEN** `Merge…` is disabled

#### Scenario: Accept fails
- **WHEN** `f.txt` is resolved in a terminal while the dialog is open and the user clicks `Accept Yours` for it
- **THEN** the error bar shows `not in conflict: f.txt` and the table reloads without `f.txt`

### Requirement: Accept Yours and Accept Theirs
The `conflictAccept` op SHALL take `{ paths, side }` with `side` ∈ {`yours`, `theirs`}. For each path it SHALL check the path is unmerged, then: when the chosen side has a stage, write that stage to the worktree (`git checkout --ours|--theirs -- path`) and stage it (`git add -- path`); when the chosen side deleted the file, remove it (`git rm -q -- path`). During a rebase it SHALL swap the stage as described in List conflicted files.

#### Scenario: Accept Yours on both modified
- **WHEN** `f.txt` conflicts after `git merge other` on `main` and `conflictAccept { paths: ['f.txt'], side: 'yours' }` runs
- **THEN** `f.txt` on disk equals `git show main:f.txt` and `git diff --cached --name-only` does not list `f.txt` as unmerged

#### Scenario: Accept the deleting side
- **WHEN** `g.txt` was deleted by them and `conflictAccept { paths: ['g.txt'], side: 'theirs' }` runs
- **THEN** `g.txt` is gone from disk and from `git ls-files`

#### Scenario: Accept Yours during a rebase keeps the rebased commit
- **WHEN** a rebase of `topic` onto `main` stops on `f.txt` and `conflictAccept { paths: ['f.txt'], side: 'yours' }` runs
- **THEN** `f.txt` on disk equals `topic`'s version of the file

#### Scenario: Invalid input
- **WHEN** `conflictAccept` is called with `side: 'both'`, with `paths: ['../x']`, or with a path that is not unmerged
- **THEN** the API answers 400 with `invalid side: both`, `invalid path: ../x` or `not in conflict: <path>`

### Requirement: Conflicts group in the Changes menu
Right-clicking files in the Changes tree SHALL show, at the top of the menu and followed by a separator, `Merge…`, `Accept Theirs` and `Accept Yours`, in WebStorm order, only when every selected file is unmerged. Accept Theirs and Accept Yours SHALL run `conflictAccept` on the selected files and refresh. `Merge…` SHALL follow the same enablement as the dialog's `Merge…`.

#### Scenario: Menu on a conflicted file
- **WHEN** the user right-clicks the conflicted `f.txt`
- **THEN** the menu starts with `Merge…`, `Accept Theirs`, `Accept Yours`, then a separator

#### Scenario: Hidden for ordinary files
- **WHEN** the user right-clicks a modified file that is not unmerged
- **THEN** none of `Merge…`, `Accept Theirs`, `Accept Yours` is shown

### Requirement: Resolve Conflicts in the Git menu
The Git main menu SHALL show `Resolve Conflicts…` after Fetch (and after the Merge ▸ and Rebase ▸ groups when present). It SHALL be enabled only when at least one path is unmerged.

#### Scenario: Disabled without conflicts
- **WHEN** no path is unmerged and the user opens the Git menu
- **THEN** `Resolve Conflicts…` is visible and disabled

### Requirement: Merge tool service
Merge… in the dialog and the menu SHALL get the merge tool with `app.use('merge.tool')` at call time. The service is `async (path) => boolean`, which resolves true when the file was resolved. Merge… SHALL call it and then reload, and SHALL be disabled while `app.use('merge.tool')` is undefined.

#### Scenario: A provided tool enables Merge…
- **WHEN** a test feature calls `app.provide('merge.tool', fn)` and the user selects the both-modified `f.txt`
- **THEN** `Merge…` is enabled, and clicking it calls `fn('f.txt')`

### Requirement: Commit a resolved merge
The core `commit` op SHALL keep `MERGE_HEAD` when a merge is in progress and no path is unmerged. In that case it SHALL skip the index reset, stage the selected whole files with `git add -A -- paths`, and run `git commit -q -m <message>`, so the commit has two parents. It SHALL accept an empty file selection. It SHALL refuse hunk selections with `partial commit is not possible during a merge` and amend with `cannot amend during a merge`. With unmerged paths, or during a rebase, cherry-pick or revert, it SHALL keep refusing with `merge/rebase in progress: finish it in the terminal`.

#### Scenario: Merge commit after resolving
- **WHEN** `git merge other` stopped on `f.txt`, the user accepts Theirs and commits `f.txt` with message `merge other`
- **THEN** `git log -1 --format=%P` prints two hashes, the second is `other`'s head, `MERGE_HEAD` is gone, and `git status --porcelain` is empty

#### Scenario: Unresolved merge still refused
- **WHEN** `f.txt` is still unmerged and the user commits
- **THEN** the API answers 400 with `merge/rebase in progress: finish it in the terminal` and `MERGE_HEAD` still exists

#### Scenario: Partial commit refused during a merge
- **WHEN** a merge is resolved and the commit sends `f.txt` with a `hunks` list
- **THEN** the API answers 400 with `partial commit is not possible during a merge` and `MERGE_HEAD` still exists

#### Scenario: Cherry-pick stays refused
- **WHEN** a cherry-pick stopped and its conflict was resolved with `git add`, and the user commits
- **THEN** the API answers 400 with `merge/rebase in progress: finish it in the terminal`

