# Brief: write OpenSpec artifacts for parity changes

Goal: WebStorm Git parity for this personal Electron Git GUI. Every parity change gets complete specs, design and tasks before any code is written. The user reviews the whole set first.

## Inputs (read before writing)

- `docs/features.md` (on main since `feature-modules` merged): the authoritative extension API. It overrides `feature-modules/design.md` wherever they differ. The client object is `app`. Multi-selected commits are `ctx.selectedCommits` (`ctx.commits` is the whole log). Push is replaceable via `app.push`. Hunk checkboxes live in `public/changes.js`. Read its Limits section.

- `openspec/changes/<name>/proposal.md`: the scope. Do not widen it. If it contradicts itself or another input, tighten it, fix proposal.md, and list the fix in your report.
- `openspec/changes/feature-modules/design.md` and `specs/feature-modules/spec.md`: the extension API that features use (`install(api)`, `api.contribute`, `addTab`, `showTab`, `showChanges`, `renderDiff`, `banner`, `bindKey`, `onRefresh`, `dialog`, `menu`, server `ops` with `ctx` helpers and validators). Name these exact functions. Do not invent other core APIs. If one is missing, write it under Open Questions in design.md.
- `docs/spec.md`: the current app, its security rules (token, `ref`/`hash`/`relPath` validators, `--` before paths, `GIT_TERMINAL_PROMPT=0`), the IntelliJ checkbox commit model, and the Material Darker colours.
- `docs/parity.md`: WebStorm's exact labels. Use them verbatim, including `…`.
- `docs/parity-plan.md`: dependencies between changes.

## Artifacts per change

For each artifact, run `openspec instructions <specs|design|tasks> --change <name> --json` and follow its template.

- **specs/<name>/spec.md**: `## ADDED Requirements`. Each requirement uses SHALL and has at least one `#### Scenario:` with WHEN and THEN.
  - Scenarios must be concrete and testable: name the git state, the user action, and the observable result (UI text, `git` output, file on disk). Each one maps to an API test or an e2e step.
  - Cover the failure paths: git error shown in the error bar, conflict, empty input.
  - Destructive actions (data loss, rewriting pushed history, force push, deleting a remote ref) SHALL require a confirm dialog that names the target.
- **design.md**: short.
  - Context, Goals / Non-Goals, Decisions, Risks / Trade-offs, Open Questions.
  - Decisions start with the data shape, then the ops table (op name → exact git args), then the UI contribution points (which menu id, anchor, tab or banner).
  - Where WebStorm behaviour is uncertain, say so under Open Questions. Do not guess silently.
- **tasks.md**: numbered groups of `- [ ] X.Y` tasks, in dependency order, each verifiable. Tasks touch only `features/<name>/**` plus the core files the proposal names. The last group is always:
  - API tests for every op family (`features/<name>/test/*.test.js`)
  - one e2e scenario (`features/<name>/test/*.e2e.js`) driving the main path through the real UI, at most 2 screenshots
  - `python3 -I tools/parity.py` shows this change's ledger actions as done
  - `npm test` and `npm run e2e` pass

Then run `openspec validate <name> --type change --strict` until it passes.

## Fences

- Write only inside your assigned `openspec/changes/<name>/` folders. Do not touch code, other changes, or `feature-modules`.
- Do not commit. Do not spawn agents. Do not launch Electron or any browser.

## Report (under 30 lines)

One line per change: valid or not, requirement count, scenario count, open questions (short). Then any proposal fixes you made.
