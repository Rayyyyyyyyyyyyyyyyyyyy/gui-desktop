# repo-state-banner Specification

## Purpose
TBD - created by archiving change repo-state-banner. Update Purpose after archive.
## Requirements
### Requirement: Detect the in-progress operation
The `repoState` op SHALL report which operation is in progress as `{ op, branch }`. `op` SHALL be `rebase` when `rebase-merge/` or `rebase-apply/` exists (but not `rebase-apply/applying`), else `merge` when `MERGE_HEAD` exists, else `cherry-pick` when `CHERRY_PICK_HEAD` exists, else `revert` when `REVERT_HEAD` exists, else `null`. Each path SHALL be resolved with `git rev-parse --git-path`, so linked worktrees work. `branch` SHALL be the branch being changed: for a rebase the content of `head-name` without `refs/heads/`, otherwise the current branch, and the 8-character HEAD hash when detached. During a rebase stopped on a commit, the result SHALL also hold `stopped: { hash, subject }` read from `REBASE_HEAD`.

#### Scenario: Clean repo
- **WHEN** `repoState` runs on a repo with no operation in progress
- **THEN** it returns `{ op: null }`

#### Scenario: Conflicting merge
- **WHEN** `git merge other` on `main` stopped with a conflict
- **THEN** `repoState` returns `{ op: 'merge', branch: 'main' }`

#### Scenario: Stopped rebase reports the rebased branch
- **WHEN** `git rebase main` on branch `topic` stopped with a conflict
- **THEN** `repoState` returns `{ op: 'rebase', branch: 'topic', stopped: { hash, subject } }` naming the conflicting commit, although HEAD is detached

#### Scenario: Stopped cherry-pick and revert
- **WHEN** `git cherry-pick <hash>` stopped with a conflict, and in a second repo `git revert <hash>` stopped with a conflict
- **THEN** `repoState` returns `op: 'cherry-pick'` for the first and `op: 'revert'` for the second

#### Scenario: Linked worktree
- **WHEN** a merge is stopped inside a worktree made by `git worktree add`
- **THEN** `repoState` called with that worktree as `repo` returns `op: 'merge'`

### Requirement: Banner names the operation
On every refresh the page SHALL show a banner whose text is WebStorm's status text for the state: `Merging <branch>`, `Rebasing <branch>`, `Cherry-picking in <branch>` or `Reverting in <branch>`. The banner SHALL hold exactly these buttons: merge → Abort Merge; rebase → Continue Rebase, Skip Commit, Abort Rebase; cherry-pick → Abort Cherry-Pick; revert → Abort Revert. When `op` is null the banner SHALL be removed.

#### Scenario: Banner appears after a conflicting merge
- **WHEN** a merge of `other` into `main` stops with a conflict and the user presses ⌘R
- **THEN** a banner reads `Merging main` and has one button, `Abort Merge`

#### Scenario: Banner shows rebase buttons
- **WHEN** a rebase of `topic` stops with a conflict and the page refreshes
- **THEN** the banner reads `Rebasing topic` with buttons `Continue Rebase`, `Skip Commit` and `Abort Rebase`

#### Scenario: Banner disappears when the operation ends
- **WHEN** the banner shows `Merging main` and the user runs `git merge --abort` in a terminal, then focuses the window
- **THEN** the banner is gone

### Requirement: Abort actions confirm and name the target
Abort Merge, Abort Rebase, Abort Cherry-Pick and Abort Revert SHALL open a confirm dialog titled `Abort Merge`, `Abort Rebase`, `Abort Cherry-Pick` or `Abort Revert`, with the message `Abort <merge|rebase|cherry-pick|revert> in <branch>?` and an `Abort` button. On OK they SHALL run `git merge --abort`, `git rebase --abort`, `git cherry-pick --abort` or `git revert --abort`, then refresh. Cancel SHALL run nothing.

#### Scenario: Abort a merge
- **WHEN** a merge of `other` into `main` is stopped with a conflict and the user clicks `Abort Merge` in the banner and then `Abort`
- **THEN** `MERGE_HEAD` no longer exists, `git status --porcelain` is empty, HEAD is the pre-merge commit and the banner is gone

