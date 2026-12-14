import { layout } from './graph.js';
import { resolve, MENUS } from './menu.js';

const params = new URLSearchParams(location.search);
const repo = params.get('repo'), token = params.get('token');
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const kindClass = (k) => `k-${k === '?' ? 'U' : k}`;

const state = {
  changes: [],          // [{ path, kind }]
  sel: new Map(),       // path -> { on, excluded: Set<hunkText> }
  diffs: new Map(),     // path -> last fetched worktree diff, cleared on refresh
  current: null,        // { source: 'local' | 'commit', path, hash?, diff }
  logRef: null,         // null = all refs
  commits: [], rows: [], branches: [], currentBranch: '', head: '', remotes: [],
  selectedHash: null,
};

async function api(op, body = {}) {
  const res = await fetch(`/api/${op}`, { method: 'POST', headers: { 'x-token': token, 'content-type': 'application/json' }, body: JSON.stringify({ repo, ...body }) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || res.statusText);
  return json;
}

function showError(e) {
  $('errorText').textContent = e?.message ?? String(e);
  $('errorBar').hidden = false;
}
// Every user action goes through run() so a failure always reaches the error bar.
const run = (fn) => (...args) => { Promise.resolve().then(() => fn(...args)).catch(showError); };

// ---------- popup menu (WebStorm dark popup) ----------

const menus = []; // open levels, root first: { el, items, active }

function closeMenus(depth = 0) {
  for (const m of menus.splice(depth)) m.el.remove();
}

// items come from resolve(). altX is where the menu's right edge goes when it would overflow the right side.
function openMenu(items, x, y, depth = 0, altX = x) {
  closeMenus(depth);
  const el = document.createElement('div');
  el.className = 'ctxmenu';
  el.setAttribute('role', 'menu');
  el.innerHTML = items.map((it, i) => (it === '-' ? '<div class="sep" role="separator"></div>'
    : `<div class="mi${it.enabled ? '' : ' disabled'}" role="menuitem" aria-disabled="${!it.enabled}" data-i="${i}"><span>${esc(it.label)}</span><span class="keys">${esc(it.keys ?? '')}${it.items ? '<span class="arrow">▸</span>' : ''}</span></div>`)).join('');
  document.body.append(el);
  const { width, height } = el.getBoundingClientRect();
  el.style.left = `${Math.max(0, x + width > innerWidth ? altX - width : x)}px`;
  el.style.top = `${Math.max(0, Math.min(y, innerHeight - height))}px`;
  menus.push({ el, items, active: -1 });
  el.addEventListener('mousemove', (e) => {
    const row = e.target.closest('.mi:not(.disabled)');
    if (row && Number(row.dataset.i) !== menus[depth]?.active) highlight(depth, Number(row.dataset.i), true);
  });
  el.addEventListener('click', (e) => { const row = e.target.closest('.mi'); if (row) choose(depth, Number(row.dataset.i)); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

function highlight(depth, i, openSub) {
  const m = menus[depth];
  closeMenus(depth + 1);
  m.active = i;
  for (const r of m.el.querySelectorAll('.mi')) r.classList.toggle('active', Number(r.dataset.i) === i);
  const it = m.items[i];
  if (openSub && it.items) {
    const r = m.el.querySelector(`[data-i="${i}"]`).getBoundingClientRect();
    openMenu(it.items, r.right, r.top - 4, depth + 1, r.left);
  }
}

// Move the highlight to the next enabled item in direction dir.
function step(depth, dir) {
  const m = menus[depth], n = m.items.length;
  let i = m.active < 0 ? (dir > 0 ? -1 : 0) : m.active;
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    if (m.items[i] !== '-' && m.items[i].enabled) return highlight(depth, i, false);
  }
}

function choose(depth, i) {
  const it = menus[depth].items[i];
  if (!it?.enabled) return;
  if (it.items) { highlight(depth, i, true); step(depth + 1, 1); return; }
  closeMenus();
  $('branchPopup').hidden = true;
  run(it.run)();
}

// Capture phase: while a menu is open it owns the keyboard.
window.addEventListener('keydown', (e) => {
  if (!menus.length) return;
  e.preventDefault();
  e.stopPropagation();
  const d = menus.length - 1, m = menus[d];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') step(d, e.key === 'ArrowDown' ? 1 : -1);
  else if (e.key === 'Enter' || (e.key === 'ArrowRight' && m.items[m.active]?.items)) choose(d, m.active);
  else if (e.key === 'ArrowLeft' && d) closeMenus(d);
  else if (e.key === 'Escape') closeMenus(d);
}, true);
document.addEventListener('mousedown', (e) => { if (!e.target.closest('.ctxmenu')) closeMenus(); }, true);
window.addEventListener('blur', () => closeMenus());

// ---------- dialog (Electron has no prompt()) ----------

// fields: [{ name, type: 'text'|'textarea'|'checkbox'|'radio', label?, options?: [{ value, label, hint }], value }]. Resolves to values or null.
function dialog({ title, message = '', fields = [], ok = 'OK' }) {
  const field = (f) => {
    const name = `name="${esc(f.name)}"`;
    if (f.type === 'checkbox') return `<label class="check"><input type="checkbox" ${name} ${f.value ? 'checked' : ''}>${esc(f.label)}</label>`;
    if (f.type === 'textarea') return `<textarea ${name} rows="6" spellcheck="false" aria-label="${esc(f.label ?? f.name)}">${esc(f.value)}</textarea>`;
    if (f.type === 'radio') {
      return `<fieldset>${f.options.map((o) => `<label class="check"><input type="radio" ${name} value="${esc(o.value)}" ${o.value === f.value ? 'checked' : ''}><span><b>${esc(o.label)}</b><br><span class="dim">${esc(o.hint)}</span></span></label>`).join('')}</fieldset>`;
    }
    return `<label>${esc(f.label)}<input ${name} value="${esc(f.value)}" autocomplete="off" spellcheck="false"></label>`;
  };
  const overlay = document.createElement('div');
  overlay.className = 'modal';
  overlay.innerHTML = `<form class="dialog" role="dialog" aria-label="${esc(title)}"><div class="title">${esc(title)}</div>` +
    (message ? `<pre class="msg">${esc(message)}</pre>` : '') + fields.map(field).join('') +
    `<div class="buttons"><button type="button" data-cancel>Cancel</button><button class="primary">${esc(ok)}</button></div></form>`;
  document.body.append(overlay);
  const form = overlay.firstChild;
  return new Promise((resolve) => {
    const done = (v) => { overlay.remove(); resolve(v); };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      done(Object.fromEntries(fields.map((f) => [f.name, f.type === 'checkbox' ? form.elements[f.name].checked : form.elements[f.name].value])));
    });
    form.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    form.addEventListener('keydown', (e) => {
      e.stopPropagation(); // app shortcuts stay out of the dialog
      if (e.key === 'Escape') done(null);
      else if (e.key === 'Enter' && (e.target.tagName !== 'TEXTAREA' || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
    });
    (form.querySelector('input:not([type=checkbox]):not([type=radio]), textarea, input:checked') ?? form.querySelector('.primary')).focus();
  });
}

// ---------- refresh ----------

async function refresh() {
  const [changes, br, commits] = await Promise.all([api('status'), api('branches'), api('log', { ref: state.logRef })]);
  state.changes = changes;
  const present = new Set(changes.map((c) => c.path));
  for (const p of state.sel.keys()) if (!present.has(p)) state.sel.delete(p);
  for (const c of changes) if (!state.sel.has(c.path)) state.sel.set(c.path, { on: c.kind !== '?', excluded: new Set() });
  state.diffs.clear();
  state.branches = br.branches;
  state.currentBranch = br.current;
  state.head = br.head;
  state.remotes = br.remotes;
  state.commits = commits;
  state.rows = layout(commits);
  $('branchBtn').textContent = br.current || 'detached HEAD';
  renderChanges();
  renderBranchTree();
  renderLog();
  if (state.current?.source === 'local') {
    if (present.has(state.current.path)) await showLocalDiff(state.current.path);
    else { state.current = null; renderDiff(); }
  }
}

// ---------- commit pane ----------

function fileState(path) {
  const s = state.sel.get(path);
  if (!s?.on) return 'off';
  const d = state.diffs.get(path);
  return s.excluded.size && (!d || d.hunks.some((h) => s.excluded.has(h))) ? 'partial' : 'on';
}

const box = (st, label) => `<input type="checkbox" data-state="${st}" ${st === 'on' ? 'checked' : ''} aria-label="${esc(label)}">`;
const GROUPS = [['changes', 'Changes', (c) => c.kind !== '?'], ['unversioned', 'Unversioned Files', (c) => c.kind === '?']];
const groupFiles = (key) => state.changes.filter(GROUPS.find((g) => g[0] === key)[2]);

function renderChanges() {
  const html = GROUPS.map(([key, title, pred]) => {
    const list = state.changes.filter(pred);
    if (!list.length) return '';
    const states = list.map((c) => fileState(c.path));
    const g = states.every((s) => s === 'on') ? 'on' : states.every((s) => s === 'off') ? 'off' : 'partial';
    return `<div class="group" data-group="${key}">${box(g, title)}${title} <span class="dim">${list.length} file${list.length > 1 ? 's' : ''}</span></div>` +
      list.map((c, i) => {
        const slash = c.path.lastIndexOf('/');
        const selected = state.current?.source === 'local' && state.current.path === c.path ? ' selected' : '';
        return `<div class="file${selected}" data-path="${esc(c.path)}">${box(states[i], c.path)}<span class="${kindClass(c.kind)}">${esc(c.path.slice(slash + 1))}</span> <span class="dim">${esc(c.path.slice(0, Math.max(slash, 0)))}</span></div>`;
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
    for (const p of row.dataset.group ? groupFiles(row.dataset.group).map((c) => c.path) : [row.dataset.path]) Object.assign(state.sel.get(p), { on, excluded: new Set() });
    renderChanges();
    if (state.current?.source === 'local') renderDiff();
  } else if (row.dataset.path) await showLocalDiff(row.dataset.path);
}));
$('changeTree').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('[data-path],[data-group]');
  if (!row) return;
  e.preventDefault();
  const files = row.dataset.group ? groupFiles(row.dataset.group) : state.changes.filter((c) => c.path === row.dataset.path);
  openMenu(resolve(MENUS.change, ctx({ files })), e.clientX, e.clientY);
});

async function showLocalDiff(path) {
  const diff = await api('diff', { path });
  state.diffs.set(path, diff);
  const s = state.sel.get(path);
  if (s) {
    for (const h of s.excluded) if (!diff.hunks.includes(h)) s.excluded.delete(h);
    if (diff.hunks.length && diff.hunks.every((h) => s.excluded.has(h))) Object.assign(s, { on: false, excluded: new Set() });
  }
  state.current = { source: 'local', path, diff };
  renderChanges();
  renderDiff();
}

async function commit(andPush) {
  const message = $('message').value, amend = $('amend').checked;
  if (!message.trim()) throw new Error('Commit message is empty');
  const files = [];
  for (const c of state.changes) {
    const s = state.sel.get(c.path);
    if (!s.on) continue;
    if (!s.excluded.size) { files.push({ path: c.path }); continue; }
    const { hunks: all } = await api('diff', { path: c.path });
    const hunks = all.filter((h) => !s.excluded.has(h));
    if (hunks.length === all.length) files.push({ path: c.path });
    else if (hunks.length) files.push({ path: c.path, hunks });
  }
  if (!files.length && !amend) throw new Error('No changes selected to commit');
  await api('commit', { message, amend, files });
  $('message').value = '';
  $('amend').checked = false;
  await refresh();
  if (andPush) await push();
}

async function rollback(paths = state.changes.filter((c) => c.kind !== '?' && state.sel.get(c.path).on).map((c) => c.path)) {
  if (!paths.length) throw new Error('No tracked files selected to roll back');
  if (!await dialog({ title: `Roll back ${paths.length} file(s)?`, message: `Local changes in them will be lost.\n\n${paths.join('\n')}`, ok: 'Rollback' })) return;
  await api('rollback', { paths });
  await refresh();
}

$('commitBtn').addEventListener('click', run(() => commit(false)));
$('commitPushBtn').addEventListener('click', run(() => commit(true)));
$('amend').addEventListener('change', run(async () => {
  if ($('amend').checked && !$('message').value.trim()) $('message').value = await api('headMessage');
}));

// ---------- diff viewer ----------

const cell = (side, cls) => side ? `<td class="ln">${side[0]}</td><td class="${cls}">${esc(side[1])}</td>` : '<td class="ln"></td><td class="blank"></td>';

function hunkRows(hunk) {
  const lines = hunk.replace(/\n$/, '').split('\n');
  const m = lines[0].match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
  let o = Number(m?.[1] ?? 0), n = Number(m?.[2] ?? 0), dels = [], adds = [], html = '';
  // Pair a run of '-' lines with the run of '+' lines that follows it.
  const flush = () => {
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
      html += `<tr>${cell(k < dels.length && [o + k, dels[k]], 'del')}${cell(k < adds.length && [n + k, adds[k]], 'add')}</tr>`;
    }
    o += dels.length; n += adds.length; dels = []; adds = [];
  };
  for (const l of lines.slice(1)) {
    if (l[0] === '-') { if (adds.length) flush(); dels.push(l.slice(1)); }
    else if (l[0] === '+') adds.push(l.slice(1));
    else if (l[0] !== '\\') { flush(); html += `<tr>${cell([o++, l.slice(1)], '')}${cell([n++, l.slice(1)], '')}</tr>`; }
  }
  flush();
  return { head: lines[0], html };
}

function renderDiff() {
  const cur = state.current, body = $('diffBody'), scroll = body.scrollTop;
  $('diffTitle').textContent = !cur ? '' : cur.source === 'commit' ? `${cur.path}  ·  ${cur.hash.slice(0, 8)}` : cur.path;
  if (!cur) { body.innerHTML = '<div class="dim pad">Select a file to view changes</div>'; return; }
  const { diff } = cur;
  if (diff.binary) { body.innerHTML = '<div class="dim pad">Binary file</div>'; return; }
  if (!diff.hunks.length) { body.innerHTML = '<div class="dim pad">No content changes</div>'; return; }
  const change = cur.source === 'local' && state.changes.find((c) => c.path === cur.path);
  const s = state.sel.get(cur.path);
  const selectable = change?.kind === 'M';
  body.innerHTML = '<table class="sbs"><colgroup><col class="ln"><col><col class="ln"><col></colgroup><tbody>' +
    diff.hunks.map((h, i) => {
      const { head, html } = hunkRows(h);
      const cb = selectable ? `<input type="checkbox" ${s.on && !s.excluded.has(h) ? 'checked' : ''} aria-label="Include hunk ${i + 1}">` : '';
      return `<tr class="hunk" data-hunk="${i}"><td colspan="4">${cb}${esc(head)}</td></tr>${html}`;
    }).join('') + '</tbody></table>';
  body.scrollTop = scroll;
}

$('diffBody').addEventListener('change', (e) => {
  const tr = e.target.closest('tr.hunk');
  if (!tr || state.current?.source !== 'local') return;
  const { path, diff } = state.current, s = state.sel.get(path), h = diff.hunks[tr.dataset.hunk];
  if (e.target.checked) {
    if (!s.on) Object.assign(s, { on: true, excluded: new Set(diff.hunks) });
    s.excluded.delete(h);
  } else {
    s.excluded.add(h);
    if (diff.hunks.every((x) => s.excluded.has(x))) Object.assign(s, { on: false, excluded: new Set() });
  }
  renderChanges();
});

function jumpHunk(dir) {
  const body = $('diffBody'), top = body.getBoundingClientRect().top;
  const offs = [...body.querySelectorAll('tr.hunk')].map((r) => r.getBoundingClientRect().top - top);
  const target = dir > 0 ? offs.find((y) => y > 1) : offs.findLast((y) => y < -1);
  if (target !== undefined) body.scrollTop += target;
}

// ---------- git pane ----------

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

const LANE_W = 14, ROW_H = 24, COLORS = ['#82AAFF', '#C3E88D', '#FF9800', '#C792EA', '#89DDFF', '#F07178', '#FFCB6B'];

function graphSvg({ col, edges }, width) {
  const x = (l) => l * LANE_W + LANE_W / 2, color = (l) => COLORS[l % COLORS.length];
  const lines = edges.map(([x1, y1, x2, y2]) => `<line x1="${x(x1)}" y1="${y1 * ROW_H}" x2="${x(x2)}" y2="${y2 * ROW_H}" stroke="${color(y1 === 0 ? x1 : x2)}" stroke-width="2"/>`).join('');
  return `<svg width="${width}" height="${ROW_H}" aria-hidden="true">${lines}<circle cx="${x(col)}" cy="${ROW_H / 2}" r="4" fill="${color(col)}"/></svg>`;
}

function refBadge(r) {
  const remotes = new Set(state.branches.filter((b) => b.remote).map((b) => b.name));
  const cls = r === 'HEAD' ? 'head' : r.startsWith('tag: ') ? 'tag' : remotes.has(r) ? 'remote' : 'local';
  return `<span class="ref ${cls}">${esc(r.replace(/^tag: /, ''))}</span>`;
}

function renderLog() {
  const lanes = Math.max(1, ...state.rows.map((r) => Math.max(r.col, ...r.edges.flatMap((e) => [e[0], e[2]])) + 1));
  const width = lanes * LANE_W + 4;
  $('logTable').innerHTML = `<colgroup><col style="width:${width}px"><col><col style="width:140px"><col style="width:140px"></colgroup><tbody>` +
    state.commits.map((c, i) => `<tr data-hash="${c.hash}" class="${c.hash === state.selectedHash ? 'selected' : ''}">
      <td class="graph">${graphSvg(state.rows[i], width)}</td>
      <td class="subject" title="${esc(c.subject)}">${c.refs.map(refBadge).join('')}${esc(c.subject)}</td>
      <td class="author">${esc(c.author)}</td>
      <td class="date">${new Date(c.time * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</td></tr>`).join('') + '</tbody>';
  filterLog();
}

function filterLog() {
  const t = $('logFilter').value.trim().toLowerCase();
  $('logTable').querySelectorAll('tr').forEach((tr, i) => {
    const c = state.commits[i];
    tr.hidden = !!t && ![c.subject, c.author, c.hash].some((s) => s.toLowerCase().includes(t));
  });
}
$('logFilter').addEventListener('input', filterLog);

async function selectCommit(hash) {
  state.selectedHash = hash;
  for (const r of $('logTable').querySelectorAll('tr[data-hash]')) r.classList.toggle('selected', r.dataset.hash === hash);
  $('logTable').querySelector('tr.selected')?.scrollIntoView({ block: 'nearest' });
  const d = await api('commitDetails', { hash });
  $('details').innerHTML = d.files.map((f) => `<div class="file ${kindClass(f.kind)}" data-path="${esc(f.path)}" title="${esc(f.path)}">${esc(f.path)}</div>`).join('') +
    `<div class="meta"><pre>${esc(d.body)}</pre><div>${esc(d.author)} &lt;${esc(d.email)}&gt;</div><div class="dim">${new Date(d.time * 1000).toLocaleString()}</div><div class="dim">${d.hash}</div></div>`;
}

const commitMenu = (hash) => resolve(MENUS.commit, ctx({ commit: state.commits.find((c) => c.hash === hash) }));
$('logTable').addEventListener('click', run(async (e) => {
  const tr = e.target.closest('tr[data-hash]');
  if (tr) await selectCommit(tr.dataset.hash);
}));
$('logTable').addEventListener('contextmenu', (e) => {
  const tr = e.target.closest('tr[data-hash]');
  if (!tr) return;
  e.preventDefault();
  run(selectCommit)(tr.dataset.hash);
  openMenu(commitMenu(tr.dataset.hash), e.clientX, e.clientY);
});
// ← and → run Go to Child / Go to Parent Commit, like the log in WebStorm.
$('logScroll').addEventListener('keydown', (e) => {
  const keys = { ArrowLeft: '←', ArrowRight: '→' }[e.key];
  if (!keys || !state.selectedHash) return;
  e.preventDefault();
  const it = commitMenu(state.selectedHash).find((i) => i.keys === keys && i.enabled);
  if (it) run(it.run)();
});

$('details').addEventListener('click', run(async (e) => {
  const row = e.target.closest('.file[data-path]');
  if (!row) return;
  $('details').querySelectorAll('.file.selected').forEach((r) => r.classList.remove('selected'));
  row.classList.add('selected');
  const diff = await api('commitDiff', { hash: state.selectedHash, path: row.dataset.path });
  state.current = { source: 'commit', path: row.dataset.path, hash: state.selectedHash, diff };
  $('diffBody').scrollTop = 0;
  renderChanges();
  renderDiff();
}));

// ---------- branches popup and toolbar ----------

async function checkout(name, remote = false, create = false) {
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

const branchNamed = (name) => state.branches.find((b) => b.name === name);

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

async function push() {
  await api('push');
  await refresh();
}
const op = (name) => run(async () => { await api(name); await refresh(); });
const focusMessage = () => { $('commitPane').hidden = false; $('message').focus(); };

$('fetchBtn').addEventListener('click', op('fetch'));
$('pullBtn').addEventListener('click', op('pull'));
$('pushBtn').addEventListener('click', run(push));
$('commitFocusBtn').addEventListener('click', focusMessage);
$('errorClose').addEventListener('click', () => { $('errorBar').hidden = true; });

// IntelliJ keymap (macOS). Codes, not keys, because ⌥ changes e.key.
document.addEventListener('keydown', (e) => {
  if (!repo) return;
  if (e.key === 'Escape') { $('branchPopup').hidden = true; return; }
  if (e.key === 'F7') { e.preventDefault(); jumpHunk(e.shiftKey ? -1 : 1); return; }
  if (!e.metaKey) return;
  const action = {
    Enter: e.target === $('message') && (() => run(commit)(false)),
    KeyK: e.shiftKey ? run(push) : focusMessage,
    KeyT: op('pull'),
    KeyR: run(refresh),
    KeyZ: e.altKey && run(rollback),
    Digit0: () => { $('commitPane').hidden = !$('commitPane').hidden; },
    Digit9: () => { $('gitPane').hidden = !$('gitPane').hidden; },
  }[e.code];
  if (!action) return;
  e.preventDefault();
  action();
});

// ---------- context menus: ctx and the effects menu.js may use ----------

const app = {
  api, refresh, dialog, rollback, checkout, selectCommit,
  showDiff: showLocalDiff,
  copy: (text) => navigator.clipboard.writeText(text),
  open: (url) => window.open(url),
  include: (paths) => { for (const p of paths) state.sel.get(p).on = true; },
  commitOnly(paths) {
    for (const [p, s] of state.sel) Object.assign(s, { on: paths.includes(p), excluded: new Set() });
    renderChanges();
    if (state.current?.source === 'local') renderDiff();
    focusMessage();
  },
};

const ctx = (extra) => ({
  app, branches: state.branches, current: state.currentBranch, headHash: state.head, remotes: state.remotes, commits: state.commits,
  upstream: branchNamed(state.currentBranch)?.upstream ?? '', ...extra,
});

if (repo) {
  document.title = $('repoName').textContent = repo.split('/').filter(Boolean).pop();
  window.addEventListener('focus', run(refresh));
  renderDiff();
  run(refresh)();
} else {
  $('workspace').hidden = true;
  for (const el of $('toolbar').children) el.hidden = true;
  $('empty').hidden = false;
}
