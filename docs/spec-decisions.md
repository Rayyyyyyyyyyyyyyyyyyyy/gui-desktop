# Spec decisions (user approved 2026-12-15)

Goal: WebStorm Git parity for this personal Electron Git GUI. The user reviewed the open questions from the 23 parity specs and approved these resolutions. Apply them to the specs before any implementation.

## D1. Use the core-hooks API; no parity change edits core for these

`openspec/changes/core-hooks/` (proposal, spec, design) defines the hooks. Every parity change depends on `core-hooks`: add it to each proposal's "Depends on". Replace invented or core-editing approaches as follows:

| Change | Replace with |
|---|---|
| file-history | `app.openMenuById('changesBrowser', extra, x, y)` instead of `openMenuById`/`menuCtx`/`menuItems` invented names; resolve its open question |
| stash | `app.openMenuById` if it opens a contributed menu for its own list; otherwise keep `openMenu(resolve(...))` |
| conflict-list | `app.addChangesGroup({ id: 'conflicts', title: 'Merge Conflicts', order: 'first', checkable: false, match })`; drop the `public/changes.js` option and the open question. Offer Merge… via `app.use('merge.tool')` |
| merge-viewer | `app.provide('merge.tool', fn)` instead of importing conflict-list's `ui/merge-tool.js` |
| rebase-engine | `app.provide('rebase.interactive', fn)` for the dialog entry point; keep its own `ui/` modules for rebase-log-actions to import only if they stay within one dependency chain, else use a provided service |
| rebase-log-actions | `app.setMessage` for Fixup…/Squash Into…; contribute Edit Commit Message… with `{ anchor: 'replace', relativeTo: 'Edit Commit Message…' }`; remove the `public/menu.js` edit and the open questions |
| commit-message-history | `app.getMessage`/`app.setMessage` and `bindKey('message', 'Alt+Meta+ArrowDown', fn)`; remove the `public/changes.js` edit. Only core edit left: the `tools/parity.py` alias |
| remotes-clone | `app.openRepo(dir)` after Clone; Open Recent now updates (resolve that open question). Clone from an empty window stays an open question |
| pull-merge-rebase-dialogs | `--interactive` uses `app.use('rebase.interactive')`, disabled when undefined |
| diff-display-modes | `app.settings.get/set` (global, shared by all repos, as in WebStorm) instead of `.git/gui-desktop.json` |

## D2. `Checkout Tag or Revision…` belongs to branches-popup-layout only

Remove it from pull-merge-rebase-dialogs: its requirement, its scenarios, the menu-order sentence, the design rows and the open question, task 2.4 (`ui/refDialog.js`), and the proposal line. branches-popup-layout keeps it (op `branchPopupCheckout`) and also contributes it to the Git menu `main` after `New Branch…`.

## D3. Behaviour choices

- repo-state-banner: **Skip Commit keeps its confirm** (it drops a commit's changes). No change needed. State the reason in design.md.
- diff-chunk-revert: **no confirm** before reverting a chunk, matching WebStorm. Keep the 10 s Undo banner. Update spec scenarios and tasks.
- push-dialog: **Force Push lives in the Push button's dropdown**, as in WebStorm, not as a separate button. It still asks for confirmation and still uses `--force-with-lease`.
- stash: **remove "Include untracked"**. WebStorm 2024.3 has no such option.

## Fences and report

- Edit only `openspec/changes/<name>/` for the changes named above, plus each other parity change's proposal "Depends on" line. Do not edit `core-hooks`, `feature-modules`, code or tools. Do not commit. Do not spawn agents.
- After editing, run `openspec validate <name> --type change --strict` for every change you touched.
- Report in under 20 lines: each change touched, valid or not, any decision you could not apply and why.
