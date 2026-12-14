// Side-by-side diff viewer and the main diff pane.
import { $, esc, state, app } from './core.js';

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

// Renders diff ({ hunks, binary }) into el. With opts.checked(hunk) -> bool, each hunk header gets an include checkbox.
export function renderDiff(el, diff, { checked } = {}) {
  const scroll = el.scrollTop;
  if (diff.binary) { el.innerHTML = '<div class="dim pad">Binary file</div>'; return; }
  if (!diff.hunks.length) { el.innerHTML = '<div class="dim pad">No content changes</div>'; return; }
  el.innerHTML = '<table class="sbs"><colgroup><col class="ln"><col><col class="ln"><col></colgroup><tbody>' +
    diff.hunks.map((h, i) => {
      const { head, html } = hunkRows(h);
      const cb = checked ? `<input type="checkbox" ${checked(h) ? 'checked' : ''} aria-label="Include hunk ${i + 1}">` : '';
      return `<tr class="hunk" data-hunk="${i}"><td colspan="4">${cb}${esc(head)}</td></tr>${html}`;
    }).join('') + '</tbody></table>';
  el.scrollTop = scroll;
}

export function renderDiffPane() {
  const cur = state.current, body = $('diffBody');
  $('diffTitle').textContent = !cur ? '' : cur.label ? `${cur.path}  ·  ${cur.label}` : cur.path;
  if (!cur) { body.innerHTML = '<div class="dim pad">Select a file to view changes</div>'; return; }
  const change = cur.source === 'local' && state.changes.find((c) => c.path === cur.path);
  const s = state.sel.get(cur.path);
  renderDiff(body, cur.diff, change?.kind === 'M' ? { checked: (h) => s.on && !s.excluded.has(h) } : {});
}

export function jumpHunk(dir) {
  const body = $('diffBody'), top = body.getBoundingClientRect().top;
  const offs = [...body.querySelectorAll('tr.hunk')].map((r) => r.getBoundingClientRect().top - top);
  const target = dir > 0 ? offs.find((y) => y > 1) : offs.findLast((y) => y < -1);
  if (target !== undefined) body.scrollTop += target;
}

Object.assign(app, { renderDiff });
