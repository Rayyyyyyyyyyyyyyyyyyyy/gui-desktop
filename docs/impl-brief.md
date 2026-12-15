# Brief: implement one parity change

Goal: WebStorm Git parity for this personal Electron Git GUI. 24 OpenSpec changes land one at a time in parallel worktrees. You implement exactly one.

## Where

- Your worktree is `/Users/ray.shao/gui-desktop-ft-<name>` on branch `ft/<name>`, already created from main, with `node_modules` symlinked. Work only there.
- Your change is `openspec/changes/<name>/`: proposal, design, specs and tasks. It is the contract. Read `docs/features.md` (the extension API) and `docs/spec.md` (app rules, security) first.

## Scope (checked mechanically at landing)

- Edit only `features/<name>/**`, `openspec/changes/<name>/**`, and the core files listed by `python3 -I tools/gen_changes.py --files <name>`. Any other path is rejected and your branch will not land.
- Do not edit `docs/parity.md`. The landing script regenerates it.
- If the spec needs something core does not offer, do not edit core. Implement the closest spec-compliant option, and report the gap.
- One exception: when your spec changes behaviour that another feature's test asserts, edit that test (the smallest change, a comment naming your change), commit it, and list the path under "Out-of-scope edits" in your report. Landing then names it with `EXTRA_SCOPE`. Do not edit that feature's code.

## How

1. Work through `tasks.md` in order. Tick each box (`- [x]`) when its check passes.
2. Every op validates its input with the `ctx` validators at the boundary. Paths go after `--`. Destructive actions confirm through `app.dialog`, naming the target.
3. Commit locally after each task group, with both `npm test` and `npm run e2e` green. End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
4. Finish with: `openspec validate <name> --type change --strict` passes; all tasks ticked; `python3 -I tools/parity.py` shows this change's ledger actions done, run and then discard the parity.md change with `git checkout docs/parity.md`; `git status` clean.

## Never

Push, merge into main, edit another change, launch Electron or a non-headless browser, use Claude in Chrome or computer-use, or spawn agents. Screenshots: at most 2, headless, width ≤ 1280, under `test-results/`.

## Report (under 20 lines)

Open with the goal. Then: commits, `npm test` and `npm run e2e` counts, ledger actions now done, deviations from the spec with the reason, core gaps found, and what you did not verify.
