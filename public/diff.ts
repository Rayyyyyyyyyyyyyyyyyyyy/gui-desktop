// Diff viewer (side-by-side or unified, with WebStorm's diff toolbar settings) and the main diff pane.
import { $, esc, state, app, run, showError } from './core.ts';
import { openMenu } from './components.ts';
import { rows, pairs, wordRanges, sameIgnoring, fragments, paint, hunkState, VIEW_OPTIONS } from './diffmodel.ts';
import type { App, Current } from './core.ts';
import type { FileDiff } from '../git.ts';
import type { Row, TextRange, DiffView } from './diffmodel.ts';

/** `renderDiff` options (see the comment on renderDiff). */
export interface RenderDiffOpts {
  checked?(hunk: string): boolean | 'partial';
  lineChecked?(hunk: string, idx: number): boolean;
  revert?: boolean;
  path?: string;
  lines?: string[] | null;
  open?: Set<number>;
}
type Info = { cls: string; html: string };
type Box = ((r: Row) => string) | null | undefined | false;

// Row -> syntax ranges from app.tokenize, one call per side of the block: old = context + removed, new = context + added.
// Context rows take the new side's ranges.
function syntax(rs: Row[], path?: string) {
  const tk = new Map<Row, TextRange[]>();
  if (typeof app.tokenize !== 'function' || !path) return tk;
  // tokenize and path were checked above.
  const block = (part: Row[], keep: (r: Row) => boolean) => app.tokenize!(path!, part.map((r) => r.text)).forEach((ranges, i) => keep(part[i]) && tk.set(part[i], ranges));
  if (rs.some((r) => r.kind === 'del')) block(rs.filter((r) => r.kind !== 'add'), (r) => r.kind === 'del');
  block(rs.filter((r) => r.kind !== 'del'), () => true);
  return tk;
}

// Row -> { cls, html } for one hunk's rows (or an expanded fragment's): line colour, syntax colours, word marks, whitespace-only pairs.
function decorate(rs: Row[], view: DiffView, path?: string) {
  const info = new Map<Row | null, Info>(), tk = syntax(rs, path), html = (r: Row, words: TextRange[] = []) => paint(r.text, [...(tk.get(r) ?? []), ...words]);
  for (const [l, r] of pairs(rs)) {
    if (l === r) info.set(l, { cls: '', html: html(l!) }); // pairs() never pairs null with null
    else if (l && r && view.whitespace !== 'none' && sameIgnoring(l.text, r.text, view.whitespace)) {
      info.set(l, { cls: 'ws-same', html: html(l) });
      info.set(r, { cls: 'ws-same', html: html(r) });
    } else {
      const [ra, rb] = l && r && view.highlight === 'words' ? wordRanges(l.text, r.text, view.whitespace) : [[], []];
      if (l) info.set(l, { cls: 'del', html: html(l, ra) });
      if (r) info.set(r, { cls: 'add', html: html(r, rb) });
    }
  }
  return info;
}

// A line-number cell; with box(row) -> html, a changed row's own side also gets its include checkbox.
const ln = (r: Row | null, key: 'old' | 'new', box: Box) => `<td class="ln">${box && r && r.kind === (key === 'old' ? 'del' : 'add') ? box(r) : ''}${r?.[key] ?? ''}</td>`;
const side = (r: Row | null, key: 'old' | 'new', i: Info | undefined, box: Box) => (i ? `${ln(r, key, box)}<td class="${i.cls}">${i.html}</td>` : '<td class="ln"></td><td class="blank"></td>');

function rowsHtml(rs: Row[], view: DiffView, box: Box, path?: string) {
  const info = decorate(rs, view, path);
  if (view.viewer === 'unified') {
    return rs.map((r) => `<tr>${ln(r, 'old', box)}${ln(r, 'new', box)}<td class="${info.get(r)!.cls}">${info.get(r)!.html}</td></tr>`).join(''); // decorate() covers every row
  }
  return pairs(rs).map(([l, r]) => `<tr>${side(l, 'old', info.get(l), box)}${side(r, 'new', info.get(r), box)}</tr>`).join('');
}

