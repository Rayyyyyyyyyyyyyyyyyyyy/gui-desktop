# branch-favorites-tracking Specification

## Purpose
TBD - created by archiving change branch-favorites-tracking. Update Purpose after archive.
## Requirements
### Requirement: Favorite branches
Every local and remote branch row in the branches popup (`Recent`, `Local`, `Remote`) and in the log branch tree SHALL have a star toggle named `Mark/Unmark As Favorite`. It shows ★ in the accent colour for a favorite, and ☆ on hover otherwise. Clicking the star SHALL toggle the favorite without checking out, filtering or opening a menu. With no saved favorites, `refs/heads/main` and `refs/heads/master` SHALL be favorites.

#### Scenario: Default favorite
- **WHEN** a repo with local `main` and `dev` and no `.git/gui-desktop.json` is opened and the user opens the branches popup
- **THEN** `main` has ★ and `dev` has none

#### Scenario: Star a branch
- **WHEN** the user clicks the star of `dev` in the popup
- **THEN** `dev` shows ★, the popup stays open, the current branch is unchanged, and `.git/gui-desktop.json` lists `refs/heads/main` and `refs/heads/dev` under `favorites`

#### Scenario: Unstar a default favorite persists
- **WHEN** the user unstars `main`, the server restarts, and the repo is opened again
- **THEN** `main` has no star

#### Scenario: Remote branch favorite
- **WHEN** the user stars `origin/dev` in the log branch tree
- **THEN** `favorites` holds `refs/remotes/origin/dev`, and local `dev` is not starred

### Requirement: Favorites shown first
In each section of the popup (`Local`, `Remote`) and of the log branch tree, favorite branches SHALL be listed first: `main` and `master` before other favorites, the rest in name order. Favorites SHALL be listed at the top of their section, outside prefix groups, and not repeated inside the group. Non-favorites follow in today's order, with prefix groups. Saved favorites that name no existing branch SHALL be ignored.

#### Scenario: Favorite leaves its group
- **WHEN** `feature/a` and `feature/b` exist and the user stars `feature/b`
- **THEN** `Local` lists `main`, `feature/b`, then the `feature` group, which holds only `a`

#### Scenario: Stale favorite ignored
- **WHEN** `favorites` holds `refs/heads/gone` and no such branch exists
- **THEN** no row shows `gone` and no error is shown

### Requirement: Incoming and outgoing counts
In the branches popup, each local branch with an upstream SHALL show `↙<n>` for commits in its upstream and not in it (incoming) and `↗<n>` for commits in it and not in its upstream (outgoing). A zero count SHALL be omitted. Counts SHALL come from the last fetched remote-tracking refs. A branch whose upstream is gone or that has no upstream SHALL show no counts. The toolbar branch button SHALL show the current branch's counts after its name. Counts SHALL update on every refresh.

#### Scenario: Ahead and behind
- **WHEN** local `main` has 1 commit not on `origin/main`, `origin/main` has 2 commits not on `main` (fetched), and the user opens the popup
- **THEN** the `main` row shows `↙2 ↗1` and the toolbar button reads `main ↙2 ↗1`

#### Scenario: After push
- **WHEN** `main` is 1 ahead and 0 behind and the user pushes
- **THEN** the toolbar button reads `main` with no counts

#### Scenario: Upstream gone
- **WHEN** `dev`'s upstream `origin/dev` was deleted on the remote and the user fetched with prune
- **THEN** the `dev` row shows no counts

### Requirement: Grouped log branch tree
The log branch tree SHALL group `Local` branch names by their first `/` segment and `Remote` branches by remote name, as collapsible rows (▸/▾) using the same rules as the popup. Clicking a group row SHALL toggle it and SHALL NOT filter the log. Clicking, double-clicking and right-clicking a branch row inside a group SHALL do what they do today (filter the log, check out, open the `Git.Branch` menu).

#### Scenario: Group in the tree
- **WHEN** `feature/a` and `feature/b` exist and the user clicks the `feature` row in the branch tree
- **THEN** rows `a` and `b` appear under it and the log filter is unchanged

#### Scenario: Filter from a grouped row
- **WHEN** the user clicks `a` inside the expanded `feature` group
- **THEN** the log shows only commits reachable from `feature/a`

### Requirement: Favorites storage is validated
The favorites SHALL be stored in `<git common dir>/gui-desktop.json` under the key `favorites` as full ref names, keeping every other key. The server SHALL reject a ref name that does not start with `refs/heads/` or `refs/remotes/`, or an `on` that is not a boolean, with 400 `invalid favorite`. If the file exists but is not valid JSON, reading and saving SHALL fail with `gui-desktop.json is not valid JSON`, the file SHALL stay unchanged, and stars SHALL be hidden.

#### Scenario: Invalid ref name
- **WHEN** `branchFavoritesSet` is called with `refname: 'refs/tags/v1'`
- **THEN** the API answers 400 `invalid favorite`

#### Scenario: Corrupt file
- **WHEN** `.git/gui-desktop.json` contains `{oops` and the user opens the popup
- **THEN** the error bar shows `gui-desktop.json is not valid JSON`, no star is shown, and the file still contains `{oops`

#### Scenario: Other keys kept
- **WHEN** the file holds `{"otherFeature":{"x":1}}` and the user stars `dev`
- **THEN** the file still holds `"otherFeature": {"x": 1}`

