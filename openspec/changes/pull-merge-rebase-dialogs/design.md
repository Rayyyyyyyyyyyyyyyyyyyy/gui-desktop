## Context

Core has `Update Project` (`git pull`), branch-menu merge and rebase without options, and `Reset Current Branch to Here…` on a log row. WebStorm's Git menu also has `Pull…`, `Merge…`, `Rebase…` and `Reset HEAD…` dialogs with options. This change adds those dialogs as `features/pull-merge-rebase-dialogs/`.

## Goals / Non-Goals

**Goals:**
- The four dialogs, with WebStorm's titles, labels and option descriptions, running the matching git command.

**Non-Goals:**
- `--no-commit`, `--no-verify`, `--allow-unrelated-histories` and the other WebStorm options the proposal does not list.
- The interactive rebase dialog itself. `rebase-engine` owns it and provides it as `rebase.interactive`.
- `Checkout Tag or Revision…`. `branches-popup-layout` owns it.
- Fetching from inside the Pull dialog to refresh the branch list.

## Decisions

1. **Data shape.** Each option set is one enum, not a set of checkboxes, so illegal combinations (`--rebase` with `--no-ff`, `--squash` with `--no-ff`) cannot be sent:
   - pull `mode`: `merge | rebase | ff-only | no-ff | squash`
   - merge `mode`: `default | no-ff | ff-only | squash`
   - reset `mode`: `soft | mixed | hard | keep`
   WebStorm shows checkboxes in a `Modify options` popup and disables conflicting ones; a radio group is the same set of legal states.

2. **Ops** (`features/pull-merge-rebase-dialogs/server.js`):

   | Op | Body | git |
   |---|---|---|
   | `dialogPull` | `{ remote, branch, mode }` | `git pull <--rebase \| --no-rebase> [--ff-only \| --no-ff \| --squash] <remote> <branch>` |
   | `dialogMerge` | `{ name, mode, message? }` | `git merge [--no-ff \| --ff-only \| --squash] [-m <message>] <name>` |
   | (core) `rebase` | `{ onto, branch? }` | `git rebase <onto> [<branch>]` |
   | `dialogReset` | `{ ref, mode }` | `git rev-parse -q --verify --end-of-options <ref>^{commit}` (fail → `The specified commit expression did not pass validation.`), then `git reset --<mode> <hash>` |

   `--no-rebase` is explicit for the non-rebase modes. Since git 2.27 a bare `git pull` on diverged branches with no `pull.rebase` config refuses to run.

3. **Client** (`features/pull-merge-rebase-dialogs/client.js`):

   | Item | Menu | Position |
   |---|---|---|
   | `Pull…` | `main` | after `Update Project` |
   | `'-'`, `Merge…`, `Rebase…` | `main` | after `Fetch` |
   | `Reset HEAD…` | `main` | after `New Tag…` |

   `remotes-clone` installs later (name order) and puts `Unshallow Repository` right after `Fetch`, ahead of this separator, which is WebStorm's order. `patches` installs earlier and its `Patch` group ends up after `Reset HEAD…`.

   Pull, Merge, Rebase and Reset use `app.dialog` (text, radio and textarea fields). Defaults come from `app.state.currentBranch`, `app.state.branches` (upstream) and `app.state.remotes`. Each run is `try { await app.api(...) } finally { await app.refresh() }`.

   Rebase… adds a `--interactive` checkbox only when `app.use('rebase.interactive')` is defined when the dialog opens. `app.dialog` has no disabled field, so a missing service leaves the option out instead of greying it. With `--interactive` checked, OK checks out the source branch with `app.checkout(branch)` when one is given (what `git rebase -i <onto> <branch>` does first), then calls `app.use('rebase.interactive')(onto)`. The engine's dialog, confirms and runner take over from there.

## Risks / Trade-offs

- [Long pulls block the request] → same as core `Update Project`; no progress UI.
- [`tools/parity.py` already counts `Pull…`, `Merge…` and `Rebase…` as done] → it matches labels as substrings with `…` stripped, so `Pull` in `Pull into …` matched. The e2e here is the real proof for those three.

## Open Questions

- Completion inside `app.dialog` text fields (an `options` list rendered as a `<datalist>`) would let Merge and Rebase complete refs. That is a core change.
- WebStorm has no radio label for "no option". `No options` is ours.
