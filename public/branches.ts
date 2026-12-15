// Branches: the toolbar branch popup and the log's branch tree.
import { $, esc, state, api, run, refresh, onRefresh, showError, app, ctx, branchNamed } from './core.ts';
import { openMenu, step } from './components.ts';
import { renderLog } from './log.ts';
import { layout } from './graph.ts';
import { resolve, MENUS } from './menu.ts';
import { popupRows, parseTrack, refName, isFavorite } from './branchmodel.ts';
import type { App } from './core.ts';
import type { Branch, Commit } from '../git.ts';
import type { ResolvedItem } from './menu.ts';
import type { PopupRow } from './branchmodel.ts';

// Favorite ref names from app.branchFavorites, loaded on each refresh. null (no provider, or it failed) shows no stars.
let favorites: string[] | null = null;

// Incoming ↙ and outgoing ↗ counts from the last fetch; zero counts are left out.
function counts(b: Branch | null | undefined) {
  const t = parseTrack(b?.track);
  return (t?.incoming ? ` <span class="bf-in">↙${t.incoming}</span>` : '') + (t?.outgoing ? ` <span class="bf-out">↗${t.outgoing}</span>` : '');
}
// The glyph comes from the feature's CSS, so row text stays the branch name.
const star = (b: Branch) => {
  if (!favorites) return '';
  const on = isFavorite(favorites, b);
  return `<button class="bf-star${on ? ' on' : ''}" aria-label="Mark/Unmark As Favorite" aria-pressed="${on}" data-ref="${esc(refName(b))}"></button>`;
};

async function toggleFavorite(ref: string) {
  favorites = await app.branchFavorites!.set(ref, !favorites!.includes(ref)); // a star shows only with a provider and its favorites
  renderBranchTree();
  if ($('branchPopup').hidden) return;
  renderBranchPopup(true);
  $('branchSearch').focus(); // the clicked star took focus, and the search box holds the popup's keys
}

const treeToggled = new Set<string>(); // the tree's group keys flipped from their default, kept for the app session

// The popup's Local and Remote rows: the same prefix groups, expand rules and favorites first.
function renderBranchTree() {
  const rows = popupRows({ actions: [], branches: state.branches, current: state.currentBranch, recent: [], tags: [] }, '', treeToggled, favorites);
  $('branchTree').innerHTML = `<div class="${state.logRef ? '' : 'selected'}" data-all>All</div>` + rows.map((r) => {
    if (r.type === 'head') return `<div class="head">${esc(r.label)}</div>`;
    if (r.type === 'group') return `<div class="branch" data-group="${esc(r.key)}">${r.open ? '▾' : '▸'} ${esc(r.label)}</div>`;
    const b = branchNamed(r.name!)!; // a branch row names a loaded branch
    return `<div class="branch${b.current ? ' current' : ''}${state.logRef === b.name ? ' selected' : ''}" data-name="${esc(b.name)}" data-remote="${b.remote}" title="${esc(b.name)}"${r.depth ? ' style="padding-left: 34px"' : ''}>${star(b)}${esc(r.label)}</div>`;
  }).join('');
}

// The casts hold: a click targets an element, and renderBranchTree() writes data-ref on every star and data-group on every group.
$('branchTree').addEventListener('click', run(async (e: MouseEvent) => {
  const fav = (e.target as Element).closest<HTMLElement>('.bf-star');
  if (fav) return toggleFavorite(fav.dataset.ref!);
  const group = (e.target as Element).closest<HTMLElement>('[data-group]');
  if (group) {
    if (!treeToggled.delete(group.dataset.group!)) treeToggled.add(group.dataset.group!);
    return renderBranchTree();
  }
  const row = (e.target as Element).closest<HTMLElement>('[data-name],[data-all]');
  if (!row) return;
  state.logRef = row.dataset.name ?? null;
  renderBranchTree();
  state.commits = await api<Commit[]>('log', { ref: state.logRef });
  state.rows = layout(state.commits);
  renderLog();
}));
// The casts hold: the event targets an element, and a data-name row names a loaded branch.
$('branchTree').addEventListener('contextmenu', (e) => {
  const row = (e.target as Element).closest<HTMLElement>('[data-name]');
  if (!row) return;
  e.preventDefault();
  openMenu(resolve(MENUS.branch, ctx({ branch: branchNamed(row.dataset.name!)! })), e.clientX, e.clientY);
});
$('branchTree').addEventListener('dblclick', run(async (e: MouseEvent) => {
  const row = !(e.target as Element).closest('.bf-star') && (e.target as Element).closest<HTMLElement>('[data-name]'); // the event targets an element
  if (row) await checkout(row.dataset.name!, row.dataset.remote === 'true');
}));

