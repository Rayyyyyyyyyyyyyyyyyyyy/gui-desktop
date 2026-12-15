# TypeScript migration

Goal: every `.ts` file passes `npx tsc -p .` (strict, see `tsconfig.json`) with no behavior change. The files are already renamed and run as TypeScript: Node strips types on import, and `server.ts` strips them before serving a module to the page (`stripTypeScriptTypes`). There is no build step and there must not be one.

## Rules

- No behavior change. `npm test` (223 tests) and `npm run e2e` (43 tests) pass before and after. Do not edit, skip or delete a test to make it pass.
- Erasable syntax only (`erasableSyntaxOnly`): no `enum`, `namespace`, parameter properties, or `import x = require()`. Use `as const` objects and union types.
- Type-only imports use `import type`. They are erased, so a feature may `import type` from core (`../../server.ts`, `../../public/*.ts`, `../../git.ts`) even though it must never import core at runtime (see `docs/features.md`).
- No `any`, `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`. Where data is untyped, use `unknown` and narrow it.
- External data is `unknown` until a validator narrows it: an op's `body` is `Record<string, unknown>`, and the `ctx` validators (`ref`, `hash`, `relPath`, `paths`, `message`, `remote`) take `unknown` and return the narrowed value. `JSON.parse` results and `app.api(...)` results are typed by the caller's annotation (`api<T>`) because the server is ours.
- An `as` cast needs a one-line comment saying why it is true. DOM event and element casts (`e.target as Element`, `namedItem(n) as HTMLInputElement`) need none. A `!` non-null assertion is fine for a DOM element the page's own HTML or the same function creates.
- Name the data shapes once and import them: do not redeclare a core type inside a feature.
- Keep diffs to annotations and the narrowing the checker asks for. Do not refactor, rename, reformat or reorder code.

## Shared types (phase A defines them, phase B imports them)

| Where | Types |
|---|---|
| `git.ts` | records the parsers return (status entry, commit, branch, name-status entry, file diff `{ header, hunks, binary }`) |
| `server.ts` | `FeatureCtx` (the `ctx` table in `docs/features.md`), `GitOpts`, `Op`, `Ops` (`export const ops: Ops = {...}` in each feature `server.ts`) |
| `public/` | `App` (everything features reach through `app`, including the slots other features fill, such as `checkoutRevision`), `MenuItem`, menu `ctx`, dialog fields, tab options |

`App` is one exported interface. Core assembles `app` over several modules with `Object.assign`, so `app` may be declared once with a cast to `App`, commented.

## Phases

- **A, core:** `git.ts`, `server.ts`, `main.ts`, `public/*.ts`, `test/*.ts` (including `test/fixtures/**`). Export the shared types above. Add a "Types" section to `docs/features.md` naming them and where they live.
- **B, features:** four disjoint groups of `features/<name>/**` (each feature's own `test/` included). Edit only your features. If a core type is missing or wrong, do not edit core: report it, and use the closest correct local narrowing meanwhile.

Phase B groups (strict error counts before phase A in brackets):

| Group | Features |
|---|---|
| B1 | rebase-engine (176), rebase-log-actions (101), repo-state-banner (74), pull-merge-rebase-dialogs (69) |
| B2 | merge-viewer (142), conflict-list (80), diff-syntax (50), selected-changes (49), diff-line-selection (35), diff-chunk-revert (31), diff-display-modes (25) |
| B3 | remotes-clone (104), stash (88), patches (69), push-dialog (63), core-hooks (33), commit-message-history (27) |
| B4 | compare-commits (104), annotate (77), compare-branches (68), file-history (66), repo-at-revision (65), branch-favorites-tracking (47), branches-popup-layout (27) |

Each phase B agent works in its own git worktree. Link the dependencies first with `ln -s /Users/ray.shao/gui-desktop/node_modules node_modules`. Commit your group on the worktree's branch as one commit (`Type <group>: <features>`); the lead merges the four branches.

## Check

```sh
npx tsc -p . 2>&1 | grep -E '^(<your paths>)' | wc -l   # 0 for your files
npm test                                                 # all pass
npm run e2e                                              # all pass (phase A, and any feature whose client.ts changed)
```

Phase A does not commit; the lead commits. Report: files changed, error count for your paths before and after, test results, and any core type you needed but could not change.
