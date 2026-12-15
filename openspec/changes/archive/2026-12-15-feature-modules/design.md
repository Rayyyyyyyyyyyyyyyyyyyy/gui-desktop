## Context

v1 and v1.1 (see `docs/spec.md`) put all UI in `public/app.js` (~570 lines), the menus in `public/menu.js`, and every op in `server.js`. Eight parity changes will run in parallel worktrees, one agent each. They must not edit shared files, or every merge conflicts.

## Goals / Non-Goals

**Goals:**
- A parity change adds only `features/<name>/**` and `openspec/changes/<name>/**`. Two changes touch core on purpose, each in its own module: `diff-viewer-parity` edits `public/diff.js` and `branches-popup-parity` edits `public/branches.js`.
- The extension points mirror IntelliJ's model (action groups with anchors, tool-window tabs) so the WebStorm ledger maps onto them directly.

**Non-Goals:**
- No plugin isolation or sandboxing. Features are first-party code.
- No build step, bundler or new dependency.
- No hot reload of features.

## Decisions

1. **Discovery by directory, not a manifest.** The server reads `features/*/` at start. A hand-kept list would be a shared file that every change edits. Alternative considered: a `features.json` registry. Rejected because it conflicts on every merge.
2. **Ops receive a ctx instead of importing server internals.** `ctx = { cwd, git, exec, fail, worktreeDiff, splitDiff, ref, hash, relPath, paths, message }`. Validators stay the single boundary (Boundary Discipline) and features never import `server.js`, so there are no cycles. Duplicate op names fail at startup and are never silently overwritten.
3. **Menu contributions copy IntelliJ `add-to-group`.** `MENUS` stays the source of truth for core items. `contribute()` splices feature items in with `first|last|before|after` and a label anchor. `resolve()` is unchanged apart from running after the contributions. Anchoring on labels instead of ids keeps the items readable and matches the ledger. If a referenced label is missing, the item goes last and `console.warn` fires.
4. **Split `app.js` by area before fan-out** (Separate Before Serializing Shared State). The modules are `public/core.js` (state, api(), refresh, hooks, bindKey), `public/components.js` (menu, dialog, banner, tabs), `public/changes.js`, `public/diff.js` (it exports `renderDiff(el, diff, opts)` for features to reuse), `public/log.js` (log + details + changes browser), `public/branches.js` (toolbar popup + branch tree) and `public/app.js` (boot: init modules, load features). This is a pure move. Behavior is unchanged, and the existing e2e proves it.
5. **Tool windows get tabs.** The left pane becomes tabs `[Commit]`, the bottom pane `[Log]`. Features add tabs (Stash, History, Compare, Console…), which matches IntelliJ's Commit and Git tool windows.
6. **Selection is a Set per list.** `state.selectedFiles: Set<path>`, `state.selectedCommits: Set<hash>`, plus an anchor for ⇧-range. Menus get arrays in display order.
7. **Tests by glob.** Node 22 `--test` accepts globs: `node --test 'test/*.test.js' 'features/*/test/*.test.js'`. The e2e files use `.e2e.js`.

## Risks / Trade-offs

- [Label anchors break when a label is renamed] → mitigation: the `console.warn` plus a unit test that resolves every contribution in the repo against the menus.
- [Feature code can still reach into core state] → mitigation: `api.state` is documented as read-only. Writes go through api methods. Reviewers check this.
- [The pure move could break subtle UI wiring] → mitigation: run the existing e2e unchanged before and after. Move in one commit, behavior changes in later commits.

## Migration Plan

Land on `main` before creating any parity worktree. Each parity worktree branches from that commit.