// Renders diff ({ hunks, binary }) into el with app.diffView. With opts.checked(hunk) -> bool | 'partial', each hunk header gets an
// include checkbox; with opts.lineChecked(hunk, idx) -> bool, so does each removed and added line (data-hunk, data-line = row idx).
// opts.lines (the new file's lines) makes unchanged fragments expandable; opts.open holds the indexes of expanded fragments.
// opts.revert puts a » Revert button in each hunk header (it calls app.revertChunk). opts.path turns on app.tokenize colours.
export function renderDiff(el: HTMLElement, diff: Pick<FileDiff, 'hunks' | 'binary'>, { checked, lineChecked, revert, path, lines = null, open = new Set() }: RenderDiffOpts = {}) {
  const scroll = el.scrollTop;
  if (diff.binary) { el.innerHTML = '<div class="dim pad">Binary file</div>'; return; }
  if (!diff.hunks.length) { el.innerHTML = '<div class="dim pad">No content changes</div>'; return; }
  const view = app.diffView, unified = view.viewer === 'unified', span = unified ? 3 : 4;
  const frags = fragments(diff.hunks, lines?.length ?? null);
  const fold = (before: number) => {
    const k = frags.findIndex((f) => f.before === before), f = frags[k];
    if (!f) return '';
    if (lines && (!view.collapse || open.has(k))) {
      // Fragment rows have no idx; only a line box reads it, and fragments get none.
      return rowsHtml(Array.from({ length: f.count }, (_, j) => ({ kind: 'ctx', old: f.oldStart + j, new: f.newStart + j, text: lines[f.newStart - 1 + j] }) as Row), view, null, path);
    }
    return `<tr class="fold" data-fragment="${k}"${lines ? '' : ' aria-disabled="true"'}><td colspan="${span}">${f.count} unchanged line${f.count === 1 ? '' : 's'}</td></tr>`;
  };
  const cols = unified ? '<col class="ln"><col class="ln"><col>' : '<col class="ln"><col><col class="ln"><col>';
  el.innerHTML = `<table class="sbs${unified ? ' unified' : ''}${lineChecked ? ' line-boxes' : ''}"><colgroup>${cols}</colgroup><tbody>` +
    diff.hunks.map((h, i) => {
      const st = checked?.(h), cb = checked ? `<input type="checkbox" ${st === true ? 'checked' : st === 'partial' ? 'data-state="partial"' : ''} aria-label="Include hunk ${i + 1}">` : '';
      const box = lineChecked && ((r: Row) => `<input type="checkbox" data-hunk="${i}" data-line="${r.idx}" ${lineChecked(h, r.idx) ? 'checked' : ''} aria-label="Include ${r.kind === 'del' ? 'removed' : 'added'} line ${r.old ?? r.new}">`);
      return `${fold(i)}<tr class="hunk" data-hunk="${i}"><td colspan="${span}">${revert ? '<button class="chunk-revert" aria-label="Revert">»</button>' : ''}${cb}${esc(h.split('\n', 1)[0])}</td></tr>${rowsHtml(rows(h), view, box, path)}`;
    }).join('') + fold(diff.hunks.length) + '</tbody></table>';
  for (const cb of el.querySelectorAll<HTMLInputElement>('input[data-state=partial]')) cb.indeterminate = true;
  el.scrollTop = scroll;
}

// The diff toolbar (WebStorm's diff viewer settings): three dropdowns and the collapse toggle, all through app.setDiffView.
const bar = Object.assign(document.createElement('div'), { id: 'diffToolbar', hidden: true });
bar.style.cssText = 'display:flex;gap:4px;padding:4px 8px;border-bottom:1px solid var(--line)';
$('diffBody').before(bar);
const labelOf = (k: keyof typeof VIEW_OPTIONS) => VIEW_OPTIONS[k].find(([v]) => v === app.diffView[k])![1]; // diffView holds one of the options

function renderToolbar() {
  bar.hidden = !state.current;
  bar.innerHTML = (['viewer', 'whitespace', 'highlight'] as const).map((k) => `<button data-setting="${k}" aria-haspopup="menu">${esc(labelOf(k))} ▾</button>`).join('') +
    `<button data-setting="collapse" class="diff-toggle" aria-pressed="${app.diffView.collapse}">Collapse Unchanged Fragments</button>`;
}

// The casts hold: a click targets an element, and renderToolbar() writes only these data-setting values.
bar.addEventListener('click', run((e: MouseEvent) => {
  const b = (e.target as Element).closest<HTMLElement>('button[data-setting]'), k = b?.dataset.setting as keyof typeof VIEW_OPTIONS | 'collapse' | undefined;
  if (!k) return;
  if (k === 'collapse') return app.setDiffView({ collapse: !app.diffView.collapse });
  const r = b!.getBoundingClientRect();
  openMenu(VIEW_OPTIONS[k].map(([value, label]) => ({ label, enabled: true, run: () => app.setDiffView({ [k]: value }) })), r.left, r.bottom + 2);
}));