#### Scenario: Cancel keeps the merge
- **WHEN** the user clicks `Abort Merge` and then `Cancel`
- **THEN** `MERGE_HEAD` still exists and the banner still reads `Merging main`

#### Scenario: Abort a rebase restores the branch
- **WHEN** a rebase of `topic` is stopped and the user confirms `Abort Rebase`
- **THEN** `git branch --show-current` prints `topic` and `topic` points at its pre-rebase commit

#### Scenario: Abort a cherry-pick and a revert
- **WHEN** a cherry-pick is stopped and the user confirms `Abort Cherry-Pick`, and in another repo a revert is stopped and the user confirms `Abort Revert`
- **THEN** `CHERRY_PICK_HEAD` and `REVERT_HEAD` no longer exist and HEAD is unchanged in each repo

### Requirement: Continue and skip a rebase
Continue Rebase SHALL run `git rebase --continue` with a non-interactive `GIT_EDITOR` that keeps the prepared message. It SHALL not ask for confirmation. Skip Commit drops the stopped commit's changes from the result, so it SHALL first confirm with title `Skip Commit`, message `Skip commit <short hash> "<subject>"?` and button `Skip`, then run `git rebase --skip`. Both SHALL refresh afterwards, also when git fails.

#### Scenario: Continue after resolving
- **WHEN** a rebase of `topic` (one commit) stopped on a conflict in `f.txt`, the user edits `f.txt`, runs `git add f.txt` and clicks `Continue Rebase`
- **THEN** the rebase finishes, `git log -1 --format=%s` prints the original subject, and the banner is gone

#### Scenario: Continue with unresolved conflicts shows git's error
- **WHEN** the rebase is stopped with `f.txt` still unmerged and the user clicks `Continue Rebase`
- **THEN** the error bar shows git's stderr (it contains `git add`), and the banner still reads `Rebasing topic`

#### Scenario: Skip the conflicting commit
- **WHEN** a rebase of `topic` (one commit, subject `t1`) stopped on that commit and the user clicks `Skip Commit`, sees the message naming `t1`, and clicks `Skip`
- **THEN** the rebase finishes, `topic` points at `main`'s head, and the banner is gone

#### Scenario: Cancel skip
- **WHEN** the user clicks `Skip Commit` and then `Cancel`
- **THEN** `rebase-merge/` still exists and the banner still reads `Rebasing topic`

### Requirement: Git menu entries
The Git main menu SHALL show, right after Fetch, a `Merge` submenu with `Abort Merge` (visible only while merging) and a `Rebase` submenu with `Abort Rebase`, `Continue Rebase` and `Skip Commit` (visible only while rebasing). At the end of the menu it SHALL show `Abort Revert` and `Abort Cherry-Pick`, each visible only in its state. They SHALL run the same actions as the banner buttons, including the confirms.

#### Scenario: Rebase submenu during a rebase
- **WHEN** a rebase is stopped and the user opens the Git menu and hovers `Rebase`
- **THEN** the submenu lists `Abort Rebase`, `Continue Rebase`, `Skip Commit` in that order

#### Scenario: Hidden when idle
- **WHEN** no operation is in progress and the user opens the Git menu
- **THEN** none of `Abort Merge`, `Abort Rebase`, `Continue Rebase`, `Skip Commit`, `Abort Cherry-Pick`, `Abort Revert` is visible

#### Scenario: Abort Cherry-Pick from the menu
- **WHEN** a cherry-pick is stopped and the user clicks Git ▸ `Abort Cherry-Pick` and confirms
- **THEN** `CHERRY_PICK_HEAD` no longer exists

### Requirement: Ops validate their input
`repoStateAbort` SHALL accept only `op` ∈ {`merge`, `rebase`, `cherry-pick`, `revert`} and SHALL fail with `no <op> in progress` when that operation is not the current state.

#### Scenario: Unknown op
- **WHEN** `repoStateAbort` is called with `{ op: '--hard' }`
- **THEN** the API answers 400 with `invalid operation: --hard`

#### Scenario: Abort what is not running
- **WHEN** `repoStateAbort` is called with `{ op: 'merge' }` on a clean repo
- **THEN** the API answers 400 with `no merge in progress`

