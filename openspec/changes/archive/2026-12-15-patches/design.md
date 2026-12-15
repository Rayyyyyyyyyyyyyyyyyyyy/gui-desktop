## Context

Core has `Copy as Patch to Clipboard` (op `patch`, no `--binary`). WebStorm also creates patch files from local changes and from commits, and applies patch files or clipboard text. This change adds those as `features/patches/`, using only the `app` API from `docs/features.md` and the server `ctx`.

## Goals / Non-Goals

**Goals:**
- Create a patch from selected or checked local files and from selected commits, saved as a download.
- Apply a patch from a file or the clipboard, after a preview, with a 3-way fallback.
- Git menu `Patch` submenu in WebStorm order.

**Non-Goals:**
- WebStorm's `Patch File Settings` dialog (base path, encoding, reverse, to clipboard). The download's save dialog picks the path.
- Honouring excluded hunks in Create Patch from Local Changes. Whole files only.
- `Create Patch…` in the changes-browser menu (`Vcs.Log.ChangesBrowser.Popup`). The proposal scopes it to selected commits.
- A merge dialog for conflicts. Conflicts are left as markers for `conflict-list` / `merge-viewer`.

## Decisions

1. **Data shape.** A patch is a string. The preview is `{ files: [{ path, added, removed }] }` from `git apply --numstat -z` (binary files report `-`, shown as `bin`). No other state.

2. **Ops** (`features/patches/server.js`; `DIFF` = `--no-color --no-ext-diff --no-renames --binary --src-prefix=a/ --dst-prefix=b/`):

   | Op | Body | git |
   |---|---|---|
   | `patchLocal` | `{ paths }` | per path: in HEAD (`cat-file -e HEAD:p`) → `git diff DIFF HEAD -- p`; else `git diff DIFF --no-index -- /dev/null p` (exit 1 ok). Concatenate. Returns `{ patch }` |
   | `patchCommits` | `{ hashes }` (log order, newest first) | reverse the list; per hash: first parent from `git rev-list --parents -n1 h --` → `git diff DIFF p0 h`; root → `git diff-tree -p DIFF --root h`. Concatenate. Returns `{ patch }` |
   | `patchCheck` | `{ patch }` | `git apply --numstat -z -` with the patch on stdin. Every path goes through `ctx.relPath`. Returns `{ files }` |
   | `patchApply` | `{ patch }` | touched paths as in `patchCheck`; tracked subset `git ls-files -z -- paths`; `git add -A -- tracked`; `git apply --3way -` |

   The `git add` step exists because `git apply --3way` implies `--index` and refuses a file whose working tree differs from the index (`f: does not match index`, verified). In this app the index carries no user state: the commit op rebuilds it from the checkboxes. Plain `git apply` was rejected: it fails when a context line has a local edit (verified), which is the common case.

   Concatenating commit diffs, instead of one combined diff per file, keeps each commit's hunks valid against its own parent. `git apply` accepts the same path twice in one input (verified with `--check`).

3. **Client** (`features/patches/client.js`, DOM only inside callbacks):
   - `app.contribute('change', [item], { anchor: 'before', relativeTo: 'Copy as Patch to Clipboard' })`.
   - `app.contribute('commit', [item], { anchor: 'after', relativeTo: 'Copy Revision Number' })`, acting on `ctx.selectedCommits`.
   - `app.contribute('main', ['-', { label: 'Patch', items: [...] }], { anchor: 'after', relativeTo: 'New Tag…' })`. Features install in name order, so `pull-merge-rebase-dialogs` (later) inserts `Reset HEAD…` between `New Tag…` and this separator, which is WebStorm's order.
   - Download: a `Blob` and a temporary `<a download>` the feature creates and removes.
   - File picker: a temporary `<input type="file" accept=".patch,.diff">`; `file.text()`.
   - Clipboard: `navigator.clipboard.readText()`.
   - Preview: `app.dialog({ title: 'Apply Patch', message: <one line per file>, ok: 'Apply' })`. Apply runs `app.api('patchApply')` inside `try … finally app.refresh()`.

## Risks / Trade-offs

- [`git add` of touched files changes the index] → no visible effect in this app's commit model. A user who staged in a terminal loses that staging for those files, which the core commit already does.
- [`--3way` needs the preimage blobs] → git tries a plain apply first. A patch from another repo whose hunks do not apply directly, and whose blobs are missing here, fails with git's message in the error bar.
- [Large patches travel as JSON] → fine for text patches. Huge binary patches are slow. Accepted.
- [Clipboard read permission] → Playwright grants `clipboard-read` in the test context. Electron grants permissions by default; not verified in Electron because the brief forbids launching it.

## Open Questions

- Electron's default download handling shows a save dialog when no save path is set. This is the "download flow" the proposal names; it is unverified in the real shell (Electron was not launched).
- WebStorm suggests a patch file name from the changelist or commit. The exact rule is unknown; this design uses `local-changes.patch` and `<short hash>.patch`.
- WebStorm's multi-commit `Create Patch…` emits one combined diff per file. This design concatenates per-commit diffs. Both apply the same way; the file text differs.