// » on a local hunk reverts it through the feature's hook, with the hunk's new-side [first, last] lines.
// The click targets an element, and a » button sits in its hunk's row; revertChunk is set when renderDiffPane drew ».
$('diffBody').addEventListener('click', (e) => {
  const i = (e.target as Element).closest('button.chunk-revert')?.closest<HTMLElement>('tr.hunk')!.dataset.hunk, cur = state.current;
  if (i === undefined || cur?.source !== 'local') return;
  const hunk = cur.diff.hunks[Number(i)], ns = rows(hunk).map((r) => r.new).filter((n) => n != null);
  run(() => app.revertChunk!(cur.path, hunk, [ns[0], ns.at(-1)!]))();
});

// A fold row of a diff whose file text is known expands on click.
// The click targets an element; renderDiffPane set cur.open before drawing the fold.
$('diffBody').addEventListener('click', (e) => {
  const tr = (e.target as Element).closest<HTMLElement>('tr.fold'), cur = state.current;
  if (!tr || !cur?.lines) return;
  cur.open!.add(Number(tr.dataset.fragment));
  renderDiffPane();
});

// The new-side text of a shown local diff, fetched once per state.current (a refresh replaces it).
function loadText(cur: Current) {
  cur.textLoad = app.diffText(cur.path).catch((e) => { showError(e); return null; }).then((text) => {
    if (text == null) return;
    cur.lines = text.split('\n');
    if (cur.lines.at(-1) === '') cur.lines.pop();
    if (state.current === cur) renderDiffPane();
  });
}

export function renderDiffPane() {
  const cur = state.current, body = $('diffBody');
  $('diffTitle').textContent = !cur ? '' : cur.label ? `${cur.path}  ·  ${cur.label}` : cur.path;
  renderToolbar();
  if (!cur) { body.innerHTML = '<div class="dim pad">Select a file to view changes</div>'; return; }
  cur.open ??= new Set();
  if (cur.source === 'local' && cur.diff.hunks.length && !cur.textLoad) loadText(cur);
  const change = (cur.source === 'local' && state.changes.find((c) => c.path === cur.path)) || undefined;
  const s = state.sel.get(cur.path)!; // read only for a change, and every change has an entry
  const sel = change?.kind === 'M' && {
    checked: (h: string) => ({ on: true, off: false, partial: 'partial' } as const)[hunkState(s, h)],
    lineChecked: (h: string, i: number) => hunkState(s, h) !== 'off' && !s.lines.get(h)?.has(i),
  };
  // Only a file in HEAD and on disk (--- a/ and +++ b/, quoted or not) has chunks to revert.
  const revert = typeof app.revertChunk === 'function' && change?.kind === 'M' && /^--- "?a\//m.test(cur.diff.header) && /^\+\+\+ "?b\//m.test(cur.diff.header);
  renderDiff(body, cur.diff, { ...sel, revert, path: cur.path, lines: cur.lines, open: cur.open });
}

export function jumpHunk(dir: number) {
  const body = $('diffBody'), top = body.getBoundingClientRect().top;
  const offs = [...body.querySelectorAll('tr.hunk')].map((r) => r.getBoundingClientRect().top - top);
  const target = dir > 0 ? offs.find((y) => y > 1) : offs.findLast((y) => y < -1);
  if (target !== undefined) body.scrollTop += target;
}

Object.assign(app, {
  renderDiff,
  diffView: { viewer: 'side-by-side', whitespace: 'none', highlight: 'words', collapse: true }, // read-only for features: change it with setDiffView
  // Merges partial into the view and re-renders the pane. A feature may wrap it, for example to persist the view.
  setDiffView(partial) {
    if ('collapse' in partial && state.current) state.current.open = new Set();
    app.diffView = { ...app.diffView, ...partial };
    renderDiffPane();
  },
  // The new-side text of a local file, or null when it is not known. The diff-display-modes feature replaces it.
  diffText: async () => null,
  // (path, hunk, [first, last]) reverts one hunk of a local diff; null shows no » button. The diff-chunk-revert feature assigns it.
  revertChunk: null,
  // (path, lines) -> Range[][] of { start, end, cls } syntax colours for one block of lines; null colours nothing. The diff-syntax feature assigns it.
  tokenize: null,
} satisfies Partial<App>);
