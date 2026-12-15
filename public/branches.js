// Branches: the toolbar branch popup and the log's branch tree.
import { $, esc, state, api, run, refresh, onRefresh, showError, app, ctx, branchNamed } from './core.js';
import { openMenu, step } from './components.js';
import { renderLog } from './log.js';
import { layout } from './graph.js';
import { resolve, MENUS } from './menu.js';
import { popupRows, parseTrack, refName, isFavorite } from './branchmodel.js';

// Favorite ref names from app.branchFavorites, loaded on each refresh. null (no provider, or it failed) shows no stars.
let favorites = null;

// Incoming ↙ and outgoing ↗ counts from the last fetch; zero counts are left out.
function counts(b) {
  const t = parseTrack(b?.track);
  return (t?.incoming ? ` <span class="bf-in">↙${t.incoming}</span>` : '') + (t?.outgoing ? ` <span class="bf-out">↗${t.outgoing}</span>` : '');
}
// The glyph comes from the feature's CSS, so row text stays the branch name.
const star = (b) => {
  if (!favorites) return '';
  const on = isFavorite(favorites, b);
  return `<button class="bf-star${on ? ' on' : ''}" aria-label="Mark/Unmark As Favorite" aria-pressed="${on}" data-ref="${esc(refName(b))}"></button>`;
};

async function toggleFavorite(ref) {
  favorites = await app.branchFavorites.set(ref, !favorites.includes(ref));
  renderBranchTree();
  if ($('branchPopup').hidden) return;
  renderBranchPopup(true);
  $('branchSearch').focus(); // the clicked star took focus, and the search box holds the popup's keys
}

const treeToggled = new Set(); // the tree's group keys flipped from their default, kept for the app session

// The popup's Local and Remote rows: the same prefix groups, expand rules and favorites first.
function renderBranchTree() {
  const rows = popupRows({ actions: [], branches: state.branches, current: state.currentBranch, recent: [], tags: [] }, '', treeToggled, favorites);
  $('branchTree').innerHTML = `<div class="${state.logRef ? '' : 'selected'}" data-all>All</div>` + rows.map((r) => {
    if (r.type === 'head') return `<div class="head">${esc(r.label)}</div>`;
    if (r.type === 'group') return `<div class="branch" data-group="${esc(r.key)}">${r.open ? '▾' : '▸'} ${esc(r.label)}</div>`;
    const b = branchNamed(r.name);
    return `<div class="branch${b.current ? ' current' : ''}${state.logRef === b.name ? ' selected' : ''}" data-name="${esc(b.name)}" data-remote="${b.remote}" title="${esc(b.name)}"${r.depth ? ' style="padding-left: 34px"' : ''}>${star(b)}${esc(r.label)}</div>`;
  }).join('');
}

$('branchTree').addEventListener('click', run(async (e) => {
  const fav = e.target.closest('.bf-star');
  if (fav) return toggleFavorite(fav.dataset.ref);
  const group = e.target.closest('[data-group]');
  if (group) {
    if (!treeToggled.delete(group.dataset.group)) treeToggled.add(group.dataset.group);
    return renderBranchTree();
  }
  const row = e.target.closest('[data-name],[data-all]');
  if (!row) return;
  state.logRef = row.dataset.name ?? null;
  renderBranchTree();
  state.commits = await api('log', { ref: state.logRef });
  state.rows = layout(state.commits);
  renderLog();
}));
$('branchTree').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('[data-name]');
  if (!row) return;
  e.preventDefault();
  openMenu(resolve(MENUS.branch, ctx({ branch: branchNamed(row.dataset.name) })), e.clientX, e.clientY);
});
$('branchTree').addEventListener('dblclick', run(async (e) => {
  const row = !e.target.closest('.bf-star') && e.target.closest('[data-name]');
  if (row) await checkout(row.dataset.name, row.dataset.remote === 'true');
}));

export async function checkout(name, remote = false, create = false) {
  $('branchPopup').hidden = true;
  await api('checkout', { name, remote, create });
  await refresh();
}

// ---------- toolbar branch popup (WebStorm Git.Branches.List) ----------

const toggled = new Set(); // group keys the user flipped from their default; kept for the app session
let refs = { recent: [], tags: [] }, actions = [], rows = [], active = -1; // rows: popupRows plus the '＋ New branch' row; active indexes rows

const selectable = (r) => r && r.type !== 'head' && !r.disabled;
// The popup's actions are the Git menu's items, so each keeps one label, enabled rule and run.
const mainItem = (label) => resolve(MENUS.main, ctx()).find((it) => it !== '-' && it.label === label);
const marked = (label, match = []) => label.split('').map((c, i) => (match.includes(i) ? `<mark class="bp-match">${esc(c)}</mark>` : esc(c))).join('');

function rowHtml(r, i) {
  if (r.type === 'head') return `<div class="head">${esc(r.label)}</div>`;
  if (r.type === 'new') return `<div class="item new" data-i="${i}">＋ New branch '${esc(r.label)}'</div>`;
  const b = r.type === 'branch' ? branchNamed(r.name) : null;
  const cls = `item bp-${r.type}${r.depth ? ' bp-child' : ''}${r.disabled ? ' disabled' : ''}${b?.current ? ' current' : ''}`;
  return `<div class="${cls}" data-i="${i}"${r.name ? ` data-name="${esc(r.name)}"` : ''}>` +
    (r.type === 'group' ? `<span class="bp-arrow">${r.open ? '▾' : '▸'}</span> ` : '') + (b ? star(b) : '') +
    marked(r.label, r.match) + counts(b) + '</div>';
}

