# diff-line-selection Specification

## Purpose
TBD - created by archiving change diff-line-selection. Update Purpose after archive.
## Requirements
### Requirement: Line checkboxes in local diffs
For a file in the Changes group with kind `M`, the diff pane SHALL show a checkbox on every removed and added line, in both the side-by-side and the unified viewer. A removed line's checkbox SHALL be labelled `Include removed line <old line number>` and an added line's `Include added line <new line number>`. Context lines, fold rows, changes-browser diffs and files of kind `A`, `D` or `?` SHALL have no line checkboxes.

#### Scenario: Checkboxes on changed lines only
- **WHEN** `a.txt` (in HEAD: `one`, `two`, `three`) has `two` replaced by `TWO` in the worktree and the user selects `a.txt`
- **THEN** the diff shows checked boxes `Include removed line 2` and `Include added line 2`, and the context lines `one` and `three` have none

#### Scenario: No checkboxes in commit diffs
- **WHEN** the user clicks `a.txt` in a commit's details pane
- **THEN** the diff shows no line or hunk checkboxes

### Requirement: Three-state hunk and file checkboxes
A hunk checkbox SHALL be checked when all of its changed lines are included, unchecked when none are, and indeterminate otherwise. Clicking an indeterminate hunk checkbox SHALL include all of its lines, as IntelliJ does. The file's checkbox in the Changes tree SHALL be indeterminate when any of its hunks is excluded or partly included. Excluding the last included line of a file SHALL uncheck the file.

#### Scenario: Partial hunk
- **WHEN** the user unchecks `Include added line 2` in `a.txt`
- **THEN** the hunk checkbox and `a.txt`'s Changes checkbox are both indeterminate

#### Scenario: Indeterminate hunk click includes all
- **WHEN** the hunk checkbox is indeterminate and the user clicks it
- **THEN** every line checkbox of that hunk is checked and the hunk checkbox is checked

#### Scenario: Last line unchecked
- **WHEN** a file has one hunk with lines `-two` and `+TWO` and the user unchecks both
- **THEN** the hunk checkbox and the file's Changes checkbox are unchecked

### Requirement: Commit selected lines
The commit SHALL put exactly the included lines into the new commit. An excluded added line SHALL be left out, and an excluded removed line SHALL stay in the commit as an unchanged line. The working tree SHALL keep every change, so the excluded lines remain local changes after the commit. The client SHALL send a partly included hunk as `{ hunk: <hunk text>, lines: [<included line indexes>] }` inside the file's `hunks` array. The index counts the hunk's body lines after the `@@` line, from 0. Whole hunks stay plain strings.

#### Scenario: Commit one of two added lines
- **WHEN** `a.txt` (in HEAD: `one`) gains lines `two` and `three`, the user unchecks `Include added line 3`, and commits with message `two only`
- **THEN** `git show HEAD:a.txt` prints `one`, `two`, the worktree file still has `three`, and `git diff -- a.txt` shows only `+three`

#### Scenario: Keep a removed line
- **WHEN** `a.txt` (in HEAD: `one`, `two`, `three`, `four`) has `two` and `four` deleted, the user unchecks `Include removed line 2`, and commits
- **THEN** `git show HEAD:a.txt` prints `one`, `two`, `three`, and the worktree file is `one`, `three`

#### Scenario: Two partial hunks in one file
- **WHEN** a 40-line file gains `x1`, `x2` after line 5 and `y1`, `y2` after line 35, the user unchecks `x2` and `y1`, and commits
- **THEN** `git show HEAD:<file>` has `x1` after line 5 and `y2` after line 35, and neither `x2` nor `y1`

#### Scenario: No newline at end of file
- **WHEN** `a.txt` is `a` with no trailing newline in HEAD, the worktree is `a`, `b`, `c` with no trailing newline, and the user commits with `c` unchecked
- **THEN** `git show HEAD:a.txt` is `a\nb\n`

### Requirement: Line selection is validated on the server
The commit op SHALL re-read the worktree diff. It SHALL fail with `<path>: file changed, refresh` when a sent hunk text is no longer present. It SHALL fail with `invalid line selection: <path>` when `lines` is not a non-empty array of integers or an index does not point at a `+` or `-` line of that hunk. On any failure no commit is made and the error bar shows the message.

#### Scenario: Stale hunk
- **WHEN** the user unchecks one line, `a.txt` then changes on disk inside that hunk with no refresh in between, and the user commits
- **THEN** the error bar shows `a.txt: file changed, refresh` and `git log -1` is unchanged

#### Scenario: Index of a context line
- **WHEN** the commit op gets `lines: [0]` where body line 0 is a context line
- **THEN** the API answers 400 `invalid line selection: a.txt` and no commit is made

#### Scenario: Patch git cannot apply
- **WHEN** a line selection produces a patch that `git apply --cached` rejects
- **THEN** the error bar shows git's message and `git log -1` is unchanged

### Requirement: Selection survives a refresh only while the hunk is unchanged
On refresh, line exclusions SHALL be kept for hunks whose text is unchanged and dropped for hunks that changed or disappeared.

#### Scenario: Edit elsewhere in the file
- **WHEN** `Include added line 2` is unchecked in the first hunk and the user edits a line 30 lines further down, then presses ⌘R
- **THEN** `Include added line 2` is still unchecked and the new hunk's lines are checked

