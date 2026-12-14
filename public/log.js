// Git tool window: the log with its graph, and the commit details pane.
import { $, esc, kindClass, state, api, run, onRefresh, app, ctx } from './core.js';
import { openMenu } from './components.js';
import { renderDiffPane } from './diff.js';
import { renderChanges } from './changes.js';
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

export async function selectCommit(hash) {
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
  renderDiffPane();
}));

onRefresh(renderLog);

Object.assign(app, { selectCommit });
