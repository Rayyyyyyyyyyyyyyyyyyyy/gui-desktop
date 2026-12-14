## 1. Server ops

- [ ] 1.1 `features/remotes-clone/server.js`: local `url()` and `dir()` validators with the messages from the spec
- [ ] 1.2 `remotesAdd`, `remotesSetUrl`, `remotesRemove`
- [ ] 1.3 `remotesClone`, `remotesShallow`, `remotesUnshallow`, `remotesPushTag`

## 2. Client

- [ ] 2.1 `features/remotes-clone/client.js`: `Unshallow Repository` after `Fetch` with the `onRefresh` shallow cache; separator, `Manage Remotes…`, `Clone…` last in `main`
- [ ] 2.2 `ui/remotes.js`: `Git Remotes` modal with the list and `Add` / `Edit` / `Remove`; dialogs and the remove confirm through `app.dialog`; refresh and re-render after each change
- [ ] 2.3 `Clone…` dialog with the default directory, then same-window load of the clone
- [ ] 2.4 `Push Tag` ▸ `Push to <remote>` in `branch` before `Rename…`, visible only for `ctx.branch.tag`

## 3. Tests and verification

- [ ] 3.1 API tests `features/remotes-clone/test/remotes-clone.test.js`: add, duplicate add error, set-url, remove deletes `refs/remotes/origin/*`; clone a local repo, non-empty directory error, `invalid directory: dst`, credential failure against a local node http server that answers 401; shallow detection and unshallow on a `--depth 1` clone of a `file://` URL; push one tag to a bare remote; 400s for `invalid url: --upload-pack=touch x`, `invalid url: ext::sh -c touch% x`, empty URL
- [ ] 3.2 Unit test: `resolve` of the `branch` menu with this feature's contribution shows `Push Tag` ▸ `Push to origin`, `Push to backup` for `{ name: 'v1', tag: true }` and nothing for `main`
- [ ] 3.3 E2E `features/remotes-clone/test/remotes-clone.e2e.js`: Git ▸ `Manage Remotes…`, `Add` `origin` with a bare repo path, assert the list row and `git remote get-url origin`; then `Remove` and confirm, assert the list is empty. At most 2 screenshots (Git Remotes dialog)
- [ ] 3.4 `python3 -I tools/parity.py` shows `Git.Configure.Remotes`, `Git.Clone`, `Git.Unshallow` as done (`GitPushTagsActionGroup` stays missing until the `ANON` label is fixed, see design.md)
- [ ] 3.5 `npm test` and `npm run e2e` pass
