## Why

The panes have fixed sizes: the Commit pane is 320px wide, the Git pane is 38% of the height, the branch tree is 200px, and the commit details are 300px. In WebStorm you drag the border between two panes to resize them, and the sizes stay after a restart. This change adds the same thing.

## What Changes

- A splitter sits on each of the four borders. Dragging it resizes the pane, and the flexible neighbor gets or gives the room.
- The sizes are global settings, so they are shared by every repo and kept after a restart.
- A hidden pane (⌘0, ⌘9) hides its splitter too.

## Design

One feature folder, `features/pane-resize/`: `client.ts`, `style.css`, `ui/` for pure helpers, and `test/`. No core edits (`docs/features.md`, "Any other core edit needs the user's approval").

Data shape: one table, one row per splitter. Behavior comes from the table, not from per-pane branches.

| key | pane | neighbor (flex: 1) | axis | sign | splitter goes |
|---|---|---|---|---|---|
| `commit` | `#commitPane` | `#diffPane` | x | +1 | after pane |
| `git` | `#gitPane` | `#top` | y | -1 | before pane |
| `branchTree` | `#branchTree` | `#logPane` | x | +1 | after pane |
| `details` | `#details` | `#logPane` | x | -1 | before pane |

`sign` is the size change for a +1px pointer move along the axis.

- A drag computes `size = clamp(start + sign * delta, MIN, start + neighborStart - MIN)` from the sizes at pointerdown. MIN is 80px. Put `clamp` in `ui/` as a pure function and unit-test it.
- On pointerup, save every key in one setting: `app.settings.set('paneResize.sizes', { commit: 412, ... })`, in px. Restore the saved sizes on startup.
- Apply a size with `style.width` or `style.height`.
- `install` must not touch the DOM (`test/menu.test.ts` runs it in node). Insert the splitters and restore the sizes in the first `onRefresh` hook, once. That hook runs right after install.
- Each splitter is a `div.pane-splitter` with `role="separator"`, `aria-orientation`, an `aria-label` (for example "Resize Commit pane") and `tabindex="0"`. Arrow keys along the axis move it 10px, run through the same clamp, and save.
- CSS: a 4px hit area with no visible width of its own, so the existing 1px pane borders stay the visible line. The cursor is `col-resize` or `row-resize`, and the hover or drag state shows `var(--accent)`. While dragging, `user-select: none` on the body. Hide a splitter next to a hidden pane with CSS (`[hidden] + .pane-splitter`, `.pane-splitter:has(+ [hidden])`).

## Tests

- Unit: `clamp`.
- e2e (`test/*.e2e.ts`, copy the setup from `features/diff-display-modes/test/display.e2e.ts`, which uses `stateDir` to restart):
  1. Dragging the commit splitter 100px right makes `#commitPane` 100px wider. Dragging the git splitter 50px up makes `#gitPane` 50px taller.
  2. Dragging far past the limit stops at the MIN rule: the neighbor keeps 80px.
  3. After restarting the server with the same `stateDir`, the sizes are restored.
  4. ⌘0 hides the commit splitter.
  5. With the commit splitter focused, ArrowRight makes the pane 10px wider.
  6. No page errors.

## Done when

`npm test` and `npm run e2e` pass, `tsc` reports 0 errors, and the only changed paths are `features/pane-resize/**`, this folder, and one line in `docs/spec.md` (remove "resizable panes" from the out-of-scope list).
