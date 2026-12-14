## Why

WebStorm's branches popup has favorites (★), recent branches, grouping by prefix (feature/…), incoming and outgoing indicators, an Update action, and speed search over everything. Ours is a flat list.

## What Changes

- Sections in WebStorm order: actions (New Branch…, Checkout Tag or Revision…), Recent, Local, Remote, Tags. Prefix groups (`feature/`, `fix/`) are collapsible.
- Favorites: ★ toggle per branch, persisted per repo in `.git/gui-desktop.json`, shown first. `main`/`master` are favorites by default, as in WebStorm.
- Incoming (↙ n) and outgoing (↗ n) counts per local branch with an upstream, from `for-each-ref %(upstream:track)`.
- Recent branches from the reflog (last 5 checkouts).
- Speed search highlights the matched characters. ↑/↓/→ navigate, and → opens the branch submenu.
- The toolbar branch widget shows ↙↗ counts for the current branch.
- The log's branch tree gets the same grouping and favorites.

## Capabilities

### New Capabilities
- `branches-popup`: popup layout, favorites, recent, grouping, incoming/outgoing, speed search.

## Impact

Edits `public/branches.js` (and branch-tree rendering in `public/log.js` if the tree lives there), plus new ops in `features/branches-popup-parity/server.js`.
