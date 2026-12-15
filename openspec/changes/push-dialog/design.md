## Context

Core `push` runs `git push` (or `git push -u <first remote> HEAD`) with no preview. WebStorm's `Push…` shows the outgoing commits, their files, and an editable target first. `docs/features.md` makes `app.push` replaceable: the toolbar Push, ⌘⇧K, Git ▸ `Push…` and `Commit and Push` all call `app.push()`.

## Goals / Non-Goals

**Goals:**
- One Push dialog behind every core push entry point.
- Outgoing commits, files and diffs before pushing; editable remote and target; Push tags; Force Push with `--force-with-lease` behind a confirm.

**Non-Goals:**
- The branch menu `Push…` (core op `pushBranch`) stays as it is. The proposal lists only the four entry points above.
- Several repositories or several branches per dialog. This app has one repo per window, and WebStorm shows the current branch.
- Protected-branch settings, pre-push checks, `Define remote` inside the dialog (use `Manage Remotes…` from `remotes-clone`).

## Decisions

1. **Data shape.** `PushPreview = { branch, remote, target, remotes: string[], upstream: bool, isNew: bool, commits: Commit[] }`, where `Commit` is the core log row from `parseLog`. The client keeps one `PushPreview` plus the selected commit hash; editing remote or target fetches a new preview.

2. **Ops** (`features/push-dialog/server.js`, `LOG_FORMAT` and `parseLog` imported from `../../git.js`):

   | Op | Body | git |
   |---|---|---|
   | `pushPreview` | `{ remote?, target? }` | `git branch --show-current` ('' → fail `Cannot push: HEAD is detached`); `git rev-parse -q --verify HEAD` (empty → fail `Empty repository`); `git remote` (none → fail `no remote configured`); upstream from `git rev-parse --abbrev-ref --symbolic-full-name @{u}` (ok 0 or 128), split by the longest matching remote name; `git rev-parse -q --verify refs/remotes/<remote>/<target>` decides `isNew`; commits: `git log -n 1000 --format=LOG_FORMAT refs/remotes/<remote>/<target>..refs/heads/<branch> --`, or when new `git log -n 1000 --format=LOG_FORMAT refs/heads/<branch> --not --remotes=<remote> --` |
   | `pushRun` | `{ remote, target, tags, force }` | `git push [--force-with-lease] [--tags \| --follow-tags] [-u] <remote> refs/heads/<branch>:refs/heads/<target>`; branch re-read on the server; `-u` when `@{u}` does not resolve |

   Full refnames keep a branch named like a tag or a path from being misread. `--force-with-lease` with no explicit value compares against `refs/remotes/<remote>/<target>`, so a push someone made after our last fetch is rejected as `stale info`.

   Files and diffs reuse core ops `commitDetails { hash }` and `commitDiff { hash, path }`. No new op is needed for them.

3. **Client** (`features/push-dialog/client.js`, `ui/dialog.js`):
   - `install(app)` does `app.push = () => openPushDialog(app)`. Nothing else is registered: the four entry points already call `app.push()`.
   - The dialog is a feature-owned modal (`.push-dialog`), because `app.dialog` only renders form fields. Layout: the branch row with a remote `<select>` and target `<input>`, the `New` marker, the commit list on the left, the selected commit's files on the right, the diff below via `app.renderDiff(el, diff)`. A `Push tags` checkbox with an `All` / `Current Branch` select. Buttons `Push` (primary) with a ▾ dropdown that holds `Force Push`, as in WebStorm, and `Cancel`. The dropdown opens with `app.openMenu(app.resolve([{ label: 'Force Push', run }], {}), x, y)` under the button.
   - Keys: Esc cancels and ⌘↩ pushes. The modal handles keydown on itself and stops propagation so core global bindings (Escape, F7, ⌘⇧K) do not fire beneath it. While the core confirm dialog is open, the modal ignores keys.
   - Force Push: `app.dialog({ title: 'Force Push', message: "You're going to force push to <remote>/<target>. It may overwrite commits at the remote. Are you sure you want to proceed?", ok: 'Force Push' })`.
   - Every repo string goes through `app.esc`. Push runs in `try … finally app.refresh()`; failures go to `app.showError`.

## Risks / Trade-offs

- [Commit and Push now stops at a dialog] → that is WebStorm's behaviour (`Commit and Push…`). The core button label has no `…`; changing it is a core edit outside this change.
- [The modal duplicates some of the core dialog's key handling] → small, and local to `ui/dialog.js`. A shared modal in core would be a core API change.
- [`--follow-tags` pushes annotated tags only] → lightweight tags need `All`. Same as git.

## Open Questions

- WebStorm's exact mapping of `Push tags` `Current Branch` to git args is inferred (`--follow-tags`), not verified in its source.
- The empty-list text `Nothing to push` is ours. No matching WebStorm string was found in `DvcsBundle`.
