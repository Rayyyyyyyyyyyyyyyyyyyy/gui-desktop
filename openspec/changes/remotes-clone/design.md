## Context

Core reads remotes (`branches` op returns `remotes: { name, url }[]`, kept in `app.state.remotes`) but cannot change them, clone, or unshallow. WebStorm's Git menu has `Manage Remotes…`, `Clone…` and `Unshallow Repository`, and its `Git.Branch` menu has a `Push Tag` group for tag refs. This change adds them as `features/remotes-clone/`.

## Goals / Non-Goals

**Goals:**
- Add, edit the URL of, and remove remotes. Clone a URL into a directory and open it. Unshallow a shallow repo. Push one tag to a chosen remote.

**Non-Goals:**
- Renaming a remote, separate push URLs, fetch refspecs.
- Clone options (depth, branch, submodules) and progress display.
- Cloning from a window with no repo open. See Open Questions.

## Decisions

1. **Data shape.** Remotes come from `app.state.remotes`; no new client state except a cached `shallow: boolean`, set by an `app.onRefresh` hook, so the menu's `visible` stays synchronous.

2. **Ops** (`features/remotes-clone/server.js`):

   | Op | Body | git |
   |---|---|---|
   | `remotesAdd` | `{ name, url }` | `git remote add -- <name> <url>` |
   | `remotesSetUrl` | `{ name, url }` | `git remote set-url -- <name> <url>` |
   | `remotesRemove` | `{ name }` | `git remote remove <name>` |
   | `remotesClone` | `{ url, dir }` | `git clone -- <url> <dir>` (cwd is the current repo; the target is absolute). Returns `{ dir }` |
   | `remotesShallow` | `{}` | `git rev-parse --is-shallow-repository` → `{ shallow }` |
   | `remotesUnshallow` | `{}` | `git fetch --unshallow` |
   | `remotesPushTag` | `{ remote, tag }` | `git push <remote> refs/tags/<tag>:refs/tags/<tag>` |

   `--` before name and URL was verified for `git remote add`, `set-url` and `git clone`. The URL validator is local to this feature, because `ctx` has none: it rejects a leading `-` (option injection through `--upload-pack`) and `ext::` (command execution through a transport), on top of git's own `protocol.allow` defaults.

3. **Client** (`features/remotes-clone/client.js`, `ui/remotes.js`):

   | Item | Menu | Position |
   |---|---|---|
   | `Unshallow Repository` (visible when shallow) | `main` | after `Fetch` |
   | `'-'`, `Manage Remotes…`, `Clone…` | `main` | last |
   | `'-'`, `Push Tag` ▸ `Push to <remote>` per remote | `branch` | before `Rename…`, so it lands after the pull items and before core's separator, as in WebStorm |

   - `Git Remotes` is a feature-owned modal (`.remotes-dialog`) because it needs a list with three buttons. `Add`, `Edit` and the `Remove` confirm use `app.dialog`.
   - `Clone…` uses `app.dialog`. On success the page loads `/?repo=<dir>&token=<current token>` in the same window (`location.assign`); `main.js` allows same-origin navigation.
   - `Push Tag` is visible when `ctx.branch.tag` is true. `docs/features.md` gives the `branch` ctx no tag field today, so the item stays hidden until tags reach that menu.

## Risks / Trade-offs

- [Same-window navigation after Clone bypasses `main.js`] → its window-to-repo map still names the old repo, and Open Recent does not list the clone. Choosing the old repo in Open Recent would focus this window. Fixing it needs a `main.js` change.
- [Clone blocks the request until git finishes] → acceptable for a personal tool; no progress bar.
- [`git remote remove` deletes the remote-tracking branches] → the confirm names the remote. Nothing on the remote server is deleted.

## Open Questions

- The proposal said "Push Tags". WebStorm's group (`GitPushTagsActionGroup`, package `git4idea.actions.tag`) is labelled `Push Tag` (`action.Git.Push.Tag.text`) with `Push to {0}` children, and acts on a tag ref. `tools/parity.py`'s `ANON` table maps it to `Push Tags`, so the ledger keeps it missing until that entry reads `Push Tag`. That file is outside this change.
- How a tag reaches the `branch` menu (`ctx.branch.tag`, assumed here) depends on `branches-popup-layout`, which adds a Tags section.
- WebStorm may show a single `Push to origin` inline when there is one remote. Unverified; this design always uses the submenu.
- Clone from an empty window: `app.api` needs a repo, and the server resolves `body.repo` before any op. Cloning without a repo needs a core change.
- WebStorm's clone dialog title and field labels are unverified. `Clone Repository`, `URL:` and `Directory:` are ours, and so is `Edit Remote`.
