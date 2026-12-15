# selected-changes Specification

## Purpose
TBD - created by archiving change selected-changes. Update Purpose after archive.
## Requirements
### Requirement: Selected changes menu items
The changes-browser menu (`changesBrowser`) SHALL show a separator, then `Revert Selected Changes`, then `Cherry-Pick Selected Changes`, after `Show Diff`. Both SHALL be visible only when `ctx.commit` has a `hash` and a `parents` array, and SHALL act on `ctx.files`.

#### Scenario: Items on a commit's files
- **WHEN** the user right-clicks a file in the commit details of commit `C`
- **THEN** the menu shows `Revert Selected Changes` and `Cherry-Pick Selected Changes` after `Show Diff`

#### Scenario: Hidden without a commit
- **WHEN** a `showChanges` tab was opened with no `commit` and the user right-clicks one of its files
- **THEN** neither item is shown

### Requirement: Cherry-Pick Selected Changes
`Cherry-Pick Selected Changes` SHALL apply the commit's changes to the selected files, against the commit's first parent, to the working tree with `git apply --3way`. It SHALL NOT create a commit. The app SHALL refresh afterwards, even on failure.

#### Scenario: Two of three files
- **WHEN** commit `C` on branch `side` changes `a.txt`, `b.txt` and `c.txt`, HEAD is `main` without `C`, and the user selects `a.txt` and `b.txt` in C's details and picks `Cherry-Pick Selected Changes`
- **THEN** the working tree of `a.txt` and `b.txt` equals their content at `C`, `c.txt` is unchanged, `git log -1` still shows the old HEAD, and the Changes tree lists `a.txt` and `b.txt`

#### Scenario: Added file
- **WHEN** `C` adds `new.txt` and the user cherry-picks only `new.txt`
- **THEN** `new.txt` exists with C's content and the Changes tree lists it under Changes as added

#### Scenario: Conflict
- **WHEN** `a.txt` has a local edit on the same line that `C` changes and the user cherry-picks `a.txt`
- **THEN** the error bar shows `Applied patch to 'a.txt' with conflicts.`, `a.txt` contains `<<<<<<< ours`, and `git status --porcelain` shows `UU a.txt`

#### Scenario: Root commit
- **WHEN** `C` is the repository's first commit and the user cherry-picks one of its files that was since deleted
- **THEN** that file is recreated with C's content

### Requirement: Revert Selected Changes
`Revert Selected Changes` SHALL reverse-apply the commit's changes to the selected files (`git apply -R --3way`) to the working tree, without committing, and SHALL refresh afterwards.

#### Scenario: Revert one file of HEAD
- **WHEN** HEAD commit `C` changed `a.txt` and `b.txt` and the user picks `Revert Selected Changes` on `a.txt`
- **THEN** `a.txt` on disk equals its content at `C^`, `b.txt` is unchanged, and no commit is created

#### Scenario: Revert a deletion
- **WHEN** `C` deleted `gone.txt` and the user reverts `gone.txt`
- **THEN** `gone.txt` exists again with its content at `C^`

#### Scenario: Revert conflicts with a later commit
- **WHEN** a commit after `C` changed the same line of `a.txt` again and the user reverts `a.txt` of `C`
- **THEN** the error bar shows `Applied patch to 'a.txt' with conflicts.` and `git status --porcelain` shows `UU a.txt`

### Requirement: Op input validation
The op SHALL validate `hash` with `ctx.hash`, `paths` with `ctx.paths` (non-empty), and `reverse` as a boolean.

#### Scenario: Invalid hash
- **WHEN** `selectedChangesApply` is called with `hash: 'zz'`
- **THEN** the API answers 400 with `invalid hash: zz`

#### Scenario: No paths
- **WHEN** `selectedChangesApply` is called with `paths: []`
- **THEN** the API answers 400 with `no files selected`

