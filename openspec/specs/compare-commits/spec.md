# compare-commits Specification

## Purpose
TBD - created by archiving change compare-commits. Update Purpose after archive.
## Requirements
### Requirement: Compare ops
The server SHALL expose `compareCommitsFiles {from, to?, paths?}`, which returns the `{ path, kind }[]` that differ from `from` to `to`, and `compareCommitsDiff {from, to?, path}`, which returns one file's diff `{ header, hunks, binary }`. Without `to`, both SHALL compare against the working tree. Untracked files are not part of the working-tree side. `paths` SHALL limit the file list. It SHALL also expose `compareCommitsRevisions {path}`, which returns up to 50 commits that touched `path`, newest first, as `{ hash, author, time, subject }[]`. `from` and `to` SHALL pass `ctx.ref`. `path` and `paths` SHALL pass `ctx.relPath` and `ctx.paths`.

#### Scenario: Files between two commits
- **WHEN** commit C1 adds `a.txt` with `1`, C2 adds `b.txt`, C3 changes `a.txt` to `3`, and the client posts `compareCommitsFiles {from: C1, to: C3}`
- **THEN** the response is `[{ path: 'a.txt', kind: 'M' }, { path: 'b.txt', kind: 'A' }]`

#### Scenario: Files against the working tree
- **WHEN** `a.txt` is changed to `L` in the working tree and the client posts `compareCommitsFiles {from: C1}`
- **THEN** the response lists `a.txt` as `M` and `b.txt` as `A`

#### Scenario: Diff of one file
- **WHEN** the client posts `compareCommitsDiff {from: C1, to: C3, path: 'a.txt'}`
- **THEN** the one hunk removes `1` and adds `3`

#### Scenario: Revisions of a file
- **WHEN** the client posts `compareCommitsRevisions {path: 'a.txt'}`
- **THEN** the response lists C3 then C1

#### Scenario: Option-like ref is rejected
- **WHEN** the client posts `compareCommitsFiles {from: '-x'}`
- **THEN** the API responds 400 with `invalid ref: -x`

#### Scenario: Unknown ref is a git error
- **WHEN** the client posts `compareCommitsFiles {from: 'nope'}` and no ref `nope` exists
- **THEN** the API responds 400 with git's stderr, which contains `nope`

### Requirement: Compare Versions
The commit menu SHALL offer `Compare Versions`, enabled only when exactly two commits are selected (`ctx.selectedCommits`). It SHALL open a changes tab titled `Compare <older short hash> and <newer short hash>` that lists the files changed from the older to the newer commit. Clicking a file SHALL show its diff with the older commit on the left.

#### Scenario: Compare two selected commits
- **WHEN** the user selects C3, ⌘-clicks C1, right-clicks C1 and chooses `Compare Versions`
- **THEN** a tab `Compare <C1> and <C3>` lists `a.txt` and `b.txt`, and clicking `a.txt` shows `1` removed and `3` added

#### Scenario: One selected commit
- **WHEN** the user right-clicks a single selected commit
- **THEN** `Compare Versions` is shown disabled

### Requirement: Compare with Local
The commit menu SHALL offer `Compare with Local`, enabled only when at most one commit is selected. It SHALL open a changes tab titled `Compare <short hash> with Local` that lists every tracked file that differs between the commit and the working tree. The `changesBrowser` menu SHALL offer `Compare with Local` for the selected files of its commit, with the same title. Clicking a file SHALL show the commit's version on the left and the working-tree version on the right. When nothing differs, the tab SHALL open with an empty file list.

#### Scenario: Whole commit against local
- **WHEN** `a.txt` is `L` in the working tree and the user right-clicks C1 and chooses `Compare with Local`
- **THEN** a tab `Compare <C1> with Local` lists `a.txt` and `b.txt`, and clicking `a.txt` shows `1` removed and `L` added

#### Scenario: One file of a commit against local
- **WHEN** the user selects C3, right-clicks `a.txt` in its file list and chooses `Compare with Local`
- **THEN** a tab `Compare <C3> with Local` lists only `a.txt`, and its diff shows `3` removed and `L` added

#### Scenario: Nothing differs
- **WHEN** the working tree is clean and the user right-clicks HEAD and chooses `Compare with Local`
- **THEN** a tab `Compare <HEAD short hash> with Local` opens with no files

### Requirement: Compare Before with Local
The `changesBrowser` menu SHALL offer `Compare Before with Local`, enabled only when the commit has a parent and at least one file is selected. It SHALL compare the selected files in the commit's first parent with the working tree, in a tab titled `Compare <parent short hash> with Local`.

#### Scenario: File before the commit against local
- **WHEN** `a.txt` is `L` in the working tree, the user selects C3, right-clicks `a.txt` and chooses `Compare Before with Local`
- **THEN** a tab `Compare <C2> with Local` lists `a.txt`, and its diff shows `1` removed and `L` added

#### Scenario: Root commit
- **WHEN** the user right-clicks a file of the root commit C1 in the changes browser
- **THEN** `Compare Before with Local` is shown disabled

### Requirement: Show Changes to Parents
The `changesBrowser` menu SHALL offer `Show Changes to Parents`, visible only when the commit has two or more parents. It SHALL open one changes tab per parent, titled `Compare <parent short hash> and <merge short hash>`, listing the files that differ from that parent to the merge commit.

#### Scenario: Merge commit
- **WHEN** `main` changes `m.txt` in P1, branch `feature` changes `f.txt` in P2, merge commit M on `main` merges `feature`, and the user right-clicks a file of M in the changes browser and chooses `Show Changes to Parents`
- **THEN** a tab `Compare <P1> and <M>` lists only `f.txt` and a tab `Compare <P2> and <M>` lists only `m.txt`

#### Scenario: Ordinary commit
- **WHEN** the user right-clicks a file of a commit with one parent
- **THEN** `Show Changes to Parents` is not in the menu

### Requirement: Compare with the Same Repository Version
The Changes menu SHALL offer `Compare with the Same Repository Version`, enabled only when at least one selected file is not unversioned. It SHALL open a changes tab titled `Compare HEAD with Local` that lists those files and shows each one's diff against HEAD.

#### Scenario: Modified file against HEAD
- **WHEN** `a.txt` is `L` in the working tree and the user right-clicks it in the Changes tree and chooses `Compare with the Same Repository Version`
- **THEN** a tab `Compare HEAD with Local` lists `a.txt`, and its diff shows `3` removed and `L` added

### Requirement: Compare with Revision
The Changes menu SHALL offer `Compare with Revision…`, enabled only when exactly one file of kind `M` or `D` is selected. It SHALL open a dialog titled `Compare with Revision` whose radio options are the file's revisions from `compareCommitsRevisions`, each labelled with the short hash and subject, with the author and date as the hint, the newest checked. OK SHALL open a changes tab titled `Compare <short hash> with Local` for that file. Cancel SHALL do nothing.

#### Scenario: Pick an older revision
- **WHEN** `a.txt` is `L` in the working tree, the user chooses `Compare with Revision…` on it, picks C1 and presses ↩
- **THEN** a tab `Compare <C1> with Local` lists `a.txt`, and its diff shows `1` removed and `L` added

#### Scenario: Cancel the dialog
- **WHEN** the user opens `Compare with Revision…` and presses Esc
- **THEN** no tab opens and no op beyond `compareCommitsRevisions` is called

