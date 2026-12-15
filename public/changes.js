// Commit tool window: the Changes tree, hunk selection, commit and rollback.
import { $, esc, kindClass, state, api, run, refresh, onRefresh, app, pick, plainClick, bindKey, menuKey } from './core.js';
import { openMenuById, dialog, showTab } from './components.js';
import { renderDiffPane } from './diff.js';
import { resetFile, setHunk, setLine, prune, hunkState, commitHunks } from './diffmodel.js';

function fileState(path) {
  const s = state.sel.get(path);
  if (!s?.on) return 'off';
  const d = state.diffs.get(path);
  return (s.excluded.size || s.lines.size) && (!d || d.hunks.some((h) => hunkState(s, h) !== 'on')) ? 'partial' : 'on';
}

const box = (st, label) => `<input type="checkbox" data-state="${st}" ${st === 'on' ? 'checked' : ''} aria-label="${esc(label)}">`;
// Tree groups in display order. A feature group (addChangesGroup) claims its files first; core groups take the rest.
const groups = [
  { id: 'changes', title: 'Changes', match: (c) => c.kind !== '?', core: true },
  { id: 'unversioned', title: 'Unversioned Files', match: (c) => c.kind === '?', core: true },
];
const groupOf = (c) => groups.find((g) => !g.core && g.match(c)) ?? groups.find((g) => g.match(c));
const members = (g) => state.changes.filter((c) => groupOf(c) === g);
const groupFiles = (id) => members(groups.find((g) => g.id === id));
// Files in a checkable: false group keep an off state.sel entry (the diff pane reads it) but are never committed.
const checkable = (c) => groupOf(c).checkable !== false;
const shown = () => groups.flatMap(members); // display order
export const selectedFiles = () => shown().filter((c) => state.selectedFiles.has(c.path));

export function renderChanges() {
  const html = groups.map((group) => {
    const list = members(group), cb = group.checkable !== false;
    if (!list.length) return '';
    const states = list.map((c) => fileState(c.path));
    const g = states.every((s) => s === 'on') ? 'on' : states.every((s) => s === 'off') ? 'off' : 'partial';
    return `<div class="group" data-group="${esc(group.id)}">${cb ? box(g, group.title) : ''}${esc(group.title)} <span class="dim">${list.length} file${list.length > 1 ? 's' : ''}</span></div>` +
      list.map((c, i) => {
        const slash = c.path.lastIndexOf('/');
        const selected = state.selectedFiles.has(c.path) ? ' selected' : '';
        return `<div class="file${selected}" data-path="${esc(c.path)}">${cb ? box(states[i], c.path) : ''}<span class="${kindClass(c.kind)}">${esc(c.path.slice(slash + 1))}</span> <span class="dim">${esc(c.path.slice(0, Math.max(slash, 0)))}</span></div>`;
      }).join('');
  }).join('');
  $('changeTree').innerHTML = html || '<div class="dim pad">No local changes</div>';
  for (const cb of $('changeTree').querySelectorAll('input[data-state=partial]')) cb.indeterminate = true;
}

$('changeTree').addEventListener('click', run(async (e) => {
  const row = e.target.closest('[data-path],[data-group]');
  if (!row) return;
  if (e.target.matches('input')) {
    const on = e.target.dataset.state !== 'on'; // indeterminate -> checked, like IntelliJ
    for (const p of row.dataset.group ? groupFiles(row.dataset.group).map((c) => c.path) : [row.dataset.path]) resetFile(state.sel.get(p), on);
    renderChanges();
    if (state.current?.source === 'local') renderDiffPane();
  } else if (row.dataset.path) {
    state.fileAnchor = pick(state.selectedFiles, row.dataset.path, e, shown().map((c) => c.path), state.fileAnchor);
    if (plainClick(e)) await showLocalDiff(row.dataset.path);
    else renderChanges();
  }
}));
// A file row acts on the whole selection when it is part of it; otherwise it becomes the selection.
$('changeTree').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('[data-path],[data-group]');
  if (!row) return;
  e.preventDefault();
  if (row.dataset.path && !state.selectedFiles.has(row.dataset.path)) {
    state.selectedFiles = new Set([row.dataset.path]);
    state.fileAnchor = row.dataset.path;
    renderChanges();
  }
  const files = row.dataset.group ? groupFiles(row.dataset.group) : selectedFiles();
  const group = row.dataset.group ?? groupOf(state.changes.find((c) => c.path === row.dataset.path)).id;
  openMenuById('change', { files, group }, e.clientX, e.clientY);
});
// The Changes menu shortcuts, on the selected files while the tree has focus.
for (const [combo, keys] of [['Meta+KeyD', '⌘D'], ['Meta+ArrowDown', '⌘↓'], ['Backspace', '⌫'], ['Alt+Meta+KeyA', '⌥⌘A']]) {
  bindKey('changes', combo, () => { const files = selectedFiles(); if (files.length) return menuKey('change', keys, { files }); });
}

// The newest request wins: a refresh started before a click must not repaint the older file over it.
let latest = 0, wanted = null;
export async function showLocalDiff(path) {
  const mine = ++latest;
  wanted = path;
  const diff = await api('diff', { path }).finally(() => { if (mine === latest) wanted = null; });
  if (mine !== latest) return;
  state.diffs.set(path, diff);
  const s = state.sel.get(path);
  if (s) prune(s, diff.hunks);
  state.current = { source: 'local', path, diff };
  renderChanges();
  renderDiffPane();
}

