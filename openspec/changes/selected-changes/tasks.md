## 1. Server op

- [ ] 1.1 `features/selected-changes/server.js`: `selectedChangesApply` validating `hash`, non-empty `paths`, boolean `reverse`
- [ ] 1.2 Build the diff against the first parent, or with `--root` for a root commit; fail on an empty diff
- [ ] 1.3 Apply: touched paths → `git ls-files -z` → `git add -A --` → `git apply --3way [-R] -`

## 2. Client

- [ ] 2.1 `features/selected-changes/client.js`: separator, `Revert Selected Changes`, `Cherry-Pick Selected Changes` after `Show Diff` in `changesBrowser`, visible only with `ctx.commit.hash` and `parents`
- [ ] 2.2 `run` calls the op with `ctx.files` paths and refreshes in `finally`

## 3. Tests and verification

- [ ] 3.1 API tests `features/selected-changes/test/selected-changes.test.js`: cherry-pick two of three files; added file; root commit; conflict leaves `UU a.txt`; revert one file of HEAD; revert a deletion; revert conflict; no commit created in every case (`git rev-parse HEAD` unchanged); 400s for `invalid hash: zz` and `no files selected`
- [ ] 3.2 E2E `features/selected-changes/test/selected-changes.e2e.js`: select a commit on another branch in the log, right-click one of its files in the details, pick `Cherry-Pick Selected Changes`, and assert the file appears in the Changes tree and its content on disk. At most 2 screenshots (the changes-browser menu)
- [ ] 3.3 `python3 -I tools/parity.py` shows `Vcs.ApplySelectedChanges` and `Vcs.RevertSelectedChanges` as done
- [ ] 3.4 `npm test` and `npm run e2e` pass
