## Why

WebStorm's Annotate (blame) shows who last changed each line.

## What Changes

- **Annotate**: closable `Annotate: <file>` tab with a gutter of short hash, author and date per line, coloured by age (`git blame --porcelain`), next to the file text.
- Clicking a hash selects that commit in the log. Hovering shows the full message.
- Reached from the Changes menu, the changes-browser menu and the file-history tab.

## Capabilities

### New Capabilities
- `annotate`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/annotate/**` only. Depends on: `feature-modules` only.
