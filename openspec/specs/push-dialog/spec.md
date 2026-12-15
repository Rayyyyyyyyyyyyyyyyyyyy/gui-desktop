# push-dialog Specification

## Purpose
TBD - created by archiving change push-dialog. Update Purpose after archive.
## Requirements
### Requirement: Every push entry point opens the Push dialog
The feature SHALL replace `app.push` with a function that opens the Push dialog. The toolbar Push button, ⌘⇧K, Git ▸ `Push…` and `Commit and Push` SHALL therefore all open it. Nothing SHALL be pushed until the user confirms.

#### Scenario: Shortcut opens the dialog
- **WHEN** branch `main` tracks `origin/main`, has one unpushed commit `feat: one`, and the user presses ⌘⇧K
- **THEN** a dialog titled `Push Commits to <repo folder name>` opens, lists `feat: one`, and `git ls-remote origin main` still shows the old hash

#### Scenario: Commit and Push
- **WHEN** the user checks a file, types `feat: two` and clicks `Commit and Push`
- **THEN** the commit is created and the Push dialog opens listing `feat: two`

#### Scenario: Git menu
- **WHEN** the user picks Git ▸ `Push…`
- **THEN** the Push dialog opens

### Requirement: Outgoing commits and target
The dialog SHALL show one row for the current branch as `<branch> → <remote> : <target>`. The target defaults to the upstream (remote and branch). Without an upstream it defaults to the first remote and the same branch name. The remote SHALL be a choice among the configured remotes and the target branch an editable text field. When `refs/remotes/<remote>/<target>` does not exist, the row SHALL mark the target `New`. The commit list SHALL show the commits that the push would send: `<remote>/<target>..<branch>`, or for a new target the commits of `<branch>` not on any branch of `<remote>`. Editing the target SHALL recompute the list.

#### Scenario: Upstream defaults
- **WHEN** `main` tracks `origin/main` and is 2 commits ahead
- **THEN** the row reads `main → origin : main` and the list holds exactly those 2 subjects, newest first

#### Scenario: New branch without upstream
- **WHEN** branch `feat` has no upstream, was created from `main` (already on `origin`), and has 1 own commit
- **THEN** the row reads `feat → origin : feat` with `New`, and the list holds only that 1 commit

#### Scenario: Edit the target
- **WHEN** the user changes the target text to `release`, which does not exist on `origin`
- **THEN** the row shows `New` and the list shows the commits of the branch not on `origin`

#### Scenario: Nothing to push
- **WHEN** `main` equals `origin/main`
- **THEN** the list shows `Nothing to push` and the `Push` button stays enabled

### Requirement: Commit files on selection
Selecting a commit in the list SHALL show its changed files. Clicking a file SHALL show that file's diff for the commit inside the dialog.

#### Scenario: Show files and diff
- **WHEN** the user selects outgoing commit `feat: one`, which changed `a.txt`
- **THEN** `a.txt` is listed with its kind colour, and clicking it shows the commit's diff of `a.txt` side by side in the dialog

### Requirement: Push
`Push` SHALL run `git push [-u] <remote> refs/heads/<branch>:refs/heads/<target>`, with `-u` when the branch has no upstream. A `Push tags` checkbox SHALL add `--tags` when its choice is `All` and `--follow-tags` when it is `Current Branch`. On success the dialog SHALL close and the app SHALL refresh. On failure the dialog SHALL close, the error bar SHALL show git's message, and the app SHALL refresh.

#### Scenario: Push sets upstream
- **WHEN** `feat` has no upstream and the user clicks `Push`
- **THEN** `refs/heads/feat` on the remote equals local `feat`, and `git rev-parse --abbrev-ref feat@{u}` prints `origin/feat`

#### Scenario: Push to an edited target
- **WHEN** the user sets the target to `release` and clicks `Push`
- **THEN** the remote has `refs/heads/release` at local HEAD and `refs/heads/feat` is unchanged on the remote

#### Scenario: Push tags, all
- **WHEN** a lightweight tag `v1` exists locally, `Push tags` is checked with `All`, and the user clicks `Push`
- **THEN** `git ls-remote --tags origin` lists `refs/tags/v1`

#### Scenario: Rejected
- **WHEN** the remote `main` has a commit the local branch lacks and the user clicks `Push`
- **THEN** the error bar shows git's `rejected` message and the remote `main` is unchanged

### Requirement: Force Push with lease and confirmation
The dialog SHALL offer `Force Push` in a dropdown on the `Push` button, as in WebStorm, not as a separate button. Choosing it SHALL first open a confirm dialog titled `Force Push` with the text `You're going to force push to <remote>/<target>. It may overwrite commits at the remote. Are you sure you want to proceed?` and an OK button `Force Push`. Confirming SHALL run the push with `--force-with-lease`. Cancelling SHALL push nothing.

#### Scenario: Force push after amend
- **WHEN** the pushed HEAD of `main` was amended locally, `origin/main` is up to date, and the user opens the `Push` dropdown, picks `Force Push` and confirms
- **THEN** the remote `main` equals the amended local commit

#### Scenario: Cancel the confirm
- **WHEN** the user picks `Force Push` from the `Push` dropdown and presses Esc in the confirm
- **THEN** the remote `main` is unchanged and the Push dialog is still open

#### Scenario: No separate Force Push button
- **WHEN** the Push dialog is open
- **THEN** its button row holds `Push` (with its dropdown) and `Cancel`, and no `Force Push` button

#### Scenario: Stale lease
- **WHEN** someone else pushed to `main` after the last fetch and the user force pushes
- **THEN** the error bar shows git's `stale info` rejection and the remote keeps the other commit

### Requirement: States that cannot push
Opening the dialog SHALL fail with a message in the error bar, and no dialog, when HEAD is detached (`Cannot push: HEAD is detached`), when HEAD is unborn (`Empty repository`), or when no remote is configured (`no remote configured`).

#### Scenario: Detached HEAD
- **WHEN** HEAD is detached and the user presses ⌘⇧K
- **THEN** the error bar shows `Cannot push: HEAD is detached` and no dialog opens

#### Scenario: No remote
- **WHEN** the repo has no remote and the user clicks the toolbar Push
- **THEN** the error bar shows `no remote configured`

### Requirement: Op input validation
`pushPreview` and `pushRun` SHALL validate `remote` and `target` with `ctx.ref`, `tags` as one of `none`, `all`, `current`, and `force` as a boolean.

#### Scenario: Option-like target
- **WHEN** `pushRun` is called with `target: '--delete'`
- **THEN** the API answers 400 with `invalid ref: --delete`

#### Scenario: Unknown tags mode
- **WHEN** `pushRun` is called with `tags: 'some'`
- **THEN** the API answers 400 with `invalid tags mode: some`

