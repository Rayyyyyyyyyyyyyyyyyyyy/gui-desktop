# pull-merge-rebase-dialogs Specification

## Purpose
TBD - created by archiving change pull-merge-rebase-dialogs. Update Purpose after archive.
## Requirements
### Requirement: Git menu entries
The Git menu (`main`) SHALL show `Pull…` right after `Update Project`; a separator, `Merge…` and `Rebase…` right after `Fetch`; and `Reset HEAD…` right after `New Tag…`.

#### Scenario: Menu order
- **WHEN** the user clicks the Git toolbar button
- **THEN** `Pull…` follows `Update Project`, `Merge…` and `Rebase…` follow `Fetch` after a separator, and `Reset HEAD…` follows `New Tag…`

### Requirement: Pull dialog
`Pull…` SHALL open a dialog titled `Pull to <current branch>` (`Pull` when detached) with a remote choice, a branch field and one option among `No options`, `--rebase`, `--ff-only`, `--no-ff`, `--squash`, each with WebStorm's description as its hint. The remote defaults to the upstream's remote, else the first remote. The branch defaults to the upstream's branch, else the current branch name. OK SHALL run `git pull <--rebase | --no-rebase> [--ff-only | --no-ff | --squash] <remote> <branch>` and refresh, also on failure.

#### Scenario: Pull with --ff-only
- **WHEN** `main` tracks `origin/main`, `origin/main` is 1 commit ahead, and the user picks `--ff-only` and OK
- **THEN** local `main` equals `origin/main` and the log's top row shows the pulled subject

#### Scenario: --ff-only on diverged branches
- **WHEN** local and remote `main` each have a commit the other lacks and the user picks `--ff-only`
- **THEN** the error bar shows `fatal: Not possible to fast-forward, aborting.` and HEAD is unchanged

#### Scenario: Pull with --rebase
- **WHEN** local `main` has commit `L`, `origin/main` has commit `R`, and the user picks `--rebase`
- **THEN** `git log --format=%s -2` prints `L` then `R` and no merge commit exists

#### Scenario: Pull conflict
- **WHEN** the default option is used and both sides changed the same line of `f`
- **THEN** the error bar shows git's `CONFLICT (content): Merge conflict in f` output and `MERGE_HEAD` exists

#### Scenario: Empty branch
- **WHEN** the user clears the branch field and presses OK
- **THEN** the error bar shows `Specify branch` and nothing is fetched

### Requirement: Merge dialog
`Merge…` SHALL open a dialog titled `Merge into <current branch>` with a branch field, one option among `No options`, `--no-ff`, `--ff-only`, `--squash` (hints from WebStorm), and a `Commit message:` field. OK SHALL run `git merge [--no-ff | --ff-only | --squash] [-m <message>] <branch>`, with `-m` only for a non-empty message, then refresh, also on failure.

#### Scenario: --no-ff with a message
- **WHEN** `side` is 1 commit ahead of `main` and the user merges `side` with `--no-ff` and message `Merge side`
- **THEN** HEAD is a merge commit with 2 parents and subject `Merge side`

#### Scenario: --squash
- **WHEN** the user merges `side` with `--squash`
- **THEN** HEAD is unchanged, `side`'s file changes appear in the Changes tree, and no `MERGE_HEAD` exists

#### Scenario: Merge conflict
- **WHEN** `main` and `side` changed the same line and the user merges `side`
- **THEN** the error bar shows git's CONFLICT output and `MERGE_HEAD` exists

#### Scenario: Unknown branch
- **WHEN** the user merges `nope`
- **THEN** the error bar shows git's `merge: nope - not something we can merge`

### Requirement: Rebase dialog
`Rebase…` SHALL open a dialog titled `Rebase` with fields `new base (branch or hash)` and `source branch` (optional), a `--interactive` checkbox, and an OK button `Rebase`. The checkbox SHALL be present only when `app.use('rebase.interactive')` is defined when the dialog opens. OK without `--interactive` SHALL call the core op `rebase { onto, branch? }` and refresh, also on failure. OK with `--interactive` SHALL check out the source branch when one is given, then call `app.use('rebase.interactive')(onto)`.

#### Scenario: Rebase the current branch
- **WHEN** `feat` is checked out, `main` has a commit `feat` lacks, and the user enters `main` as new base
- **THEN** `git merge-base --is-ancestor main feat` succeeds

#### Scenario: Rebase another branch
- **WHEN** `main` is checked out and the user enters new base `main` and source branch `feat`
- **THEN** `feat` is checked out and rebased onto `main`

#### Scenario: Interactive hands off to the rebase engine
- **WHEN** `rebase-engine` is installed, `feat` is checked out, and the user enters `main`, checks `--interactive` and clicks `Rebase`
- **THEN** the `Rebasing Commits` dialog opens with `feat`'s commits that `main` lacks

#### Scenario: No interactive option without the engine
- **WHEN** no feature provides `rebase.interactive` and the user opens `Rebase…`
- **THEN** the dialog has no `--interactive` checkbox

#### Scenario: Rebase conflict
- **WHEN** both sides changed the same line
- **THEN** the error bar shows git's message and `.git/rebase-merge` exists

### Requirement: Reset HEAD dialog
`Reset HEAD…` SHALL open a dialog titled `Reset Head` with a `To Commit:` field (default `HEAD`) and a `Reset Type:` choice of `Soft`, `Mixed`, `Hard`, `Keep` (default `Mixed`) with the same hints as `Reset Current Branch to Here…`. The server SHALL resolve the field to a commit, then run `git reset --<mode> <hash>`. `Hard` SHALL first ask a confirm dialog that names the target: title `Reset to '<ref>'?`, text `Local changes will be lost.`, OK `Reset`.

#### Scenario: Mixed to HEAD~1
- **WHEN** HEAD has a parent and the user resets to `HEAD~1` with `Mixed`
- **THEN** HEAD equals the old `HEAD~1` and the old commit's changes appear in the Changes tree

#### Scenario: Hard asks first
- **WHEN** `a.txt` has a local change and the user picks `Hard` to `HEAD`
- **THEN** a confirm titled `Reset to 'HEAD'?` opens, and after OK `a.txt` equals its HEAD content

#### Scenario: Hard cancelled
- **WHEN** the user cancels that confirm
- **THEN** `a.txt` keeps its local change

#### Scenario: Unknown commit
- **WHEN** the user enters `nope`
- **THEN** the error bar shows `The specified commit expression did not pass validation.` and HEAD is unchanged

### Requirement: Op input validation
The ops SHALL validate refs and remotes with `ctx.ref` after rejecting empty values with `Specify branch` (pull, merge), modes against their fixed lists, and `message` as a string.

#### Scenario: Option-like ref
- **WHEN** `dialogMerge` is called with `name: '--orphan'`
- **THEN** the API answers 400 with `invalid ref: --orphan`

#### Scenario: Unknown mode
- **WHEN** `dialogMerge` is called with `mode: 'octopus'`
- **THEN** the API answers 400 with `invalid merge mode: octopus`