export async function checkout(name: string, remote = false, create = false) {
  $('branchPopup').hidden = true;
  await api('checkout', { name, remote, create });
  await refresh();
}

// ---------- toolbar branch popup (WebStorm Git.Branches.List) ----------

const toggled = new Set<string>(); // group keys the user flipped from their default; kept for the app session
let refs: { recent: string[]; tags: string[] } = { recent: [], tags: [] }, actions: ResolvedItem[] = [], rows: PopupRow[] = [], active = -1; // rows: popupRows plus the '＋ New branch' row; active indexes rows

const selectable = (r: PopupRow | undefined) => r && r.type !== 'head' && !r.disabled;
// The popup's actions are the Git menu's items, so each keeps one label, enabled rule and run.
const mainItem = (label: string) => resolve(MENUS.main, ctx()).find((it): it is ResolvedItem => it !== '-' && it.label === label);
const marked = (label: string, match: number[] = []) => label.split('').map((c, i) => (match.includes(i) ? `<mark class="bp-match">${esc(c)}</mark>` : esc(c))).join('');

function rowHtml(r: PopupRow, i: number) {
  if (r.type === 'head') return `<div class="head">${esc(r.label)}</div>`;
  if (r.type === 'new') return `<div class="item new" data-i="${i}">＋ New branch '${esc(r.label)}'</div>`;
  const b = r.type === 'branch' ? branchNamed(r.name!) : null; // branch rows have a name
  const cls = `item bp-${r.type}${r.depth ? ' bp-child' : ''}${r.disabled ? ' disabled' : ''}${b?.current ? ' current' : ''}`;
  return `<div class="${cls}" data-i="${i}"${r.name ? ` data-name="${esc(r.name)}"` : ''}>` +
    (r.type === 'group' ? `<span class="bp-arrow">${r.open ? '▾' : '▸'}</span> ` : '') + (b ? star(b) : '') +
    marked(r.label, r.match) + counts(b) + '</div>';
}

function paint() {
  for (const el of $('branchList').querySelectorAll<HTMLElement>('.item')) el.classList.toggle('active', Number(el.dataset.i) === active);
  $('branchList').querySelector('.item.active')?.scrollIntoView({ block: 'nearest' });
}

// keep: stay on the active row's key (a toggle, refs arriving); otherwise the first branch or action row is active.
function renderBranchPopup(keep = false) {
  const t = $<HTMLInputElement>('branchSearch').value.trim();
  const key = keep && rows[active]?.key;
  actions = ['New Branch…', 'Checkout Tag or Revision…'].map(mainItem).filter(Boolean) as ResolvedItem[]; // filter(Boolean) dropped the missing ones
  const recent = refs.recent.filter((n) => state.branches.some((b) => b.name === n && !b.remote && !b.current)).slice(0, 5);
  rows = [...(t ? [{ type: 'new' as const, key: 'new', label: t }] : []),
    ...popupRows({ actions, branches: state.branches, current: state.currentBranch, recent, tags: refs.tags }, t, toggled, favorites)];
  active = key ? rows.findIndex((r) => r.key === key) : -1;
  if (active < 0) active = rows.findIndex((r) => selectable(r) && r.type !== 'new');
  if (active < 0) active = rows.findIndex(selectable);
  $('branchList').innerHTML = rows.map(rowHtml).join('');
  paint();
}

function move(dir: number) {
  for (let k = 1; k <= rows.length; k++) {
    const i = (((active + dir * k) % rows.length) + rows.length) % rows.length;
    if (selectable(rows[i])) { active = i; paint(); return; }
  }
}

// A search shows every matching group expanded, so toggles only apply without one.
function toggle(i: number, open: boolean) {
  const r = rows[i];
  if (r?.type !== 'group' || r.open === open || $<HTMLInputElement>('branchSearch').value.trim()) return;
  if (!toggled.delete(r.key)) toggled.add(r.key);
  active = i;
  renderBranchPopup(true);
}

// A tag gets Checkout (detached, from the feature that provides checkoutRevision), Git.Branch's New Branch from '<tag>'…, then MENUS.tag.
function tagMenu(tag: string) {
  const fromTag = resolve(MENUS.branch, ctx({ branch: { name: tag, remote: false, current: false, upstream: '', track: '' } }))
    .find((it): it is ResolvedItem => it !== '-' && it.label === `New Branch from '${tag}'…`);
  // checkoutRevision was checked when the item was built; filter(Boolean) drops the missing items.
  const own = [app.checkoutRevision && { label: 'Checkout', enabled: true, run: () => app.checkoutRevision!(tag) }, fromTag].filter(Boolean) as ResolvedItem[];
  const more = resolve(MENUS.tag, ctx({ tag }));
  return more.length ? [...own, '-' as const, ...more] : own;
}

