## ADDED Requirements

### Requirement: Diff viewer toolbar
The diff pane SHALL show a toolbar above the diff body whenever a diff is shown, for local diffs and for changes-browser diffs. It SHALL hold, in this order: a viewer dropdown (`Side-by-side viewer`, `Unified viewer`), a whitespace dropdown (`Do not ignore`, `Trim whitespaces`, `Ignore whitespaces`), a highlighting dropdown (`Highlight words`, `Highlight lines`) and a `Collapse Unchanged Fragments` toggle. Each dropdown button shows its current option's label. The defaults SHALL be `Side-by-side viewer`, `Do not ignore`, `Highlight words` and collapse on. Changing a control SHALL re-render the current diff at once and keep the scroll position.

#### Scenario: Toolbar defaults
- **WHEN** a repo with no saved settings is opened and the user selects a modified file
- **THEN** the toolbar shows `Side-by-side viewer`, `Do not ignore`, `Highlight words`, and `Collapse Unchanged Fragments` is pressed

#### Scenario: No toolbar without a diff
- **WHEN** no file is selected
- **THEN** the diff pane shows `Select a file to view changes` and no toolbar

### Requirement: Unified viewer
With `Unified viewer`, the diff SHALL render as one table with columns old line number, new line number and text. Inside each hunk, lines SHALL keep git's order: each run of removed lines, then the run of added lines that follows it. Hunk header rows and their include checkboxes SHALL behave as in the side-by-side viewer.

#### Scenario: Unified rows
- **WHEN** `a.txt` line 5 changed from `line5` to `line five` and the user picks `Unified viewer`
- **THEN** the hunk shows a removed row `5 · line5` directly followed by an added row `· 5 line five`, with context rows above and below

#### Scenario: Hunk checkbox in unified viewer
- **WHEN** the unified viewer shows a modified file in Changes and the user unchecks `Include hunk 1`
- **THEN** the file's Changes checkbox becomes indeterminate, the same as in the side-by-side viewer

### Requirement: Word highlighting
With `Highlight words`, each removed line that is paired with an added line SHALL mark the tokens that differ between the two (tokens are runs of word characters, runs of whitespace, or single other characters). Unpaired lines SHALL be marked as whole lines. With `Highlight lines`, no token is marked. Very long line pairs MAY fall back to whole-line marking.

#### Scenario: Changed word marked
- **WHEN** line `const total = 1;` changed to `const total = 2;` and `Highlight words` is on
- **THEN** only `1` on the left and `2` on the right carry the word-change mark

#### Scenario: Highlight lines
- **WHEN** the user picks `Highlight lines` on the same diff
- **THEN** no word-change mark is shown and both lines keep their removed/added background

### Requirement: Ignore whitespace is display-only
`Trim whitespaces` SHALL treat a paired removed/added line as unchanged when the two are equal after trimming leading and trailing whitespace. `Ignore whitespaces` SHALL do the same when they are equal after removing all whitespace. Such pairs SHALL render without removed/added colouring. Hunks, hunk checkboxes and the commit selection SHALL NOT change: a whitespace-only hunk keeps its header and checkbox and is committed as it is in the working tree.

#### Scenario: Re-indented line looks unchanged
- **WHEN** line `  return x;` became `    return x;` and the user picks `Trim whitespaces`
- **THEN** that pair renders without removed/added colouring, and the hunk header with its checkbox is still shown

#### Scenario: Whitespace-only change is still committed
- **WHEN** `Ignore whitespaces` is on, the only change in `a.txt` is re-indentation, and the user commits `a.txt`
- **THEN** `git show HEAD -- a.txt` contains the re-indented line

### Requirement: Collapse unchanged fragments
For a diff with hunks, the viewer SHALL compute the unchanged fragments before the first hunk, between hunks, and after the last hunk. With collapse on, each non-empty fragment SHALL render as one fold row reading `<n> unchanged lines` (`1 unchanged line` for one). Clicking a fold row of a local diff SHALL replace it with the fragment's lines. With collapse off, every fragment of a local diff SHALL render expanded. Fragment text comes from the working-tree file. Changes-browser diffs SHALL show fold rows between hunks and before the first hunk with their counts, not expandable, because no file text is available for them.

#### Scenario: Fold rows with counts
- **WHEN** `a.txt` has 40 lines `line1`…`line40` in HEAD, lines 5 and 35 changed in the worktree, and the user selects `a.txt`
- **THEN** the diff shows fold rows `1 unchanged line`, `23 unchanged lines` and `2 unchanged lines` around the two hunks

#### Scenario: Expand one fold
- **WHEN** the user clicks the `23 unchanged lines` row
- **THEN** lines 9 to 31 appear on both sides with their line numbers, and the other fold rows stay

#### Scenario: Collapse off
- **WHEN** the user turns `Collapse Unchanged Fragments` off
- **THEN** all 40 lines are shown and no fold row is left

#### Scenario: File text unavailable
- **WHEN** the selected changed path is a symlink, or the server answers the text request with an error
- **THEN** fold rows keep their counts, clicking them does nothing, and a server error is shown in the error bar

### Requirement: F7 navigation across fragments
F7 SHALL scroll to the next hunk and ⇧F7 to the previous hunk in both viewers, with fragments collapsed or expanded. Fold rows SHALL never be a navigation target.

#### Scenario: F7 skips a fold
- **WHEN** the two-hunk diff of `a.txt` is shown collapsed, scrolled to the top, and the user presses F7 twice
- **THEN** the second hunk's header row is at the top of the diff pane

### Requirement: Settings persist per repository
The four settings SHALL be saved in `<git common dir>/gui-desktop.json` under the key `diffDisplay` and SHALL be restored when the repo is opened again, after a server restart. Saving SHALL keep every other key in that file. The server SHALL reject an unknown setting name or value with 400 `invalid diff setting: <name>`. If the file exists but is not valid JSON, reading and saving SHALL fail with `gui-desktop.json is not valid JSON` and the file SHALL stay unchanged.

#### Scenario: Restored after restart
- **WHEN** the user picks `Unified viewer` and `Ignore whitespaces`, the server is restarted, and the repo is opened again
- **THEN** the toolbar shows `Unified viewer` and `Ignore whitespaces`, and `.git/gui-desktop.json` holds `"diffDisplay"` with `"viewer": "unified"`

#### Scenario: Other keys kept
- **WHEN** `.git/gui-desktop.json` holds `{"favorites":["refs/heads/main"]}` and the user changes the viewer
- **THEN** the file still holds `"favorites": ["refs/heads/main"]`

#### Scenario: Invalid value rejected
- **WHEN** `diffDisplaySet` is called with `{ settings: { viewer: 'tabs' } }`
- **THEN** the API answers 400 `invalid diff setting: viewer` and the file is unchanged

#### Scenario: Corrupt settings file
- **WHEN** `.git/gui-desktop.json` contains `{oops` and the repo is opened
- **THEN** the error bar shows `gui-desktop.json is not valid JSON`, the toolbar shows the defaults, and changing a setting leaves the file as `{oops`
