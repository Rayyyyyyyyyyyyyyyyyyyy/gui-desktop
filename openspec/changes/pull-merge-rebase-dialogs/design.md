## Context

Core has `Update Project` (`git pull`), branch-menu merge and rebase without options, and `Reset Current Branch to Here…` on a log row. WebStorm's Git menu also has `Pull…`, `Merge…`, `Rebase…` and `Reset HEAD…` dialogs with options, and its branches popup has `Checkout Tag or Revision…`. This change adds those dialogs as `features/pull-merge-rebase-dialogs/`.

## Goals / Non-Goals

**Goals:**
- The five dialogs, with WebStorm's titles, labels and option descriptions, running the matching git command.

**Non-Goals:**
- `--no-commit`, `--no-verify`, `--allow-unrelated-histories` and the other WebStorm options the proposal does not list.
- Interactive rebase. See Open Questions.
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
   | `dialogCheckout` | `{ ref }` | `git checkout <ref> --` |
   | `dialogRefs` | `{}` | `git for-each-ref --format=%(refname:short) refs/heads refs/remotes refs/tags`, dropping `*/HEAD` |

   `--no-rebase` is explicit for the non-rebase modes. Since git 2.27 a bare `git pull` on diverged branches with no `pull.rebase` config refuses to run. `git checkout <ref> --` makes a ref that also names a file mean the ref.

3. **Client** (`features/pull-merge-rebase-dialogs/client.js`, `ui/refDialog.js`):

   | Item | Menu | Position |
   |---|---|---|
   | `Pull…` | `main` | after `Update Project` |
   | `'-'`, `Merge…`, `Rebase…` | `main` | after `Fetch` |
   | `Checkout Tag or Revision…` | `main` | after `New Branch…` (interim) |
   | `Reset HEAD…` | `main` | after `New Tag…` |

   `remotes-clone` installs later (name order) and puts `Unshallow Repository` right after `Fetch`, ahead of this separator, which is WebStorm's order. `patches` installs earlier and its `Patch` group ends up after `Reset HEAD…`.

   Pull, Merge, Rebase and Reset use `app.dialog` (text, radio and textarea fields). Defaults come from `app.state.currentBranch`, `app.state.branches` (upstream) and `app.state.remotes`. Each run is `try { await app.api(...) } finally { await app.refresh() }`.

   Checkout Tag or Revision uses a small feature-owned modal (`ui/refDialog.js`, class `.pmr-ref-dialog`) with an `<input list>` and a `<datalist>` filled from `dialogRefs`, because `app.dialog` text fields have no completion and `docs/features.md` forbids touching core elements. Esc cancels, ↩ submits, key events stop at the modal.

## Risks / Trade-offs

- [`git checkout` of a remote branch detaches HEAD] → WebStorm may instead create a tracking branch. See Open Questions.
- [Long pulls block the request] → same as core `Update Project`; no progress UI.
- [`tools/parity.py` already counts `Pull…`, `Merge…` and `Rebase…` as done] → it matches labels as substrings with `…` stripped, so `Pull` in `Pull into …` matched. The e2e here is the real proof for those three.

## Open Questions

- Interactive rebase hand-off to `rebase-engine`: `docs/features.md` gives no way for one feature to find or call another. Until it does, `Rebase…` has no `--interactive` option. A possible core addition: a registry of named actions on `app`.
- `Checkout Tag or Revision…` belongs to WebStorm's branches popup (`Git.Branches.List`), which `branches-popup-layout` lists in its actions section. Which change owns the action, and how the popup calls this dialog, is open. The Git menu entry here is interim and not WebStorm's placement.
- Completion inside `app.dialog` text fields (an `options` list rendered as a `<datalist>`) would let Merge and Rebase complete refs too and remove `ui/refDialog.js`. That is a core change.
- WebStorm's `Checkout Tag or Revision…` behaviour for a remote branch name (detach, or create a tracking branch) is unverified.
- WebStorm has no radio label for "no option". `No options` is ours, and so is the title `Checkout Tag or Revision` of the ref dialog.
