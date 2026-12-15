# rebase-engine Specification

## Purpose
TBD - created by archiving change rebase-engine. Update Purpose after archive.
## Requirements
### Requirement: Plan model and todo generation
A plan SHALL be `{ base, rows }`, where `base` is the parent of the oldest commit and `rows` lists `{ action, hash, message }` in git todo order (oldest first). `action` SHALL be one of `pick`, `edit`, `reword`, `squash`, `fixup`, `drop`. A pure `todo(plan)` SHALL return one `<action> <full hash>` line per row. A pure `validate(plan)` SHALL reject a `squash` or `fixup` row that has no earlier non-`drop` row, and a `reword` or `squash` row with an empty message. A pure `messages(plan)` SHALL map each `reword` row's hash to its message, and the hash of the last row of each squash group to the message of that group's last `squash` row.

#### Scenario: Todo lines in order
- **WHEN** `todo` gets rows `pick A`, `reword B`, `drop C`
- **THEN** it returns `pick A\nreword B\ndrop C\n` with full hashes

#### Scenario: Squash without a target
- **WHEN** `validate` gets rows `drop A`, `squash B`
- **THEN** it fails with `cannot squash B without a previous commit` (short hash)

#### Scenario: Squash group message key
- **WHEN** `messages` gets rows `pick A`, `squash B` (message `AB`), `fixup C`
- **THEN** it returns `{ C: 'AB' }`

### Requirement: Load a plan
The `rebasePlan` op SHALL take `{ hash }` and return the plan for `hash` up to HEAD, or take `{ onto }` and return the plan for `<onto>..HEAD` with `base` set to `onto`'s commit. Each row SHALL be `pick` with the commit's full message. The result SHALL also hold `pushed: hash[]` for the commits in the range that any remote-tracking branch contains, and `moved`, true when `base` is not the parent of the oldest row. When `moved` is true every row counts as rewritten for the published check. It SHALL fail with `Cannot rebase during <merge|rebase|cherry-pick|revert>` while that operation is in progress, `The commit is not in the current branch` when `hash` is not an ancestor of HEAD, and `Commit <short> has <n> parents` when any commit in the range, `hash` included, does not have exactly one parent.

#### Scenario: Linear range
- **WHEN** `main` has commits `c1`, `c2`, `c3` (newest) and `rebasePlan { hash: c2 }` runs
- **THEN** it returns `base: c1` and rows `pick c2`, `pick c3` with their messages

#### Scenario: Pushed commits are marked
- **WHEN** `origin/main` points at `c2` and `rebasePlan { hash: c2 }` runs
- **THEN** `pushed` is `[c2]`

#### Scenario: Plan onto another branch
- **WHEN** `feat` is checked out with commits `f1`, `f2` on top of `c1`, `main` has `c2` on top of `c1`, and `rebasePlan { onto: 'main' }` runs
- **THEN** it returns `base: <c2 hash>`, rows `pick f1`, `pick f2`, and `moved: true`

#### Scenario: Refusals
- **WHEN** `rebasePlan` runs on a commit of another branch, on a range containing a merge commit, on the root commit, and during a stopped merge
- **THEN** the API answers 400 with `The commit is not in the current branch`, `Commit <short> has 2 parents`, `Commit <short> has 0 parents` and `Cannot rebase during merge`

### Requirement: Run a plan without a terminal
The `rebaseRun` op SHALL take a plan, validate it, and check that its hashes are exactly the commits from `base` to HEAD (otherwise `plan is out of date, reopen the dialog`). It SHALL write each planned message to `<git-path gui-rebase-messages>/<hash>`, then run `git rebase -i --no-autosquash <base>` with `GIT_SEQUENCE_EDITOR` copying the planned todo and a `GIT_EDITOR` that substitutes the planned message for the commit being edited. It SHALL return `{ stopped: true }` when the rebase stopped on an `edit` row, `{ stopped: false }` when it finished, and answer 400 with git's output when it stopped on a conflict.

#### Scenario: Reorder
- **WHEN** the plan for `c2..c3` is `pick c3`, `pick c2`
- **THEN** `git log -2 --format=%s` prints `c2` then `c3`, and the files equal the old HEAD's

#### Scenario: Reword a commit below HEAD
- **WHEN** the plan is `reword c2` with message `better`, `pick c3`
- **THEN** `git log -2 --format=%s` prints `c3` then `better`

#### Scenario: Squash with an edited message and fixup
- **WHEN** `main` has `c1` to `c4` and the plan from `c2` is `pick c2`, `squash c3` with message `two and three`, `fixup c4`
- **THEN** HEAD is one commit on top of `c1`, with message `two and three`, holding the changes of `c2`, `c3` and `c4`

#### Scenario: Drop
- **WHEN** the plan is `pick c2`, `drop c3`
- **THEN** HEAD's subject is `c2` and `c3`'s file change is gone