// The hunk and line checkboxes in the diff pane edit the commit selection.
$('diffBody').addEventListener('change', (e) => {
  const i = e.target.closest('tr.hunk')?.dataset.hunk ?? e.target.dataset.hunk;
  if (i === undefined || state.current?.source !== 'local') return;
  const { path, diff } = state.current, s = state.sel.get(path), h = diff.hunks[i];
  if (checkable(state.changes.find((c) => c.path === path))) {
    // Checking a box of an unchecked file includes just that hunk or line.
    if (e.target.checked && !s.on) { resetFile(s, true); for (const x of diff.hunks) setHunk(s, x, false); }
    if (e.target.dataset.line) setLine(s, h, Number(e.target.dataset.line), e.target.checked);
    else setHunk(s, h, e.target.checked);
    prune(s, diff.hunks);
    renderChanges();
  }
  renderDiffPane();
});

async function push() {
  await api('push');
  await refresh();
}

export async function commit(andPush) {
  const message = $('message').value, amend = $('amend').checked;
  if (!message.trim()) throw new Error('Commit message is empty');
  const files = [];
  for (const c of state.changes.filter(checkable)) {
    const s = state.sel.get(c.path);
    if (!s.on) continue;
    // The diff the choices were made on, so the server's stale check sees an edit made since.
    const hunks = s.excluded.size || s.lines.size ? commitHunks(s, (state.diffs.get(c.path) ?? await api('diff', { path: c.path })).hunks) : null;
    if (!hunks) files.push({ path: c.path });
    else if (hunks.length) files.push({ path: c.path, hunks });
  }
  await api('commit', { message, amend, files });
  $('message').value = '';
  $('amend').checked = false;
  await refresh();
  if (andPush) await app.push(); // app.push, not push: a feature may replace it with a Push dialog
}

export async function rollback(paths = state.changes.filter((c) => c.kind !== '?' && checkable(c) && state.sel.get(c.path).on).map((c) => c.path)) {
  if (!paths.length) throw new Error('No tracked files selected to roll back');
  if (!await dialog({ title: `Roll back ${paths.length} file(s)?`, message: `Local changes in them will be lost.\n\n${paths.join('\n')}`, ok: 'Rollback' })) return;
  await api('rollback', { paths });
  await refresh();
}

export const focusMessage = () => { showTab('commit', 'commit'); $('message').focus(); };

$('commitBtn').addEventListener('click', run(() => commit(false)));
$('commitPushBtn').addEventListener('click', run(() => commit(true)));
$('message').addEventListener('keydown', (e) => {
  if (e.metaKey && e.code === 'Enter') { e.preventDefault(); run(commit)(false); }
});
$('amend').addEventListener('change', run(async () => {
  if ($('amend').checked && !$('message').value.trim()) $('message').value = await api('headMessage');
}));

onRefresh(async () => {
  const present = new Set(state.changes.map((c) => c.path));
  for (const p of state.sel.keys()) if (!present.has(p)) state.sel.delete(p);
  for (const p of state.selectedFiles) if (!present.has(p)) state.selectedFiles.delete(p);
  for (const c of state.changes) if (!state.sel.has(c.path)) state.sel.set(c.path, resetFile({}, c.kind !== '?' && checkable(c)));
  state.diffs.clear();
  renderChanges();
  if (wanted || state.current?.source === 'local') {
    const path = wanted ?? state.current.path;
    if (present.has(path)) await showLocalDiff(path);
    else { state.current = null; renderDiffPane(); }
  }
});

// The message box toolbar (WebStorm Vcs.MessageActionGroup): icon buttons above the message, hidden while empty.
const messageBar = Object.assign(document.createElement('div'), { hidden: true, className: 'message-actions' });
messageBar.style.cssText = 'display:flex;justify-content:flex-end;gap:2px;margin:6px 8px 0';
$('message').before(messageBar);

function addMessageAction({ id, title, icon, run: fn }) {
  const btn = Object.assign(document.createElement('button'), { title, textContent: icon, onclick: run(fn) });
  btn.dataset.action = id;
  btn.setAttribute('aria-label', title);
  const old = [...messageBar.children].find((b) => b.dataset.action === id);
  if (old) old.replaceWith(btn); else messageBar.append(btn);
  messageBar.hidden = false;
}

// A group added after a refresh shows from the next one, so add groups in install.
function addChangesGroup({ id, title, order = 'last', match, checkable: cb = true }) {
  if (groups.some((g) => g.id === id)) throw new Error(`duplicate Changes group: ${id}`);
  const g = { id, title, match, checkable: cb };
  if (order === 'first') groups.unshift(g); else groups.push(g);
}

Object.assign(app, {
  rollback, push, focusMessage, selectedFiles, addMessageAction, addChangesGroup,
  getMessage: () => $('message').value,
  setMessage(text) {
    const m = $('message');
    m.value = text;
    m.setSelectionRange(text.length, text.length);
  },
  showDiff: showLocalDiff,
  include: (paths) => { for (const p of paths) state.sel.get(p).on = true; },
  commitOnly(paths) {
    for (const [p, s] of state.sel) resetFile(s, paths.includes(p));
    renderChanges();
    if (state.current?.source === 'local') renderDiffPane();
    focusMessage();
  },
});
