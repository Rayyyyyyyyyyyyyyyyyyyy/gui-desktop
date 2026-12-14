## Why

WebStorm's branches popup is organised and keyboard-driven. Ours is a flat list.

## What Changes

- Sections in WebStorm order: actions (New Branch…, Checkout Tag or Revision…), Recent (reflog, last 5), Local, Remote, Tags. Prefix groups (`feature/`) are collapsible.
- Speed search highlights matched characters. ↑/↓ move and → opens the branch submenu.
- This change owns the branches-popup entry point of `Checkout Tag or Revision…` (`Git.Branches.List`). `pull-merge-rebase-dialogs` also lists that label; the two must not both define it (see design Open Questions).

## Capabilities

### New Capabilities
- `branches-popup-layout`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/branches-popup-layout/**`, plus `public/branches.js` and a new pure module `public/branchmodel.js` (no DOM, unit-testable in node like `public/graph.js`). Depends on: `feature-modules` only.
