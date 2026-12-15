## Why

WebStorm's » arrows revert one chunk of a local change.

## What Changes

- » (`Revert`) on each hunk of a modified file's local diff reverse-applies that hunk to the working tree at once, with no confirm, as in WebStorm. Undo is offered for 10 s in a banner (`app.banner`), because the error bar shows one plain message and has no buttons. Undo re-applies the saved patch.

## Capabilities

### New Capabilities
- `diff-chunk-revert`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/diff-chunk-revert/**`, plus `public/diff.js`. Depends on: `diff-line-selection`, `core-hooks`.
