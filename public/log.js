// Git tool window: the log with its graph, the commit details pane and the changes browser.
import { $, esc, kindClass, state, api, run, onRefresh, app, ctx, bindKey, menuKey, pick, plainClick } from './core.js';
import { openMenu, addTab, showTab } from './components.js';
import { renderDiffPane } from './diff.js';
import { resolve, MENUS } from './menu.js';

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

export function renderLog() {
  const lanes = Math.max(1, ...state.rows.map((r) => Math.max(r.col, ...r.edges.flatMap((e) => [e[0], e[2]])) + 1));
  const width = lanes * LANE_W + 4;
  $('logTable').innerHTML = `<colgroup><col style="width:${width}px"><col><col style="width:140px"><col style="width:140px"></colgroup><tbody>` +
    state.commits.map((c, i) => `<tr data-hash="${c.hash}" class="${state.selectedCommits.has(c.hash) ? 'selected' : ''}">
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

const markCommits = () => { for (const r of $('logTable').querySelectorAll('tr[data-hash]')) r.classList.toggle('selected', state.selectedCommits.has(r.dataset.hash)); };
const commitOf = (hash) => state.commits.find((c) => c.hash === hash);
export const selectedCommits = () => state.commits.filter((c) => state.selectedCommits.has(c.hash));

// Selects only this commit and shows its details.
export async function selectCommit(hash) {
  state.selectedHash = state.commitAnchor = hash;
  state.selectedCommits = new Set([hash]);
  markCommits();
  $('logTable').querySelector(`tr[data-hash="${hash}"]`)?.scrollIntoView({ block: 'nearest' });
  const d = await api('commitDetails', { hash });
  $('details').innerHTML = '<div></div>' +
    `<div class="meta"><pre>${esc(d.body)}</pre><div>${esc(d.author)} &lt;${esc(d.email)}&gt;</div><div class="dim">${new Date(d.time * 1000).toLocaleString()}</div><div class="dim">${d.hash}</div></div>`;
  changesBrowser($('details').firstChild, { files: d.files, label: hash.slice(0, 8), commit: d, diffFor: (f) => api('commitDiff', { hash, path: f.path }) });
}

// A file list with ⌘/⇧ multi-select. A plain click shows that file's diff in the diff pane.
// Right-click opens the changesBrowser menu with ctx { commit, files: the selected files, showFile }.
function changesBrowser(el, { files, diffFor, label, commit }) {
  el.classList.add('browser'); // keep the host's own class (.tabpanel)
  el.innerHTML = files.map((f) => `<div class="file ${kindClass(f.kind)}" data-path="${esc(f.path)}" title="${esc(f.path)}">${esc(f.path)}</div>`).join('') ||
    '<div class="dim pad">No changes</div>';
  let sel = new Set(), anchor = null;
  const order = files.map((f) => f.path);
  const mark = () => { for (const r of el.querySelectorAll('.file')) r.classList.toggle('selected', sel.has(r.dataset.path)); };
  async function showFile(file) {
    sel = new Set([file.path]);
    anchor = file.path;
    mark();
    state.current = { source: 'browser', path: file.path, label, diff: await diffFor(file) };
    $('diffBody').scrollTop = 0;
    renderDiffPane();
  }
  // Assigned, not added: a tab re-renders into the same element.
  el.onclick = run(async (e) => {
    const row = e.target.closest('.file[data-path]');
    if (!row) return;
    anchor = pick(sel, row.dataset.path, e, order, anchor);
    if (plainClick(e)) await showFile(files.find((f) => f.path === row.dataset.path));
    else mark();
  });
  el.oncontextmenu = (e) => {
    const row = e.target.closest('.file[data-path]');
    if (!row) return;
    e.preventDefault();
    if (!sel.has(row.dataset.path)) { sel = new Set([row.dataset.path]); anchor = row.dataset.path; mark(); }
    openMenu(resolve(MENUS.changesBrowser, ctx({ commit, files: files.filter((f) => sel.has(f.path)), showFile })), e.clientX, e.clientY);
  };
}

// Opens a closable tab in the Git tool window listing files; diffFor(file) resolves to the diff shown for each.
export function showChanges({ title, files, diffFor, commit }) {
  const id = `changes:${title}`;
  addTab('git', { id, title, closable: true, render: (el) => changesBrowser(el, { files, diffFor, label: title, commit }) });
  showTab('git', id);
}

$('logTable').addEventListener('click', run(async (e) => {
  const tr = e.target.closest('tr[data-hash]');
  if (!tr) return;
  if (plainClick(e)) return selectCommit(tr.dataset.hash);
  const visible = [...$('logTable').querySelectorAll('tr[data-hash]:not([hidden])')].map((r) => r.dataset.hash);
  state.commitAnchor = pick(state.selectedCommits, tr.dataset.hash, e, visible, state.commitAnchor);
  markCommits();
}));
// The menu gets the right-clicked commit as ctx.commit and the whole selection, in log order, as ctx.selectedCommits.
$('logTable').addEventListener('contextmenu', (e) => {
  const tr = e.target.closest('tr[data-hash]');
  if (!tr) return;
  e.preventDefault();
  if (!state.selectedCommits.has(tr.dataset.hash)) {
    // Select now, not in run()'s microtask, so the menu below sees this commit as the selection.
    state.selectedCommits = new Set([tr.dataset.hash]);
    run(selectCommit)(tr.dataset.hash);
  }
  openMenu(resolve(MENUS.commit, ctx({ commit: commitOf(tr.dataset.hash), selectedCommits: selectedCommits() })), e.clientX, e.clientY);
});
// ← and → run Go to Child / Go to Parent Commit, like the log in WebStorm.
for (const [code, keys] of [['ArrowLeft', '←'], ['ArrowRight', '→']]) {
  bindKey('log', code, () => state.selectedHash && menuKey('commit', keys, { commit: commitOf(state.selectedHash) }));
}

onRefresh(renderLog);

Object.assign(app, { selectCommit, selectedCommits, showChanges });
