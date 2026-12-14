## Context

`public/diff.js` renders hunk header rows (`tr.hunk`) in both viewers. Hunk checkboxes and their listeners belong to `public/changes.js`. A local diff is `git diff HEAD -- path`, or a `/dev/null` diff for a file not in HEAD (`ctx.worktreeDiff`). `docs/features.md` gives features `app.dialog` (the destructive confirm), `app.banner(id, html)` (returns the strip so its buttons can be wired), `app.api`, `app.refresh`, and `app.run`. The core e2e runs without features, so core must work when this feature is absent.

## Goals / Non-Goals

**Goals:**
- Revert one git hunk of a local change to HEAD, confirmed, with a 10 s undo.

**Non-Goals:**
- WebStorm's finer chunks (one per change block inside a git hunk). A git hunk with two change blocks reverts as one.
- Reverting chunks in changes-browser diffs (that is `selected-changes`' Revert Selected Changes), or in added, deleted or untracked files.
- An undo history beyond the latest revert.

## Decisions

1. **Data shape.** The undo record is `{ path, patch }`: the one-hunk patch `buildPatch(header, [hunk])` that the server reverse-applied. The client holds only the latest record, in the banner's closure.
2. **Core default, feature replaces.** `diff.js` adds `app.revertChunk = null`. When it is a function and the diff is a kind `M` local diff whose header has `--- a/` and `+++ b/` lines, `diff.js` renders `<button class="chunk-revert" aria-label="Revert">»</button>` in each hunk header and, on click, calls `app.run(() => app.revertChunk(path, hunk, range))()`. `range` is the hunk's new-side `[first, last]` from `rows`. The feature's `install` assigns the function. All dialog, op and banner logic lives in `features/diff-chunk-revert/client.js`.
3. **Ops** (`features/diff-chunk-revert/server.js`, importing `buildPatch` from `../../git.js`):

   | Op | Body | git |
   |---|---|---|
   | `chunkRevert` | `{ path, hunk }` | `ctx.relPath(path)`; `ctx.worktreeDiff(path)`. A header without `--- a/` and `+++ b/` fails `cannot revert a chunk of an added or deleted file: <path>`. A hunk missing from `hunks` fails `<path>: file changed, refresh`. Then `git apply -R -` with input `buildPatch(header, [hunk])`. Returns `{ patch }` |
   | `chunkRevertUndo` | `{ path, patch }` | `ctx.relPath(path)`; the patch must contain exactly one `diff --git ` line, and it must be `diff --git a/<path> b/<path>`, else fail `invalid patch`. Then `git apply -` with input `patch` |

   `git apply` without `--cached` or `--index` touches only the working tree, which matches the IntelliJ model (the index is rebuilt at commit).
4. **UI contribution points.** The `»` button in `tr.hunk` (from `diff.js`). The confirm is `app.dialog({ title: 'Revert Chunk?', message, ok: 'Revert' })`. The banner is `app.banner('chunk-revert', html)` holding `Reverted a chunk of <esc path>` and `<button>Undo</button>`; a 10 s timer calls `app.banner('chunk-revert', null)` unless a newer revert replaced it. Errors go through `app.run` to the error bar.

## Risks / Trade-offs

- [The undo op applies a client-supplied patch] → it is token-guarded like every op, limited to one file section for the named path, and `git apply` refuses paths outside the work tree. `patches`' Apply Patch… accepts arbitrary patches anyway.
- [The window loses focus while the confirm is open, and focus triggers a refresh that can change the hunk] → the server re-checks that the hunk text is still present and fails with `file changed, refresh` instead of reverting stale lines.
- [`git apply -R` honours `core.autocrlf` and whitespace config] → the same config produced the diff, so it reverses cleanly. Any failure shows git's stderr.

## Open Questions

- WebStorm reverts without a confirm and relies on editor undo. The proposal asks for a confirm, which this design keeps. Should the confirm go, now that Undo exists?
- `app.revertChunk` is a new `app` member owned by `diff.js`. Should it be documented in `docs/features.md`? The proposal does not list that file.
