# rebase-log-actions Specification

## Purpose
TBD - created by archiving change rebase-log-actions. Update Purpose after archive.
## Requirements
### Requirement: Log menu items and enablement
The log's commit menu SHALL show `Fixup…`, `Squash Into…`, `Drop Commits` and `Squash Commits…` right after `Edit Commit Message…`, in that order. Each SHALL be enabled only when every commit in `ctx.selectedCommits` has exactly one parent and HEAD reaches the oldest selected commit through single-parent commits in the loaded log. In addition: `Fixup…` and `Squash Into…` need exactly one selected commit, `Drop Commits` needs at least one (its label is `Drop Commit` for one), and `Squash Commits…` needs at least two.

#### Scenario: Items in order
- **WHEN** the user right-clicks a commit of the current branch
- **THEN** the menu shows `Edit Commit Message…`, `Fixup…`, `Squash Into…`, `Drop Commit`, `Squash Commits…` in that order

#### Scenario: Squash Commits needs two
- **WHEN** one commit is selected
- **THEN** `Squash Commits…` is disabled, and after ⌘-clicking a second commit of the branch it is enabled

#### Scenario: Not on the current branch
- **WHEN** the user right-clicks a commit that only `other` contains
- **THEN** `Fixup…`, `Squash Into…`, `Drop Commit` and `Squash Commits…` are disabled

#### Scenario: Merge commit in the selection
- **WHEN** the selection includes a merge commit
- **THEN** `Drop Commits` and `Squash Commits…` are disabled

### Requirement: Drop Commits
Drop Commits SHALL load the plan from the oldest selected commit with `rebasePlan`, mark the selected rows `drop`, and run it through the rebase engine, including the engine's `Drop Commits` confirm that names each commit.

#### Scenario: Drop two commits
- **WHEN** `main` has `c1` to `c4`, the user selects `c2` and `c3`, clicks `Drop Commits` and confirms
- **THEN** `git log --format=%s` prints `c4`, `c1`, and the files of `c2` and `c3` are gone

#### Scenario: Cancel the drop
- **WHEN** the user clicks `Drop Commit` on `c3` and then `Cancel`
- **THEN** HEAD's hash is unchanged

#### Scenario: Drop during a merge
- **WHEN** a merge is stopped with a conflict and the user clicks `Drop Commit` on `c3`
- **THEN** the error bar shows `Cannot rebase during merge` and HEAD's hash is unchanged

### Requirement: Squash Commits
Squash Commits… SHALL open a dialog titled `Squashed Commit Message` with the label `Edit message for squashed commit` and a message box prefilled with the selected commits' messages, oldest first, joined by a blank line. On OK it SHALL build a plan in which the oldest selected commit is `reword`ed to that message and the other selected commits are moved right after it as `fixup`. Unselected commits keep their order. Cancel SHALL run nothing.

#### Scenario: Squash two adjacent commits
- **WHEN** the user selects `c3` and `c4`, clicks `Squash Commits…`, and confirms the message `three+four`
- **THEN** HEAD's subject is `three+four`, its parent is `c2`, and the tree equals the old HEAD's

#### Scenario: Squash non-adjacent commits
- **WHEN** the user selects `c2` and `c4` (not `c3`) and confirms the message `two+four`
- **THEN** `git log --format=%s` prints `c3`, `two+four`, `c1`, and the tree equals the old HEAD's

#### Scenario: Squash conflict
- **WHEN** moving `c4` next to `c2` conflicts with `c3`
- **THEN** the error bar shows git's output and the page shows the rebase state from `repo-state-banner`

### Requirement: Edit Commit Message for older commits
This feature SHALL replace core's `Edit Commit Message…` with `contribute('commit', [item], { anchor: 'replace', relativeTo: 'Edit Commit Message…' })`, so the menu shows one item in core's position. It SHALL be enabled for HEAD and for a single selected commit below HEAD that passes the enablement rule. It SHALL open a dialog titled `Edit Commit Message` with the message `Edit message for commit <short hash> by <author>` and the full message prefilled. On OK it SHALL run a plan that `reword`s only that commit. For HEAD it SHALL keep core's behaviour: prefill from core op `headMessage` and amend with core op `reword`.

#### Scenario: Reword a commit below HEAD
- **WHEN** the user right-clicks `c2`, clicks `Edit Commit Message…`, and submits `two, better`
- **THEN** `git log --format=%s` prints `c4`, `c3`, `two, better`, `c1`, and the tree equals the old HEAD's

#### Scenario: One item, HEAD still amends
- **WHEN** the user right-clicks HEAD `c4`
- **THEN** the menu has exactly one `Edit Commit Message…`, and submitting `four, better` makes HEAD's subject `four, better` with parent `c3`

#### Scenario: Reword a pushed commit asks first
- **WHEN** `origin/main` contains `c2`, and the user rewords `c2` and clicks `Cancel` in `Rebasing Published Commit`
- **THEN** HEAD's hash is unchanged

#### Scenario: Empty message
- **WHEN** the user clears the message and submits
- **THEN** the error bar shows `commit message is empty` and HEAD's hash is unchanged

### Requirement: Fixup and Squash Into
`Fixup…` SHALL call `app.setMessage('fixup! <subject of the clicked commit>')` and then `app.focusMessage()`. `Squash Into…` SHALL do the same with `squash! <subject>`. Neither SHALL change the repo. The user then commits the checked changes as usual.

#### Scenario: Fixup prefills the message
- **WHEN** the user right-clicks `c2` (subject `two`) and clicks `Fixup…`
- **THEN** the Commit tab is shown, the message box reads `fixup! two` and has focus, and HEAD's hash is unchanged

#### Scenario: Squash Into then commit
- **WHEN** `f.txt` is modified and checked, the user clicks `Squash Into…` on `c2`, then `Commit`
- **THEN** HEAD's subject is `squash! two`

