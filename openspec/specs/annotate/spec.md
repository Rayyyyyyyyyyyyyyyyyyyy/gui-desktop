# annotate Specification

## Purpose
TBD - created by archiving change annotate. Update Purpose after archive.
## Requirements
### Requirement: Annotate op
The server SHALL expose op `annotateFile {path, hash?}`. It SHALL return `{ lines: [{ hash, text }], commits: { <hash>: { author, time, summary } } }` from `git blame --porcelain`. Without `hash` it SHALL annotate the working-tree file. Lines not yet committed SHALL carry 40 zeros as `hash` and git's author `Not Committed Yet`. With `hash` it SHALL annotate the file as it was in that commit. `path` SHALL pass `ctx.relPath` and `hash` SHALL pass `ctx.hash`.

#### Scenario: Lines from two commits
- **WHEN** commit C1 by `Alice` adds `a.txt` with lines `one` and `two`, commit C2 by `Bob` changes line 2 to `TWO`, and the client posts `annotateFile {path: 'a.txt'}`
- **THEN** `lines` is `[{ hash: C1, text: 'one' }, { hash: C2, text: 'TWO' }]` and `commits[C2].author` is `Bob`

#### Scenario: Uncommitted line
- **WHEN** a line `three` is appended to `a.txt` in the working tree and not committed, and the client posts `annotateFile {path: 'a.txt'}`
- **THEN** the third line's hash is 40 zeros and its commit's author is `Not Committed Yet`

#### Scenario: Annotate at a revision
- **WHEN** the client posts `annotateFile {path: 'a.txt', hash: C1}`
- **THEN** `lines` is `[{ hash: C1, text: 'one' }, { hash: C1, text: 'two' }]`

#### Scenario: Untracked file is a git error
- **WHEN** `new.txt` is untracked and the client posts `annotateFile {path: 'new.txt'}`
- **THEN** the API responds 400 with git's stderr, which contains `new.txt`

#### Scenario: Absolute path is rejected
- **WHEN** the client posts `annotateFile {path: '/etc/passwd'}`
- **THEN** the API responds 400 with `invalid path: /etc/passwd`

### Requirement: Annotate tab
Annotate SHALL open a closable tab in the `git` tool window, titled `Annotate: <file name>` for the working tree and `Annotate: <file name> (<short hash>)` for a revision. Each file line SHALL show a gutter (short hash of 8 characters, author, date as `YYYY-MM-DD`), the line number, and the text as plain text. Uncommitted lines SHALL show `Not Committed Yet` in the gutter. The gutter SHALL be coloured by age: the file's distinct commits are ranked newest first, and a line whose commit has rank r of n gets `data-age` = floor(5r / n), from 0 (newest, strongest `--accent` tint) to 4 (oldest, faintest). Annotating the same file at the same revision again SHALL activate the existing tab.

#### Scenario: Open the Annotate tab
- **WHEN** the user annotates `a.txt` in the repo above (C1, C2)
- **THEN** the `git` tool window shows an active tab `Annotate: a.txt` with 2 lines; line 1's gutter shows C1's short hash and `Alice`, line 2's shows C2's short hash and `Bob`

#### Scenario: Newer lines are tinted stronger
- **WHEN** the `Annotate: a.txt` tab shows lines from C1 and C2
- **THEN** line 2 (C2) has `data-age="0"` and line 1 (C1) has a higher `data-age`

#### Scenario: File text is not interpreted as HTML
- **WHEN** a committed line of `a.txt` is `<b>x</b>` and the user annotates `a.txt`
- **THEN** the line shows the literal text `<b>x</b>`

#### Scenario: Reopen activates the existing tab
- **WHEN** `Annotate: a.txt` is open and the user annotates `a.txt` again
- **THEN** exactly one `Annotate: a.txt` tab exists and it is active

### Requirement: Select commit from the gutter
Clicking a committed line's hash SHALL select that commit in the log and show its details. When the commit is not among the loaded log commits, the error bar SHALL show `commit <short hash> is not in the log`. Uncommitted lines SHALL NOT be clickable.

#### Scenario: Click a hash
- **WHEN** the user clicks C1's hash in the `Annotate: a.txt` gutter
- **THEN** the `Log` tab is active, C1's row is the only selected row, and the details pane shows C1

#### Scenario: Commit outside the loaded log
- **WHEN** the log is filtered to a branch that does not contain C1 and the user clicks C1's hash
- **THEN** the error bar shows `commit <C1 short hash> is not in the log`

### Requirement: Commit message on hover
Hovering a committed line's gutter SHALL show a tooltip with the full hash, author, date and full commit message.

#### Scenario: Hover shows the body
- **WHEN** C2's message is `Fix two` followed by a blank line and `Longer reason`, and the user hovers line 2's gutter
- **THEN** the tooltip contains C2's full hash, `Bob` and `Longer reason`

### Requirement: Annotate entry points
The Changes menu SHALL offer `Annotate`, enabled only when exactly one file of kind `M` is selected. It SHALL annotate the working-tree file. The `changesBrowser` menu SHALL offer `Annotate`, enabled only when exactly one file is selected and its kind is not `D`. It SHALL annotate that file at the menu's commit. A git failure SHALL show in the error bar and open no tab.

#### Scenario: Annotate from the Changes menu
- **WHEN** `a.txt` is modified in the working tree and the user right-clicks it in the Changes tree and chooses `Annotate`
- **THEN** the `Annotate: a.txt` tab opens and its uncommitted lines show `Not Committed Yet`

#### Scenario: Disabled for an unversioned file
- **WHEN** the user right-clicks an unversioned file in the Changes tree
- **THEN** `Annotate` is shown disabled

#### Scenario: Annotate from a commit's file list
- **WHEN** the user selects C1 in the log, right-clicks `a.txt` in its file list and chooses `Annotate`
- **THEN** a tab `Annotate: a.txt (<C1 short hash>)` opens showing `one` and `two`, both from C1

#### Scenario: File removed from disk before Annotate
- **WHEN** `a.txt` is deleted on disk after the Changes tree last refreshed, and the user chooses `Annotate` on it
- **THEN** the error bar shows git's error naming `a.txt` and no Annotate tab opens

### Requirement: Annotate refresh
Open working-tree Annotate tabs SHALL reload on refresh. Revision tabs SHALL NOT change.

#### Scenario: Edit then refresh
- **WHEN** `Annotate: a.txt` is open and line 1 is changed in the working tree, then the user presses ⌘R
- **THEN** line 1's gutter shows `Not Committed Yet`

