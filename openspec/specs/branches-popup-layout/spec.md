# branches-popup-layout Specification

## Purpose
TBD - created by archiving change branches-popup-layout. Update Purpose after archive.
## Requirements
### Requirement: Popup sections in WebStorm order
The toolbar branches popup SHALL list, below the search field: the actions `New Branch…` and `Checkout Tag or Revision…`, then the sections `Recent`, `Local`, `Remote` and `Tags`, each under its header. An empty section SHALL be hidden. `Recent` SHALL list up to 5 local branches, most recently checked out first, taken from `git reflog` `checkout: moving from … to <branch>` entries. It SHALL skip the current branch and names that are no longer local branches. `Tags` SHALL list tags newest first by creation date. The existing `＋ New branch '<typed>'` row stays as today.

#### Scenario: Section order
- **WHEN** the repo has local `main` (current), `dev` and `feature/a`, remote `origin/main`, tag `v1`, and `dev` was checked out before `main`, and the user opens the popup
- **THEN** the rows read, top to bottom: `New Branch…`, `Checkout Tag or Revision…`, `Recent`, `dev`, `Local`, …, `Remote`, …, `Tags`, `v1`

#### Scenario: Recent skips deleted branches
- **WHEN** the reflog shows checkouts of `old` and `dev`, and `old` has since been deleted
- **THEN** `Recent` lists `dev` and not `old`

#### Scenario: Unborn repository
- **WHEN** the repo has no commits and the user opens the popup
- **THEN** the popup shows `New Branch…` disabled, `Checkout Tag or Revision…`, and no `Recent` or `Tags` section, and no error

### Requirement: Collapsible prefix groups
In `Local`, branch names containing `/` SHALL be grouped under their first segment, as one collapsible group row (`feature` with a ▸/▾ marker) whose children show the rest of the name. In `Remote`, branches SHALL be grouped by remote name the same way. A group SHALL start collapsed unless it contains the current branch. The expanded state SHALL last for the app session. While the search field has text, every group with a match SHALL be shown expanded.

#### Scenario: Collapsed group
- **WHEN** local branches `feature/a` and `feature/b` exist, neither is current, and the user opens the popup
- **THEN** `Local` shows a row `feature` with ▸ and no `a` or `b` rows

#### Scenario: Expand a group
- **WHEN** the user clicks the `feature` row
- **THEN** rows `a` and `b` appear indented under it and the marker turns ▾

#### Scenario: Search expands groups
- **WHEN** the user types `fb` with `feature/a` and `feature/b` collapsed
- **THEN** the `feature` group shows `b` with the matched characters highlighted, and hides `a`

### Requirement: Speed search
Typing in the search field SHALL filter every row (actions, Recent, Local, Remote, Tags) to those whose full name matches the query as a case-insensitive subsequence. A contiguous match is preferred when one exists. Matched characters SHALL be highlighted. Section headers with no matching rows SHALL be hidden.

#### Scenario: Subsequence highlight
- **WHEN** the user types `ma` with branches `main` and `feature/many`
- **THEN** both match, and in each the characters `m` and `a` of the first contiguous `ma` are highlighted

#### Scenario: Action matched
- **WHEN** the user types `tag`
- **THEN** `Checkout Tag or Revision…` is shown with `Tag` highlighted, and `New Branch…` is hidden

#### Scenario: Nothing matches
- **WHEN** the user types `zzz`
- **THEN** only `＋ New branch 'zzz'` is shown

### Requirement: Keyboard navigation
With the popup open and focus in the search field, ↑ and ↓ SHALL move the active row over action, group, branch and tag rows, skipping headers. The first selectable row SHALL be active when the popup opens or the query changes. ↩ SHALL run an action, toggle a group, or open a branch's or tag's submenu. → SHALL open the active branch's submenu or expand the active group. ← SHALL collapse the active group, or the group that holds the active row. Esc SHALL close the popup.

#### Scenario: Arrow to a branch and open its submenu
- **WHEN** the popup is open and the user presses ↓ until `dev` is active, then →
- **THEN** the `Git.Branch` submenu for `dev` opens beside the row with `Checkout` first

#### Scenario: Enter on an action
- **WHEN** `New Branch…` is active and the user presses ↩
- **THEN** the `Create New Branch` dialog opens with `New branch name:` and a checked `Checkout branch`

### Requirement: New Branch… and tag actions
`New Branch…` SHALL run the Git menu's `New Branch…` item (dialog `Create New Branch`, core `branch` op from `HEAD`), and SHALL be disabled when HEAD is unborn, as that item is. A tag row SHALL open a menu with `Checkout`, which checks out the tag detached, and `New Branch from '<tag>'…` (the `Git.Branch` item for that name), which creates a branch starting at the tag.

#### Scenario: Checkout a tag from its row
- **WHEN** the user clicks tag `v1` and then `Checkout`
- **THEN** `git status` reports `HEAD detached at v1` and the toolbar branch button reads `detached HEAD`

#### Scenario: New branch from a tag
- **WHEN** the user clicks tag `v1`, picks `New Branch from 'v1'…`, and enters `hotfix` with `Checkout branch` checked
- **THEN** `git branch --show-current` prints `hotfix` and `hotfix` points at `v1`

### Requirement: Checkout Tag or Revision…
The Git menu (`main`) SHALL also show `Checkout Tag or Revision…` right after `New Branch…`, running the same action as the popup entry. `Checkout Tag or Revision…` SHALL open a dialog with one text field, then run `git checkout <ref> --`. A ref starting with `-` SHALL be rejected with `invalid ref: <ref>`. git's error, such as an unknown ref or local changes that would be overwritten, SHALL be shown in the error bar, and HEAD SHALL stay where it was.

#### Scenario: From the Git menu
- **WHEN** the user opens the Git menu
- **THEN** `Checkout Tag or Revision…` follows `New Branch…`, and choosing it opens the same dialog as the popup entry

#### Scenario: Checkout by hash
- **WHEN** the user enters the short hash of the previous commit
- **THEN** HEAD is detached at that commit and the log marks it as HEAD

#### Scenario: Unknown ref
- **WHEN** the user enters `nope`
- **THEN** the error bar shows `fatal: invalid reference: nope` and `git rev-parse HEAD` is unchanged

#### Scenario: Option-like ref rejected
- **WHEN** `branchPopupCheckout` is called with `ref: '--orphan'`
- **THEN** the API answers 400 `invalid ref: --orphan`