// As in WebStorm, a branch or tag row opens its actions as a submenu beside it.
async function pick(i: number, fromKeyboard?: boolean) {
  const r = rows[i];
  if (!selectable(r)) return;
  if (r.type === 'new') return checkout(r.label, false, true);
  if (r.type === 'group') return toggle(i, !r.open);
  if (r.type === 'action') {
    $('branchPopup').hidden = true;
    return actions.find((a) => a.label === r.label)!.run!(); // action rows come from actions, and the Git menu's items all run
  }
  const box = $('branchList').querySelector(`[data-i="${i}"]`)!.getBoundingClientRect();
  // Branch and tag rows have a name, and a branch row's is a loaded branch.
  openMenu(r.type === 'tag' ? tagMenu(r.name!) : resolve(MENUS.branch, ctx({ branch: branchNamed(r.name!)! })), box.right, box.top, 0, box.left);
  if (fromKeyboard) step(0, 1);
}

// ← collapses the active group, or the group holding the active row.
function collapse() {
  let i = active;
  while (rows[i].type !== 'group') i--; // a child row always follows its group
  toggle(i, false);
}

$('branchBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const p = $('branchPopup');
  p.hidden = !p.hidden;
  if (p.hidden) return;
  $<HTMLInputElement>('branchSearch').value = '';
  refs = { recent: [], tags: [] };
  renderBranchPopup();
  $('branchSearch').focus();
  run(async () => { refs = await app.branchPopupRefs(); if (!p.hidden) renderBranchPopup(true); })();
});
$('branchSearch').addEventListener('input', () => renderBranchPopup());
$('branchSearch').addEventListener('keydown', (e) => {
  const r = rows[active];
  // Any other key reads undefined.
  const nav = ({
    ArrowDown: () => move(1),
    ArrowUp: () => move(-1),
    Enter: () => run(pick)(active, true),
    ArrowRight: r !== undefined && ['branch', 'tag', 'group'].includes(r.type) && (() => (r.type === 'group' ? toggle(active, true) : run(pick)(active, true))),
    ArrowLeft: (r?.type === 'group' || r?.depth) && collapse,
  } as Record<string, (() => unknown) | false | 0 | undefined>)[e.key];
  if (!nav) return;
  e.preventDefault();
  nav();
});
// The casts hold: a click targets an element, and every star carries data-ref.
$('branchList').addEventListener('click', (e) => {
  const fav = (e.target as Element).closest<HTMLElement>('.bf-star');
  if (fav) return run(toggleFavorite)(fav.dataset.ref!);
  const el = (e.target as Element).closest<HTMLElement>('.item');
  if (!el) return;
  active = Number(el.dataset.i);
  paint();
  run(pick)(active);
});
$('branchList').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const i = Number((e.target as Element).closest<HTMLElement>('.bp-branch, .bp-tag')?.dataset.i); // the event targets an element
  if (i >= 0) run(pick)(i);
});
// composedPath, not target.closest: a click that re-renders the list detaches its target before this runs.
// The cast holds: document and window have no matches and read undefined, as before.
document.addEventListener('click', (e) => { if (!e.composedPath().some((el) => (el as Element).matches?.('#branchPopup, .ctxmenu'))) $('branchPopup').hidden = true; });

// A failed load is shown but does not fail the refresh, so an action's own error is not masked.
onRefresh(async () => {
  favorites = app.branchFavorites ? await app.branchFavorites.get().catch((e) => { showError(e); return null; }) : null;
  $('branchBtn').innerHTML = esc(state.currentBranch || 'detached HEAD') + counts(branchNamed(state.currentBranch));
  renderBranchTree();
});

// The branches-popup-layout feature replaces both: recent branches and tags for the popup, and Checkout Tag or Revision….
// checkoutRevision(ref?) null hides that action and a tag's Checkout.
// branchFavorites { get(), set(refname, on) } stores favorites; the branch-favorites-tracking feature provides it, and null shows no stars.
Object.assign(app, { checkout, branchPopupRefs: async () => ({ recent: [], tags: [] }), checkoutRevision: null, branchFavorites: null } satisfies Partial<App>);
