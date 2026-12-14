## Why

WebStorm's Push…, Pull…, Merge…, Rebase… and Reset HEAD… open dialogs with options and previews. Here they run blind or are missing. Manage Remotes…, Clone…, Unshallow, Push Tags, Checkout Tag or Revision… and Commit Message History are also missing.

## What Changes

- **Push…** dialog: outgoing commits per branch with their files, a target branch, Push Tags, and Force Push (`--force-with-lease`, with a confirm). ⌘⇧K and the toolbar Push open it.
- **Pull…**, **Merge…**, **Rebase…** dialogs with WebStorm's main options (remote and branch, --ff-only/--no-ff/--squash, --rebase, onto).
- **Reset HEAD…** (main menu) with the same mode choice as the log reset. **Checkout Tag or Revision…** with a ref input.
- **Manage Remotes…** (add, edit URL, remove), **Clone…** (URL plus directory, then open the repo in the window), **Unshallow Repository** (visible when the repo is shallow), and **Push Tags** submenu in the branch menu.
- **Commit Message History**: ⌥⌘↓ in the message box or a button opens recent messages (`git log --format=%B` of the user's commits plus messages typed in this session).
- Label the amend checkbox "Amend" as WebStorm does. It is done in core, and `tools/parity.py` gets an alias.

## Capabilities

### New Capabilities
- `repo-dialogs`: the option dialogs for push, pull, merge, rebase and reset, plus remotes, clone, unshallow, tags and message history.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits only `features/repo-dialogs/**`. The toolbar Push and ⌘⇧K rebind through `api.bindKey` and `contribute`.
