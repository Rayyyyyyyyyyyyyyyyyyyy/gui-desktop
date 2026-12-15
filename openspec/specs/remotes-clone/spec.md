# remotes-clone Specification

## Purpose
TBD - created by archiving change remotes-clone. Update Purpose after archive.
## Requirements
### Requirement: Git menu entries
The Git menu (`main`) SHALL show `Unshallow Repository` right after `Fetch`, visible only when `git rev-parse --is-shallow-repository` prints `true`. It SHALL end with a separator, `Manage Remotes…` and `Clone…`.

#### Scenario: Full repository
- **WHEN** the repo is not shallow and the user clicks the Git toolbar button
- **THEN** the menu has no `Unshallow Repository` and ends with `Manage Remotes…`, `Clone…`

#### Scenario: Shallow repository
- **WHEN** the repo was cloned with `--depth 1` and the user opens the Git menu
- **THEN** `Unshallow Repository` appears right after `Fetch`

### Requirement: Manage Remotes
`Manage Remotes…` SHALL open a dialog titled `Git Remotes` listing each remote's name and fetch URL, with `Add`, `Edit` and `Remove` buttons. `Add` SHALL ask `Add Remote` for `Name:` (default `origin` when the repo has no remote) and `URL:`, then run `git remote add -- <name> <url>`. `Edit` SHALL ask for the selected remote's `URL:` prefilled, then run `git remote set-url -- <name> <url>`. `Remove` SHALL ask a confirm titled `Remove Remote` with `Remove remote <name>?` and OK `Remove`, then run `git remote remove <name>`. After each change the app SHALL refresh and the list SHALL update.

#### Scenario: Add the first remote
- **WHEN** the repo has no remote and the user clicks `Add`, keeps `origin`, enters `https://example.com/r.git` and OK
- **THEN** `git remote get-url origin` prints `https://example.com/r.git` and the list shows `origin`

#### Scenario: Duplicate name
- **WHEN** `origin` exists and the user adds another remote named `origin`
- **THEN** the error bar shows `error: remote origin already exists.`

#### Scenario: Edit URL
- **WHEN** the user selects `origin`, clicks `Edit`, enters `git@example.com:r.git` and OK
- **THEN** `git remote get-url origin` prints `git@example.com:r.git`

#### Scenario: Remove after confirm
- **WHEN** `origin` has remote-tracking branch `origin/main` and the user removes `origin` and confirms `Remove remote origin?`
- **THEN** `git remote` prints nothing and `refs/remotes/origin/main` no longer exists

#### Scenario: Remove cancelled
- **WHEN** the user cancels the `Remove Remote` confirm
- **THEN** `git remote` still prints `origin`

#### Scenario: Empty URL
- **WHEN** the user adds a remote with an empty URL
- **THEN** the error bar shows `invalid url: ` and no remote is added

### Requirement: Clone
`Clone…` SHALL open a dialog titled `Clone Repository` with `URL:` and `Directory:` fields. The directory SHALL default to the current repo's parent directory joined with the URL's last path segment minus `.git`, and SHALL be absolute. OK SHALL run `git clone -- <url> <directory>` and, on success, call `app.openRepo(directory)`, which loads the cloned repo in the current window and adds it to Open Recent.

#### Scenario: Clone a local repository
- **WHEN** the user clones the path of another local repo `src` into `<tmp>/dst`
- **THEN** `<tmp>/dst/.git` exists, the window shows `dst`'s log, the toolbar shows its current branch, and File ▸ Open Recent lists `<tmp>/dst` first

#### Scenario: Directory not empty
- **WHEN** the directory already exists and holds a file
- **THEN** the error bar shows git's `already exists and is not an empty directory` message and the window keeps the current repo

#### Scenario: Relative directory
- **WHEN** the user enters `dst` as directory
- **THEN** the error bar shows `invalid directory: dst`

#### Scenario: Credentials needed
- **WHEN** the URL is an https remote that asks for a password
- **THEN** the error bar shows git's message and no prompt hangs, because terminal prompts are disabled

### Requirement: Unshallow Repository
`Unshallow Repository` SHALL run `git fetch --unshallow` and refresh.

#### Scenario: Unshallow
- **WHEN** the repo was cloned with `--depth 1` from a source with 3 commits and the user picks `Unshallow Repository`
- **THEN** `git rev-parse --is-shallow-repository` prints `false`, the log shows 3 commits, and the menu item is gone

### Requirement: Push Tag in the branch menu
The branch menu (`branch`) SHALL show, between separators after the pull items, a `Push Tag` submenu with one `Push to <remote>` item per remote, visible only when the menu's ref is a tag. Each item SHALL run `git push <remote> refs/tags/<tag>:refs/tags/<tag>` and refresh.

#### Scenario: Items for a tag
- **WHEN** the branch menu resolves for tag `v1` in a repo with remotes `origin` and `backup`
- **THEN** it shows `Push Tag` with `Push to origin` and `Push to backup`

#### Scenario: Hidden for a branch
- **WHEN** the branch menu resolves for local branch `main`
- **THEN** no `Push Tag` item is shown

#### Scenario: Push one tag
- **WHEN** `remotesPushTag` runs with `remote: 'origin'`, `tag: 'v1'`
- **THEN** `git ls-remote --tags origin` lists `refs/tags/v1` and no other new tag

### Requirement: Op input validation
Remote names and tags SHALL pass `ctx.ref`. URLs SHALL be non-empty, SHALL NOT start with `-` or `ext::`, and SHALL hold no control characters, else fail `invalid url: <url>`. The clone directory SHALL be an absolute path without control characters, else fail `invalid directory: <dir>`.

#### Scenario: Option-like URL
- **WHEN** `remotesAdd` is called with `url: '--upload-pack=touch x'`
- **THEN** the API answers 400 with `invalid url: --upload-pack=touch x`

#### Scenario: ext transport
- **WHEN** `remotesClone` is called with `url: 'ext::sh -c touch% x'`
- **THEN** the API answers 400 with `invalid url: ext::sh -c touch% x`

