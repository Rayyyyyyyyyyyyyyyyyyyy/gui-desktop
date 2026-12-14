## Why

WebStorm's » arrows revert one chunk of a local change.

## What Changes

- » on each local hunk reverse-applies it to the working tree after a confirm. Undo is offered in the error bar for 10 s (re-apply the saved patch).

## Capabilities

### New Capabilities
- `diff-chunk-revert`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/diff-chunk-revert/**`, plus `public/diff.js`. Depends on: `diff-line-selection`.
