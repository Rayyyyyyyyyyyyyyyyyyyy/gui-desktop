## 1. Server ops

- [ ] 1.1 `features/patches/server.js`: `patchLocal` and `patchCommits` with the `--binary` diff args from design.md; `ctx.paths` and `ctx.hash` on input
- [ ] 1.2 `patchCheck`: parse `git apply --numstat -z` (including the rename form), `ctx.relPath` every path, fail `patch is empty` on an empty or non-string body
- [ ] 1.3 `patchApply`: touched paths → `git ls-files -z` → `git add -A --` → `git apply --3way -`

## 2. Client

- [ ] 2.1 `features/patches/client.js`: download helper (Blob + temporary `<a download>`) created inside callbacks only
- [ ] 2.2 `Create Patch from Local Changes…` in `change` before `Copy as Patch to Clipboard`
- [ ] 2.3 `Create Patch…` in `commit` after `Copy Revision Number`, on `ctx.selectedCommits`
- [ ] 2.4 Apply flow: file picker or clipboard → `patchCheck` → `Apply Patch` dialog → `patchApply` → `app.refresh()` in `finally`
- [ ] 2.5 Git menu: separator plus `Patch` submenu after `New Tag…`; Create disabled when nothing is checked

## 3. Tests and verification

- [ ] 3.1 API tests `features/patches/test/patches.test.js`: local patch with modified, untracked and binary files applies in a clone; one and two commits; root commit; `patchCheck` file counts and `invalid path: ../evil`; `patchApply` clean 3-way with an unrelated local edit, conflict leaves `UU f`, `.git/hooks/x` rejected; 400s for `invalid hash: -x` and `patch is empty`
- [ ] 3.2 E2E `features/patches/test/patches.e2e.js`: right-click a modified file → `Create Patch from Local Changes…` → download content matches; roll back; Git ▸ Patch ▸ `Apply Patch from Clipboard…` with that text → `Apply Patch` dialog lists the file → Apply → file shows as modified again. At most 2 screenshots (Patch submenu, Apply Patch dialog)
- [ ] 3.3 `python3 -I tools/parity.py` shows `ChangesView.CreatePatch`, `ChangesView.CreatePatchFromChanges`, `ChangesView.ApplyPatch`, `ChangesView.ApplyPatchFromClipboard` as done
- [ ] 3.4 `npm test` and `npm run e2e` pass
