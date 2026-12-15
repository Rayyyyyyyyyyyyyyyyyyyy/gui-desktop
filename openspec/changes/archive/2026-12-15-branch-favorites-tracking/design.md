## Context

`public/branches.js` holds the toolbar branch button (its label is set in an `onRefresh` hook), the popup (after `branches-popup-layout`: rows from `popupRows` in `public/branchmodel.js`) and the log branch tree (`#branchTree`, flat Local/Remote). The core `branches` op already returns `track` from `%(upstream:track)` (for example `[ahead 1, behind 2]` or `[gone]`), so no new git call is needed for the counts. This feature creates `<git common dir>/gui-desktop.json` (per-repo state; global UI settings use `app.settings`). The core e2e runs without features.

## Goals / Non-Goals

**Goals:**
- Stars that persist per repo, with `main`/`master` default favorites shown first.
- ↙/↗ counts on local branches and on the toolbar widget.
- The same prefix grouping and stars in the log branch tree.

**Non-Goals:**
- Fetching in the background to refresh counts (WebStorm's "Check for incoming and outgoing commits"). Counts reflect the last Fetch.
- Counts on remote branches and in the log branch tree.
- Starring tags.

## Decisions

1. **Data shape.** A favorite is a full ref name (`refs/heads/x`, `refs/remotes/origin/x`), so a local and a remote branch with the same short name stay distinct. Saved favorites are `string[]` under the `favorites` key. A missing key means the defaults `['refs/heads/main', 'refs/heads/master']`. The first save writes the full list, so unstarring a default persists. Tracking is `parseTrack(track) → { incoming, outgoing } | null`.
2. **Pure logic added to `public/branchmodel.js`**: `parseTrack`, `refName(branch)`, `isFavorite(favs, branch)`, and an `favorites` argument to `popupRows` (and the tree's row builder, which reuses `groupByPrefix`), which pulls favorites out of their groups to the top of the section in the order of the spec.
3. **Core default, feature replaces.** `branches.js` adds `app.branchFavorites = null`. When null, no star is shown and the order is unchanged. The feature's `install` assigns `{ get: () => app.api('branchFavoritesGet'), set: (refname, on) => app.api('branchFavoritesSet', { refname, on }) }`. `branches.js` loads the list in its refresh hook (one op call per refresh), keeps it in a module variable, and after a star click re-renders from the list returned by `set`.
4. **Ops** (`features/branch-favorites-tracking/server.js`; same file, one top-level key per feature so other per-repo features can share the file, synchronous read-modify-write, write to `.tmp` and rename, bad JSON fails without writing):

   | Op | Body | Does |
   |---|---|---|
   | `branchFavoritesGet` | — | `git rev-parse --git-common-dir`; read `gui-desktop.json`; return `favorites` or the defaults |
   | `branchFavoritesSet` | `{ refname, on }` | `refname` must be a string starting with `refs/heads/` or `refs/remotes/` that passes `ctx.ref`, and `on` a boolean, else fail `invalid favorite`. Add or remove it, write, return the new list |

   No git call reads or writes a ref, so the ref name never reaches git arguments.
5. **UI contribution points.** A `<button class="bf-star" aria-label="Mark/Unmark As Favorite">` at the start of each branch row in the popup and the tree. Its click handler stops propagation, so the row's click (submenu, log filter) and double-click (checkout) do not fire. Counts are `<span class="bf-in">↙n</span><span class="bf-out">↗n</span>` at the row's end, replacing today's raw `track` text in the popup. The toolbar button label becomes the name plus the same spans, built with `esc`. Tree group rows reuse the popup's expand rules, with their own session `Set`. CSS lives in `features/branch-favorites-tracking/style.css` (★ in `--accent`, ↙ in `--modified`, ↗ in `--added`).

## Risks / Trade-offs

- [Two features write `gui-desktop.json`] → each owns one key, and writes are synchronous within the one server process. A bad file stops both instead of being overwritten.
- [Counts are stale until the next Fetch] → as in WebStorm with background checking off. Update Project and Fetch refresh them.
- [Without the feature, the widget shows counts but no stars] → counts are core data (`track`), so core shows them; stars need storage, so they need the feature.

## Open Questions

- Does WebStorm also mark `origin/main`/`origin/master` as default favorites? This design marks only local `main` and `master`.
- Does WebStorm list favorites at the top of the section, or keep them inside their prefix group? This design lifts them to the top.
- `app.branchFavorites` is a new `app` member owned by `branches.js`. Should it be documented in `docs/features.md`? The proposal does not list that file.
