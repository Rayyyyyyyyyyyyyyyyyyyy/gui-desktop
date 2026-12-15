# file-history Specification

## Purpose
TBD - created by archiving change file-history. Update Purpose after archive.
## Requirements
### Requirement: File history op
The server SHALL expose op `fileHistoryList {path, hash?}`. It SHALL return the commits that touched `path`, newest first, following renames, capped at 1000. Each row SHALL be a core commit row (`hash, parents, author, email, time, refs, subject`) plus `path` (the file's path in that commit) and `kind` (`A`, `M` or `D`; a rename counts as `M`). With `hash`, the history SHALL start at that commit. `path` SHALL pass `ctx.relPath` and `hash` SHALL pass `ctx.hash`.

#### Scenario: History follows a rename
- **WHEN** the repo has commits `add a` (creates `a.txt`), `edit a` (modifies `a.txt`) and `rename` (`git mv a.txt b.txt`), and the client posts `fileHistoryList {path: 'b.txt'}`
- **THEN** the response has 3 rows with subjects `rename`, `edit a`, `add a`, paths `b.txt`, `a.txt`, `a.txt` and kinds `M`, `M`, `A`

#### Scenario: History starts at a commit
- **WHEN** the client posts `fileHistoryList {path: 'a.txt', hash: <hash of edit a>}` on the repo above
- **THEN** the response has 2 rows with subjects `edit a` and `add a`

#### Scenario: Path with no history
- **WHEN** the client posts `fileHistoryList {path: 'nope.txt'}` and no commit ever touched `nope.txt`
- **THEN** the response is `[]`

#### Scenario: Path outside the repo is rejected
- **WHEN** the client posts `fileHistoryList {path: '../x'}`
- **THEN** the API responds 400 with `invalid path: ../x`

#### Scenario: Unknown commit is a git error
- **WHEN** the client posts `fileHistoryList {path: 'a.txt', hash: 'deadbeef'}` and no object `deadbeef` exists
- **THEN** the API responds 400 with git's stderr, which contains `deadbeef`

### Requirement: History tab
Showing a file's history SHALL open a closable tab in the `git` tool window titled `History: <file name>`. The tab SHALL list one row per commit with the short hash (8 characters), subject, author and date. The newest row SHALL be selected and the file's diff in that commit SHALL show below the list, read-only. Clicking another row SHALL show that row's diff. Showing the same file's history again SHALL activate the existing tab instead of adding a second one.

#### Scenario: Open a history tab
- **WHEN** the user shows the history of `b.txt` in the repo above
- **THEN** the `git` tool window shows an active tab `History: b.txt` with 3 rows, the `rename` row is selected, and the diff pane shows that commit's diff of `b.txt`

#### Scenario: Select an older row
- **WHEN** the user clicks the `edit a` row
- **THEN** the diff pane shows the hunk that `edit a` made to `a.txt`

#### Scenario: Reopen activates the existing tab
- **WHEN** a `History: b.txt` tab is open and the user shows the history of `b.txt` again
- **THEN** exactly one `History: b.txt` tab exists and it is active

#### Scenario: Empty history
- **WHEN** the user shows the history of a path that no commit touched
- **THEN** the tab opens and shows `No history for <path>` with no rows

#### Scenario: Close the tab
- **WHEN** the user closes the `History: b.txt` tab
- **THEN** the tab is gone and the `Log` tab is active

### Requirement: Show History entry points
The Changes menu SHALL offer `Show History`, enabled only when exactly one file is selected and it is not unversioned. The Git menu SHALL offer `Show History`, which opens a dialog titled `Show History` with a text field `File path:`. OK SHALL open the history of the typed repo-relative path. Cancel SHALL do nothing.

#### Scenario: Show History from the Changes menu
- **WHEN** `b.txt` is modified in the working tree and the user right-clicks it in the Changes tree and chooses `Show History`
- **THEN** the `History: b.txt` tab opens

#### Scenario: Disabled for an unversioned file
- **WHEN** the user right-clicks an unversioned file
- **THEN** `Show History` is shown disabled

#### Scenario: Show History from the Git menu
- **WHEN** the user opens the Git menu, chooses `Show History`, types `b.txt` and presses ↩
- **THEN** the `History: b.txt` tab opens

#### Scenario: Invalid path typed
- **WHEN** the user types `../x` in the `Show History` dialog and presses ↩
- **THEN** the error bar shows `invalid path: ../x` and no History tab opens

#### Scenario: Empty path typed
- **WHEN** the user leaves `File path:` empty and presses ↩
- **THEN** the error bar shows `invalid path:` and no History tab opens

### Requirement: History Up to Here
The `changesBrowser` menu SHALL offer `History Up to Here`, enabled only when exactly one file is selected. It SHALL open the history of that file's path starting at the menu's commit, in its own tab titled `History: <file name>`, separate from the file's full-history tab.

#### Scenario: History from a commit's file list
- **WHEN** the user selects the `edit a` commit in the log, right-clicks `a.txt` in its file list and chooses `History Up to Here`
- **THEN** a history tab opens with 2 rows, `edit a` and `add a`

### Requirement: History row context menu
Right-clicking a history row SHALL open the `changesBrowser` menu through `app.openMenuById('changesBrowser', { commit: <row>, files: [{ path: <row path>, kind: <row kind> }] }, x, y)`, so every item contributed to that menu works on history rows.

#### Scenario: Right-click a history row
- **WHEN** the user right-clicks the `edit a` row in `History: b.txt`
- **THEN** a menu opens that contains `Show Diff` and `History Up to Here`

### Requirement: History refresh
Open History tabs SHALL reload on refresh, keeping the selected commit when it is still listed.

#### Scenario: New commit appears after refresh
- **WHEN** a `History: b.txt` tab is open and a new commit `edit b` that modifies `b.txt` is made from a terminal, then the user presses ⌘R
- **THEN** the tab's first row is `edit b`

