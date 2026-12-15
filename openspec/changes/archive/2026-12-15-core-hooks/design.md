## Context

The spec writers for the 23 parity changes listed these missing hooks: file-history (`openMenuById`, `menuCtx`, `menuItems`), conflict-list (`changesGroup`), rebase-log-actions (`setMessage`, replacing a core item), remotes-clone (Open Recent after Clone), diff-display-modes (settings that survive restarts, global as in WebStorm), and pull-merge-rebase-dialogs and merge-viewer (calling another feature). The user approved adding them in one core change before the parity wave.

## Goals / Non-Goals

**Goals:** close those gaps with the smallest API that keeps parity changes inside `features/<name>/`.

**Non-Goals:** per-repo settings (features keep using `.git/gui-desktop.json` for those), an event bus, and plugin dependency ordering.

## Decisions

1. **`openMenuById` reuses core's ctx builder.** It does not export separate `menuCtx` and `menuItems` helpers. One call covers every use the specs need, and core keeps one ctx shape.
2. **Feature groups filter before core groups.** Core groups are defined as the remainder, so a file never shows twice. A group with `checkable: false` never enters `state.sel`, so commit can never send it.
3. **`replace` is an anchor, not a new method.** It reuses contribution resolution. A replace collision throws at install, so `install` failure isolation names the feature.
4. **Settings live server-side.** The page origin changes every launch (random port), so localStorage is lost. Ops `settingsGet { key }` and `settingsSet { key, value }` are exempt from `repo` resolution and still check the token. Keys are strings ≤ 100 chars. Values are capped at 64 KB serialised (boundary check).
5. **`openRepo` is a URL change.** `main.js` listens to `did-navigate` on each window and reads `repo` from the localhost URL. That needs no preload or IPC, and `contextIsolation` stays as it is.
6. **`provide`/`use` is a Map on `app`.** It is resolved at call time because features install in name order.

## Risks / Trade-offs

- [A feature group hides files from core groups] → the `match` contract is documented, and the e2e covers conflicted plus modified files.
- [The settings file is shared by concurrent windows] → atomic rename and last-write-wins per key. That is fine for UI preferences.
