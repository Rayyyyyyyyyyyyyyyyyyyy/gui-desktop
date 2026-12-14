## ADDED Requirements

### Requirement: List stashes
The `stashList` op SHALL return the stashes newest first as `{ ref, hash, time, branch, message }`. `ref` SHALL be `stash@{n}`. `branch` and `message` SHALL be parsed from the reflog subject (`On <branch>: <message>` or `WIP on <branch>: <message>`).

#### Scenario: Two stashes
- **WHEN** the user stashed with message `first` on `main`, then with message `second`
- **THEN** `stashList` returns `stash@{0}` with message `second` and `stash@{1}` with message `first`, both with branch `main`

#### Scenario: No stashes
- **WHEN** the repo has no `refs/stash`
- **THEN** `stashList` returns `[]`

### Requirement: Stash Changes dialog
Git ▸ Uncommitted Changes ▸ **Stash Changes…** SHALL open a dialog titled `Stash` that shows `Current branch: <branch>`, a `Message:` field, a `Keep index` checkbox and an `Include untracked` checkbox, with the button `Create Stash`. The `stashPush` op SHALL run `git stash push` with `-m <message>` when the message is not empty, `--keep-index` and `--include-untracked` as checked. When there is nothing to stash it SHALL fail with `No local changes to save`.

#### Scenario: Stash a modified file
- **WHEN** `f.txt` is modified and the user stashes with message `wip`
- **THEN** `f.txt` on disk equals `git show HEAD:f.txt`, `git stash list` shows `stash@{0}: On main: wip`, and the Changes tree no longer lists `f.txt`

#### Scenario: Include untracked
- **WHEN** `u.txt` is untracked and the user stashes with `Include untracked` checked
- **THEN** `u.txt` is gone from disk and `git show stash@{0}^3:u.txt` prints its content

#### Scenario: Untracked stays without the checkbox
- **WHEN** only `u.txt` is untracked and the user stashes with `Include untracked` unchecked
- **THEN** the error bar shows `No local changes to save` and `u.txt` is still on disk

### Requirement: Unstash Changes dialog
Git ▸ Uncommitted Changes ▸ **Unstash Changes…** SHALL open a dialog titled `Unstash Changes` that shows `Current branch: <branch>`, a `Stashes:` list (newest selected), a `Pop stash` checkbox, a `Reinstate index` checkbox and an `As new branch:` field, with the button `Apply Stash`. The `stashUnstash` op SHALL run `git stash branch <name> <ref>` when a branch name is given, otherwise `git stash pop|apply [--index] <ref>`. With no stashes the item SHALL show the error `There are no stashes`.

#### Scenario: Apply keeps the stash
- **WHEN** `stash@{0}` holds a change to `f.txt` and the user unstashes it with `Pop stash` unchecked
- **THEN** `f.txt` holds the stashed change and `git stash list` still lists the stash

#### Scenario: Pop removes the stash
- **WHEN** the user unstashes `stash@{0}` with `Pop stash` checked
- **THEN** `f.txt` holds the stashed change and `git stash list` is empty

#### Scenario: As new branch
- **WHEN** the user unstashes `stash@{0}` with `As new branch:` set to `rescue`
- **THEN** `git branch --show-current` prints `rescue`, `f.txt` holds the stashed change, and the stash is gone

#### Scenario: Pop with a conflict keeps the stash
- **WHEN** `f.txt` was committed with a conflicting change after stashing and the user pops `stash@{0}`
- **THEN** the error bar shows git's output (it contains `CONFLICT`), `f.txt` is unmerged, and `git stash list` still lists the stash

#### Scenario: Local changes block the unstash
- **WHEN** `f.txt` has uncommitted edits that the stash would overwrite and the user applies the stash
- **THEN** the error bar shows git's error and `f.txt` keeps the uncommitted edits

### Requirement: Stash tab
The Commit tool window SHALL have a `Stash` tab that lists every stash as `<message>` with its branch and date. Git ▸ Uncommitted Changes ▸ **Show Git Stash** SHALL show that tab. Selecting a stash SHALL open its files in a changes tab titled `stash@{n}`, and clicking a file SHALL show the diff of that file in the stash against the stash's base commit. Untracked files saved with the stash SHALL be listed as added. The list SHALL reload on every refresh.

#### Scenario: Show Git Stash
- **WHEN** one stash exists and the user clicks Git ▸ Uncommitted Changes ▸ `Show Git Stash`
- **THEN** the `Stash` tab is active and lists that stash's message

#### Scenario: Stash files and diff
- **WHEN** the stash changed `f.txt` and saved untracked `u.txt`, and the user selects it and then clicks `f.txt`
- **THEN** a `stash@{0}` tab lists `f.txt` and `u.txt`, and the diff pane shows the change to `f.txt`

#### Scenario: Empty tab
- **WHEN** there are no stashes and the user opens the `Stash` tab
- **THEN** it reads `No stashes`

### Requirement: Stash tab menu
Right-clicking a stash in the `Stash` tab SHALL open a menu with `Pop`, `Apply`, `Unstash…`, `Drop` and `Clear`, in WebStorm order. Pop and Apply SHALL run `stashUnstash` on that stash without `--index`. `Unstash…` SHALL open the Unstash Changes dialog with that stash selected. `Drop` (also ⌫ in the tab) SHALL confirm with title `Remove Stash stash@{n}?` and message `Do you want to remove stash@{n}?` followed by the stash message, then run `git stash drop <ref>`. `Clear` SHALL confirm with title `Remove All Stashes?` and message `Remove all stashes? This cannot be undone.`, then run `git stash clear`.

#### Scenario: Drop after confirm
- **WHEN** two stashes exist and the user right-clicks `stash@{1}` (`first`), clicks `Drop` and confirms
- **THEN** `git stash list` lists only the stash with message `second`

#### Scenario: Cancel drop
- **WHEN** the user clicks `Drop` and then `Cancel`
- **THEN** `git stash list` is unchanged

#### Scenario: Clear after confirm
- **WHEN** two stashes exist and the user clicks `Clear` and confirms
- **THEN** `git stash list` is empty and the tab reads `No stashes`

### Requirement: Stash ops validate their input
Every op that takes a stash SHALL accept only `ref` matching `stash@{<n>}` and fail with `invalid stash: <ref>` otherwise. A branch name SHALL pass `ref()`, and a path SHALL pass `relPath()`.

#### Scenario: Invalid stash ref
- **WHEN** `stashDrop` is called with `{ ref: '--all' }`
- **THEN** the API answers 400 with `invalid stash: --all`

#### Scenario: Invalid branch and path
- **WHEN** `stashUnstash` is called with `branch: '-x'` and `stashDiff` with `path: '/etc/passwd'`
- **THEN** the API answers 400 with `invalid ref: -x` and `invalid path: /etc/passwd`
