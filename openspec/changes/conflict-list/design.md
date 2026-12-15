## Context

`parseStatus` maps unmerged codes (`UU`, `AA`, `DU`…) to `M`, so a conflicted file looks like an ordinary change. Core `commit` refuses during any in-progress operation, which keeps `MERGE_HEAD` safe but makes a merge impossible to finish here. This change adds WebStorm's conflict list, Accept Yours / Accept Theirs, and the one core edit that lets a resolved merge be committed. `merge-viewer` adds the 3-way tool later as the `merge.tool` service (`app.provide`/`app.use` from `core-hooks`).

## Goals / Non-Goals

**Goals:**
- Show conflicts, resolve them by side, and commit the resolved merge with both parents.

**Non-Goals:**
- The 3-way merge tool (`merge-viewer`).
- Committing a resolved cherry-pick or revert. Their state files stay guarded until a change asks for them.
- Partial (hunk) commits during a merge. Git cannot express them, so they are refused.

## Decisions

1. **Data shape.** `Conflict = { path, yours: 'Modified' | 'Deleted', theirs: 'Modified' | 'Deleted' }`. It is built from `git ls-files -u -z` lines `<mode> <sha> <stage>\t<path>`, grouped by path. Stage 2 is ours and stage 3 is theirs. During a rebase (`rebase-merge/` or `rebase-apply/` exists) the server swaps them, because git's "ours" is then the upstream. WebStorm does the same swap. The client keeps `Set<path>` of conflicts, which an `app.onRefresh` hook refills. Menu `visible` and `enabled` read it synchronously.

2. **Ops** (`features/conflict-list/server.js`):

   | op | body | git |
   |---|---|---|
   | `conflictList` | — | `ls-files -u -z`; `rev-parse --git-path rebase-merge --git-path rebase-apply` for the swap |
   | `conflictAccept` | `{ paths, side }` | `ctx.paths(paths)`, `side` ∈ {yours, theirs}. Each path must be in `ls-files -u`. If the chosen stage exists: `checkout --ours|--theirs -- <paths>` then `add -- <paths>`. Otherwise `rm -q -- <paths>` |

3. **Core edit, `server.js` `commit`.** The existing in-progress check splits in two. If `MERGE_HEAD` is the only state file and `git ls-files -u` is empty, take the merge path: validate the message, refuse `amend` and any `hunks`, `git add -A -- <whole paths>` when the list is not empty, then `git commit -q -m <msg>`. Otherwise keep today's refusal and message unchanged, so the existing API test stays green. The step-1 `git reset` is never reached on the merge path. That is what keeps `MERGE_HEAD` and the merged index. Files that git merged cleanly are already staged, so they are in the merge commit even when unchecked. That is git's merge semantics, and WebStorm also commits the whole merge.

4. **UI contribution points.**
   - `app.contribute('change', [Merge…, Accept Theirs, Accept Yours, '-'], { anchor: 'first' })`, each `visible: (ctx) => ctx.files.length && ctx.files.every(isConflict)`.
   - `app.contribute('main', ['-', Resolve Conflicts…], { anchor: 'after', relativeTo: 'Fetch' })`. Features install in name order, so `repo-state-banner`'s Merge ▸ / Rebase ▸, inserted after Fetch later, land above it.
   - The `Conflicts` dialog is a feature-owned modal (`.modal` / `.dialog` classes from `public/style.css`, table under `.conflict-*`), because `app.dialog` has no table with per-row selection. Accept buttons call `conflictAccept`, then `app.refresh()` in `finally`, then reload the table.
   - The Merge Conflicts group: `app.addChangesGroup({ id: 'conflicts', title: 'Merge Conflicts', order: 'first', checkable: false, match: (change) => conflicts.has(change.path) })` in `install`. Core keeps matched files out of Changes and never sends them to commit. Right-click opens the `change` menu, so the Conflicts group items above apply. The group header has no Resolve link, because `addChangesGroup` takes no header actions. Resolve Conflicts… stays in the Git menu.

5. **Merge tool service.** Merge… calls `app.use('merge.tool')` at call time, and its `enabled` checks the same call synchronously. The service is `async (path) => boolean`, true when the file was resolved. `merge-viewer` provides it. With no provider, Merge… is disabled.

6. **Accept does not confirm.** WebStorm does not confirm either. Accepting a side is the user's explicit resolution, and the overwritten file holds conflict markers, not committed work.

## Risks / Trade-offs

- [Accept Yours overwrites manual edits made to a conflicted file in an external editor] → the same as WebStorm. The file still shows in the Merge Conflicts group until accepted, which tells the user it is unresolved.
- [The commit path relies on `ls-files -u` being empty at commit time] → it is re-read inside the op, never taken from the client.
- [The client conflict set is one refresh old] → `conflictAccept` re-checks every path and fails `not in conflict: <path>`.

## Open Questions

- When every conflict was resolved to "yours", the Changes tree has no files to check. The server accepts an empty selection during a merge, but whether the core Commit button sends an empty list is not documented.
- WebStorm titles the columns `Yours (<branch>)` and `Theirs (<branch>)` when the branches are known. This design uses plain `Yours` and `Theirs`.