function paint() {
  for (const el of $('branchList').querySelectorAll('.item')) el.classList.toggle('active', Number(el.dataset.i) === active);
  $('branchList').querySelector('.item.active')?.scrollIntoView({ block: 'nearest' });
}

// keep: stay on the active row's key (a toggle, refs arriving); otherwise the first branch or action row is active.
function renderBranchPopup(keep = false) {
  const t = $('branchSearch').value.trim();
  const key = keep && rows[active]?.key;
  actions = ['New Branch…', 'Checkout Tag or Revision…'].map(mainItem).filter(Boolean);
  const recent = refs.recent.filter((n) => state.branches.some((b) => b.name === n && !b.remote && !b.current)).slice(0, 5);
  rows = [...(t ? [{ type: 'new', key: 'new', label: t }] : []),
    ...popupRows({ actions, branches: state.branches, current: state.currentBranch, recent, tags: refs.tags }, t, toggled, favorites)];
  active = key ? rows.findIndex((r) => r.key === key) : -1;
  if (active < 0) active = rows.findIndex((r) => selectable(r) && r.type !== 'new');
  if (active < 0) active = rows.findIndex(selectable);
  $('branchList').innerHTML = rows.map(rowHtml).join('');
  paint();
}

function move(dir) {
  for (let k = 1; k <= rows.length; k++) {
    const i = (((active + dir * k) % rows.length) + rows.length) % rows.length;
    if (selectable(rows[i])) { active = i; paint(); return; }
  }
}

// A search shows every matching group expanded, so toggles only apply without one.
function toggle(i, open) {
  const r = rows[i];
  if (r?.type !== 'group' || r.open === open || $('branchSearch').value.trim()) return;
  if (!toggled.delete(r.key)) toggled.add(r.key);
  active = i;
  renderBranchPopup(true);
}

// A tag gets Checkout (detached, from the feature that provides checkoutRevision) and Git.Branch's New Branch from '<tag>'….
function tagMenu(tag) {
  const fromTag = resolve(MENUS.branch, ctx({ branch: { name: tag, remote: false, current: false, upstream: '', track: '' } }))
    .find((it) => it !== '-' && it.label === `New Branch from '${tag}'…`);
  return [app.checkoutRevision && { label: 'Checkout', enabled: true, run: () => app.checkoutRevision(tag) }, fromTag].filter(Boolean);
}

// As in WebStorm, a branch or tag row opens its actions as a submenu beside it.
async function pick(i, fromKeyboard) {
  const r = rows[i];
  if (!selectable(r)) return;
  if (r.type === 'new') return checkout(r.label, false, true);
  if (r.type === 'group') return toggle(i, !r.open);
  if (r.type === 'action') {
    $('branchPopup').hidden = true;
    return actions.find((a) => a.label === r.label).run();
  }
  const box = $('branchList').querySelector(`[data-i="${i}"]`).getBoundingClientRect();
  openMenu(r.type === 'tag' ? tagMenu(r.name) : resolve(MENUS.branch, ctx({ branch: branchNamed(r.name) })), box.right, box.top, 0, box.left);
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
  $('branchSearch').value = '';
  refs = { recent: [], tags: [] };
  renderBranchPopup();
  $('branchSearch').focus();
  run(async () => { refs = await app.branchPopupRefs(); if (!p.hidden) renderBranchPopup(true); })();
});
$('branchSearch').addEventListener('input', () => renderBranchPopup());
$('branchSearch').addEventListener('keydown', (e) => {
  const r = rows[active];
  const nav = {
    ArrowDown: () => move(1),
    ArrowUp: () => move(-1),
    Enter: () => run(pick)(active, true),
    ArrowRight: ['branch', 'tag', 'group'].includes(r?.type) && (() => (r.type === 'group' ? toggle(active, true) : run(pick)(active, true))),
    ArrowLeft: (r?.type === 'group' || r?.depth) && collapse,
  }[e.key];
  if (!nav) return;
  e.preventDefault();
  nav();
});
$('branchList').addEventListener('click', (e) => {
  const fav = e.target.closest('.bf-star');
  if (fav) return run(toggleFavorite)(fav.dataset.ref);
  const el = e.target.closest('.item');
  if (!el) return;
  active = Number(el.dataset.i);
  paint();
  run(pick)(active);
});
$('branchList').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const i = Number(e.target.closest('.bp-branch, .bp-tag')?.dataset.i);
  if (i >= 0) run(pick)(i);
});
// composedPath, not target.closest: a click that re-renders the list detaches its target before this runs.
document.addEventListener('click', (e) => { if (!e.composedPath().some((el) => el.matches?.('#branchPopup, .ctxmenu'))) $('branchPopup').hidden = true; });

// A failed load is shown but does not fail the refresh, so an action's own error is not masked.
onRefresh(async () => {
  favorites = app.branchFavorites ? await app.branchFavorites.get().catch((e) => { showError(e); return null; }) : null;
  $('branchBtn').innerHTML = esc(state.currentBranch || 'detached HEAD') + counts(branchNamed(state.currentBranch));
  renderBranchTree();
});

// The branches-popup-layout feature replaces both: recent branches and tags for the popup, and Checkout Tag or Revision….
// checkoutRevision(ref?) null hides that action and a tag's Checkout.
// branchFavorites { get(), set(refname, on) } stores favorites; the branch-favorites-tracking feature provides it, and null shows no stars.
Object.assign(app, { checkout, branchPopupRefs: async () => ({ recent: [], tags: [] }), checkoutRevision: null, branchFavorites: null });
