# compare-branches Specification

## Purpose
TBD - created by archiving change compare-branches. Update Purpose after archive.
## Requirements
### Requirement: Branch compare ops
The server SHALL expose `compareBranchesCommits {from, to}`, which returns the commits reachable from `to` but not from `from` as core commit rows, newest first, capped at 1000. It SHALL expose `compareBranchesFiles {from, to?}`, which returns the `{ path, kind }[]` that differ from `from` to `to`, and `compareBranchesDiff {from, to?, path}`, which returns one file's diff `{ header, hunks, binary }`. Without `to`, the files and the diff SHALL compare `from` with the working tree. `from` and `to` SHALL pass `ctx.ref` and `path` SHALL pass `ctx.relPath`.

#### Scenario: Commits only on one side
- **WHEN** `main` has M1, branch `feature` starts at M1 and adds F1 then F2, `main` then adds M2, and the client posts `compareBranchesCommits {from: 'main', to: 'feature'}`
- **THEN** the response lists F2 then F1

#### Scenario: Files between two branches
- **WHEN** F1 adds `f.txt`, M2 adds `m.txt`, and the client posts `compareBranchesFiles {from: 'main', to: 'feature'}`
- **THEN** the response is `[{ path: 'f.txt', kind: 'A' }, { path: 'm.txt', kind: 'D' }]`

#### Scenario: Files against the working tree
- **WHEN** `main` is checked out, `m.txt` is changed in the working tree, and the client posts `compareBranchesFiles {from: 'feature'}`
- **THEN** the response lists `f.txt` as `D` and `m.txt` as `A`

#### Scenario: Option-like ref is rejected
- **WHEN** the client posts `compareBranchesCommits {from: 'main', to: '--all'}`
- **THEN** the API responds 400 with `invalid ref: --all`

#### Scenario: Unknown branch is a git error
- **WHEN** the client posts `compareBranchesFiles {from: 'nope'}` and no ref `nope` exists
- **THEN** the API responds 400 with git's stderr, which contains `nope`

### Requirement: Compare with current branch
The branch menu SHALL offer `Compare with '<current>'`, visible only when HEAD is on a branch and the target branch is not the current one. It SHALL open a closable tab in the `git` tool window titled `Compare: <branch> and <current>`. The tab SHALL show three sections: `Commits that exist in <branch> but don't exist in <current>`, `Commits that exist in <current> but don't exist in <branch>`, and `Files`. An empty commit section SHALL read `<other> contains all commits from <this>`. Clicking a file SHALL show its diff with `<current>` on the left and `<branch>` on the right. Comparing the same pair again SHALL activate the existing tab.

#### Scenario: Compare a feature branch with main
- **WHEN** `main` is checked out in the repo above and the user right-clicks `feature` in the branch tree and chooses `Compare with 'main'`
- **THEN** a tab `Compare: feature and main` is active; the first section lists F2 and F1, the second lists M2, and `Files` lists `f.txt` and `m.txt`

#### Scenario: Click a file
- **WHEN** the user clicks `f.txt` in the `Files` section
- **THEN** the tab shows a diff that adds the content of `f.txt`

#### Scenario: Branch with nothing new
- **WHEN** branch `old` points at M1 and the user chooses `Compare with 'main'` on `old`
- **THEN** the first section reads `main contains all commits from old` and the second lists M2

#### Scenario: Hidden on the current branch and when detached
- **WHEN** the user opens the branch menu of `main` while `main` is current, or of any branch while HEAD is detached
- **THEN** no `Compare with` item is in the menu

### Requirement: Show Diff with Working Tree
The branch menu SHALL offer `Show Diff with Working Tree` for every branch except the current one. It SHALL open a changes tab titled `Compare <branch> with Local` listing the tracked files that differ between the branch and the working tree. Clicking a file SHALL show the branch version on the left and the working-tree version on the right.

#### Scenario: Branch against the working tree
- **WHEN** `main` is checked out and the user chooses `Show Diff with Working Tree` on `feature`
- **THEN** a tab `Compare feature with Local` lists `f.txt` and `m.txt`, and clicking `m.txt` shows it added

### Requirement: Compare with Branch or Tag
The Git menu SHALL offer `Compare with Branch or Tag…`. It SHALL open a dialog titled `Compare with Branch or Tag` with a text field `Branch or tag:`. OK SHALL do what `Show Diff with Working Tree` does for the typed ref. Cancel SHALL do nothing. A rejected or unknown ref SHALL show in the error bar and open no tab.

#### Scenario: Compare with a tag
- **WHEN** tag `v1` points at M1, the user chooses Git ▸ `Compare with Branch or Tag…`, types `v1` and presses ↩
- **THEN** a tab `Compare v1 with Local` lists `m.txt`

#### Scenario: Unknown ref typed
- **WHEN** the user types `nope` and presses ↩
- **THEN** the error bar shows git's error naming `nope` and no tab opens

#### Scenario: Empty ref typed
- **WHEN** the user leaves `Branch or tag:` empty and presses ↩
- **THEN** the error bar shows `invalid ref:` and no tab opens

### Requirement: Compare tab refresh
Open `Compare:` tabs SHALL recompute on refresh. If either branch no longer exists, the tab SHALL show git's error in the error bar and keep its last content.

#### Scenario: New commit on the branch
- **WHEN** `Compare: feature and main` is open, a commit F3 is added to `feature` from a terminal, and the user presses ⌘R
- **THEN** the first section lists F3, F2 and F1

