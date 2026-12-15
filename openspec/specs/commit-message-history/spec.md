# commit-message-history Specification

## Purpose
TBD - created by archiving change commit-message-history. Update Purpose after archive.
## Requirements
### Requirement: Open Commit Message History
In the Commit tool window, ⌥⌘↓ while the commit message box has focus SHALL open a popup menu of recent commit messages under the message box. The key SHALL be bound with `bindKey('message', 'Alt+Meta+ArrowDown', fn)`. Each item SHALL show the message's first line. Picking an item SHALL replace the message box content with the full message through `app.setMessage` and focus the box. Esc SHALL close the popup and leave the box unchanged.

#### Scenario: Shortcut in the message box
- **WHEN** the current author has commits `fix: a` and `feat: b` (newest first) and the user presses ⌥⌘↓ in the message box
- **THEN** a popup lists `fix: a` then `feat: b`

#### Scenario: Pick fills the full message
- **WHEN** the box holds `draft` and the user picks an item whose message is `feat: b` plus a blank line and `body line`
- **THEN** the box holds exactly `feat: b\n\nbody line` and has focus

#### Scenario: Esc
- **WHEN** the popup is open and the user presses Esc
- **THEN** the popup closes and the box still holds `draft`

#### Scenario: Nothing to show
- **WHEN** the repo is unborn and nothing was committed this session
- **THEN** the popup shows one disabled item `No messages`

### Requirement: History sources
The list SHALL hold, deduplicated by exact text and newest first, the messages of commits made on top of HEAD while this window is open (seen on refresh as HEAD moving to a child of the previous HEAD), then the full messages of commits reachable from HEAD whose author email equals the email in `git var GIT_AUTHOR_IDENT`, scanning at most the last 200 commits, and SHALL hold at most 25 entries. Messages by other authors SHALL NOT appear.

#### Scenario: Other authors are skipped
- **WHEN** HEAD's history has commits by `me@x` (`mine`) and `you@x` (`yours`) and the identity is `me@x`
- **THEN** the popup lists `mine` and not `yours`

#### Scenario: Session message survives Undo Commit
- **WHEN** the user commits `wip: try` in this window and then runs `Undo Commit…`
- **THEN** the popup still lists `wip: try` first

#### Scenario: Duplicates
- **WHEN** two of the author's commits have the message `fix typo`
- **THEN** the popup lists `fix typo` once

#### Scenario: No identity
- **WHEN** `git var GIT_AUTHOR_IDENT` fails because no identity is configured
- **THEN** the op returns an empty list and the popup shows only this session's messages

### Requirement: Amend label in the ledger
`tools/parity.py` SHALL count WebStorm's `Amend Commit` (`Vcs.ToggleAmendCommitMode`) as done when the label `Amend` appears in the UI source, because WebStorm's commit toolbar shows that toggle as `Amend`.

#### Scenario: Ledger counts Amend
- **WHEN** `python3 -I tools/parity.py` runs on a tree whose `public/index.html` has the `Amend` checkbox
- **THEN** `docs/parity.md` lists `Vcs.ToggleAmendCommitMode` as done

### Requirement: History button
The feature SHALL add a message-box button through `app.addMessageAction({ id: 'history', title: 'Commit Message History', … })`. Clicking it SHALL open the same popup as ⌥⌘↓.

#### Scenario: Open from the button
- **WHEN** the user clicks the Commit Message History button on the message box
- **THEN** the recent-messages popup opens under the message box