#### Scenario: Edit stops
- **WHEN** the plan is `edit c2`, `pick c3`
- **THEN** the op returns `{ stopped: true }`, `rebase-merge/` exists, and HEAD is `c2`

#### Scenario: Conflict, then continue keeps a later reword
- **WHEN** the plan is `pick c3`, `reword c2` with message `better`, where moving `c3` first conflicts, and the user resolves, runs `git add`, and calls `repoStateContinue`
- **THEN** the rebase finishes and the reworded commit's subject is `better`

#### Scenario: Unchanged plan
- **WHEN** the plan is every row `pick` in the original order
- **THEN** HEAD's hash is unchanged

#### Scenario: Dirty worktree and stale plan
- **WHEN** `rebaseRun` runs with a modified tracked file, and separately after a new commit was made since `rebasePlan`
- **THEN** the API answers 400 with git's `cannot rebase` error, and with `plan is out of date, reopen the dialog`

#### Scenario: Invalid input
- **WHEN** a row has `action: 'exec'` or `hash: '-x'`
- **THEN** the API answers 400 with `invalid action: exec` or `invalid hash: -x`

### Requirement: Interactive rebase dialog
The log's commit menu SHALL have **Interactively Rebase from Here…** before `Push All up to Here…`. It SHALL be enabled only when the clicked commit has one parent and HEAD reaches it through single-parent commits in the loaded log. It SHALL open a modal titled `Rebasing Commits` listing the range newest first with each row's action, short hash and subject, a toolbar with `Pick`, `Stop to Edit`, `Reword`, `Squash`, `Fixup` and `Drop` acting on the selected rows, and the buttons `Reset`, `Cancel` and `Start Rebasing`. Rows SHALL reorder by drag and by ⌥↑ / ⌥↓. `Squash` and `Fixup` SHALL be disabled for the oldest remaining row. `Reword` and `Squash` SHALL open an inline message editor (prefilled with the commit message, or for Squash with the group's messages joined by a blank line) that ⌘↩ applies and Esc cancels.

#### Scenario: Open from the log
- **WHEN** the user right-clicks `c2` and clicks `Interactively Rebase from Here…`
- **THEN** a `Rebasing Commits` dialog lists `c3` above `c2`, both with action `Pick`

#### Scenario: Disabled across a merge
- **WHEN** a merge commit lies between HEAD and `c2` and the user right-clicks `c2`
- **THEN** `Interactively Rebase from Here…` is disabled

#### Scenario: Reorder with the keyboard and run
- **WHEN** the user selects `c3`, presses ⌥↓, and clicks `Start Rebasing`
- **THEN** the dialog closes, the log's top row is `c2` and the next is `c3`

#### Scenario: Reset restores the plan
- **WHEN** the user drops `c3`, rewords `c2`, and clicks `Reset`
- **THEN** every row is `Pick` in the original order with the original messages

#### Scenario: Conflict leaves the rebase to the banner
- **WHEN** Start Rebasing stops on a conflict
- **THEN** the dialog closes, the error bar shows git's output, and the page refreshes into the rebase state

### Requirement: Interactive rebase service
`install` SHALL call `app.provide('rebase.interactive', fn)`. `fn(onto)` SHALL open the `Rebasing Commits` dialog for the plan from `rebasePlan { onto }`. Start Rebasing SHALL rebase those commits onto `onto` with the same confirms and runner as the log entry.

#### Scenario: Another feature opens the dialog
- **WHEN** `feat` has commits `f1`, `f2` that `main` lacks and a feature calls `app.use('rebase.interactive')('main')`
- **THEN** a `Rebasing Commits` dialog lists `f2` above `f1`, and Start Rebasing leaves `git merge-base --is-ancestor main feat` succeeding

### Requirement: Destructive plans confirm
Before running, a plan that drops commits SHALL confirm with title `Drop Commits` and a message naming each dropped commit's short hash and subject. A plan that rewrites a commit listed in `pushed` SHALL confirm with title `Rebasing Published Commit`, a message naming the pushed commits followed by `Rebasing them would duplicate commits, which is not recommended and most likely unwanted.`, and the button `Rebase Anyway`. Cancel in either confirm SHALL return to the dialog and run nothing.

#### Scenario: Drop confirm names the commit
- **WHEN** the user marks `c3` as `Drop` and clicks `Start Rebasing`
- **THEN** a `Drop Commits` confirm names `c3`'s short hash and subject

#### Scenario: Rewriting pushed history
- **WHEN** `origin/main` contains `c2`, the user rewords `c2` and clicks `Start Rebasing`, then `Cancel`
- **THEN** the `Rebasing Published Commit` confirm named `c2`, and HEAD is unchanged

#### Scenario: Pushed but untouched
- **WHEN** `origin/main` contains `c2` and the user only rewords `c3`
- **THEN** no `Rebasing Published Commit` confirm appears

