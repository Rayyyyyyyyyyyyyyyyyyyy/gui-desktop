// Branches: the toolbar branch popup and the log's branch tree.
import { $, esc, state, api, run, refresh, onRefresh, app, ctx, branchNamed } from './core.js';
import { openMenu, step } from './components.js';
import { renderLog } from './log.js';
import { layout } from './graph.js';
import { resolve, MENUS } from './menu.js';

function renderBranchTree() {
  const item = (b) => `<div class="branch${b.current ? ' current' : ''}${state.logRef === b.name ? ' selected' : ''}" data-name="${esc(b.name)}" data-remote="${b.remote}" title="${esc(b.name)}">${esc(b.name)}</div>`;
  const local = state.branches.filter((b) => !b.remote), remote = state.branches.filter((b) => b.remote);
  $('branchTree').innerHTML = `<div class="${state.logRef ? '' : 'selected'}" data-all>All</div>` +
    (local.length ? `<div class="head">Local</div>${local.map(item).join('')}` : '') +
    (remote.length ? `<div class="head">Remote</div>${remote.map(item).join('')}` : '');
}

$('branchTree').addEventListener('click', run(async (e) => {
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
  const row = e.target.closest('[data-name]');
  if (row) await checkout(row.dataset.name, row.dataset.remote === 'true');
}));

export async function checkout(name, remote = false, create = false) {
  $('branchPopup').hidden = true;
  await api('checkout', { name, remote, create });
  await refresh();
}

function renderBranchPopup() {
  const t = $('branchSearch').value.trim();
  const match = state.branches.filter((b) => b.name.toLowerCase().includes(t.toLowerCase()));
  const item = (b) => `<div class="item${b.current ? ' current' : ''}" data-name="${esc(b.name)}" data-remote="${b.remote}">${esc(b.name)} <span class="dim">${esc(b.track)}</span></div>`;
  const section = (title, list) => (list.length ? `<div class="head">${title}</div>${list.map(item).join('')}` : '');
  $('branchList').innerHTML = (t ? `<div class="item new" data-new="${esc(t)}">＋ New branch '${esc(t)}'</div>` : '') +
    section('Local', match.filter((b) => !b.remote)) + section('Remote', match.filter((b) => b.remote));
}

// As in WebStorm, a branch row opens that branch's actions as a submenu beside it.
function pickBranch(item, fromKeyboard) {
  if (!item) return;
  if (item.dataset.new) return run(checkout)(item.dataset.new, false, true);
  const r = item.getBoundingClientRect();
  openMenu(resolve(MENUS.branch, ctx({ branch: branchNamed(item.dataset.name) })), r.right, r.top, 0, r.left);
  if (fromKeyboard) step(0, 1);
}

$('branchBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const p = $('branchPopup');
  p.hidden = !p.hidden;
  if (!p.hidden) { $('branchSearch').value = ''; renderBranchPopup(); $('branchSearch').focus(); }
});
$('branchSearch').addEventListener('input', renderBranchPopup);
$('branchSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') pickBranch($('branchList').querySelector('.item'), true); });
$('branchList').addEventListener('click', (e) => pickBranch(e.target.closest('.item')));
$('branchList').addEventListener('contextmenu', (e) => { e.preventDefault(); pickBranch(e.target.closest('.item[data-name]')); });
document.addEventListener('click', (e) => { if (!e.target.closest('#branchPopup, .ctxmenu')) $('branchPopup').hidden = true; });

onRefresh(() => {
  $('branchBtn').textContent = state.currentBranch || 'detached HEAD';
  renderBranchTree();
});

Object.assign(app, { checkout });
