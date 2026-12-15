// The Merge Revisions modal: Your version | Result | Their version in one grid, one row per segment, so the panes
// stay aligned by chunk and scroll together. Resolves when the viewer closes, so callers refresh after it.
import { createModel, isDone, apply, ignore, applyAllNonConflicting, result, counts, statusText } from './chunks.ts';
import type { Side } from './chunks.ts';
import type { App } from '../../../public/core.ts';
import type { MergeVersions } from '../server.ts';

const lineCount = (text: string) => text.split(/(?<=\n)/).filter(Boolean).length;

export async function openViewer(app: App, path: string) {
  const v = await app.api<MergeVersions>('mergeVersions', { path });
  const m = createModel(v);
  const crlf = /\r\n/.test(v.base + v.yours + v.theirs); // a textarea reads back LF only
  // What each side pane shows per segment, fixed at open: typing in the result must not change it.
  const panes = m.segments.map((s) => {
    const c = s.chunk === undefined ? undefined : m.chunks[s.chunk];
    return { yours: c?.yours?.join('') ?? s.text, theirs: c?.theirs?.join('') ?? s.text };
  });
  const title = `Merge Revisions for ${path}`;
  const overlay = document.createElement('div');
  overlay.className = 'modal';
  overlay.innerHTML = `<div class="dialog merge-dialog" role="dialog" aria-label="${app.esc(title)}" tabindex="-1"><div class="title">${app.esc(title)}</div>
    <div class="merge-toolbar"><button data-all>Apply All Non-Conflicting Changes</button><span class="merge-status"></span></div>
    <div class="merge-scroll"><div class="merge-grid"></div></div>
    <div class="buttons"><button data-cancel>Cancel</button><button class="primary" data-apply>Apply</button></div></div>`;
  const box = overlay.firstChild as HTMLElement, grid = overlay.querySelector<HTMLElement>('.merge-grid')!, all = overlay.querySelector<HTMLButtonElement>('[data-all]')!;

  const buttons = (i: number, side: Side, order: ('apply' | 'ignore')[]) => {
    const seg = m.segments[i];
    if (seg[side] !== 'pending' || isDone(m, seg)) return '';
    const b = { apply: side === 'yours' ? '»' : '«', ignore: '×' };
    return order.map((act) => `<button data-act="${act}" data-side="${side}" data-seg="${i}" title="${act === 'apply' ? 'Apply' : 'Ignore'}">${b[act]}</button>`).join('');
  };
  function render() {
    grid.innerHTML = '<div class="merge-head">Your version</div><div class="merge-head"></div><div class="merge-head">Result</div><div class="merge-head"></div><div class="merge-head">Their version</div>' +
      m.segments.map((s, i) => {
        const c = s.chunk === undefined ? undefined : m.chunks[s.chunk];
        const cls = c ? ` merge-chunk ${c.conflict ? 'merge-conflict' : c.baseStart === c.baseEnd ? 'merge-insert' : 'merge-change'}${isDone(m, s) ? ' merge-done' : ''}` : '';
        return `<pre class="merge-yours${cls}">${app.esc(panes[i].yours)}</pre><div class="merge-gutter${cls}">${buttons(i, 'yours', ['ignore', 'apply'])}</div>` +
          `<textarea class="merge-result${cls}" data-seg="${i}" rows="${Math.max(1, lineCount(s.text))}" spellcheck="false" aria-label="Result"></textarea>` +
          `<div class="merge-gutter${cls}">${buttons(i, 'theirs', ['apply', 'ignore'])}</div><pre class="merge-theirs${cls}">${app.esc(panes[i].theirs)}</pre>`;
      }).join('');
    // Set values in JS: the HTML parser drops a textarea's leading newline.
    for (const t of grid.querySelectorAll('textarea')) t.value = m.segments[Number(t.dataset.seg)].text;
    const n = counts(m);
    overlay.querySelector('.merge-status')!.textContent = statusText(n);
    all.disabled = !n.changes;
  }

  let done: () => void;
  const closed = new Promise<void>((resolve) => { done = resolve; });
  const close = () => { overlay.remove(); done(); };
  async function cancel() {
    if (result(m) !== v.base && !await app.dialog({ title: `Cancel merge of ${path}?`, message: 'Are you sure you want to exit without applying changes?', ok: 'Exit' })) return;
    close();
  }
  async function save() {
    const { changes, conflicts } = counts(m);
    if ((changes || conflicts) && !await app.dialog({
      title: `Apply merge of ${path}?`, ok: 'Apply',
      message: `There are ${changes} changes and ${conflicts} conflicts left unprocessed. Save changes and mark the conflict resolved anyway?`,
    })) return;
    await app.api('mergeSave', { path, text: result(m) });
    close();
  }

  grid.addEventListener('click', app.run(async (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-act]');
    if (!b) return;
    (b.dataset.act === 'apply' ? apply : ignore)(m, m.segments[Number(b.dataset.seg)], b.dataset.side as Side); // buttons() writes a Side
    render();
  }));
  grid.addEventListener('input', (e) => {
    const t = e.target as HTMLTextAreaElement, seg = m.segments[Number(t.dataset.seg)];
    seg.text = crlf ? t.value.replace(/\r?\n/g, '\r\n') : t.value;
    t.rows = Math.max(1, lineCount(seg.text));
  });
  // rows hides the empty line after a trailing newline; keep the textarea from scrolling onto it.
  grid.addEventListener('scroll', (e) => { if ((e.target as Element).tagName === 'TEXTAREA') (e.target as Element).scrollTop = 0; }, true);
  all.addEventListener('click', () => { applyAllNonConflicting(m); render(); });
  overlay.querySelector('[data-cancel]')!.addEventListener('click', app.run(cancel));
  overlay.querySelector('[data-apply]')!.addEventListener('click', app.run(save));
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // app shortcuts stay out of the viewer
    if (e.key === 'Escape') app.run(cancel)();
  });

  render();
  document.body.append(overlay);
  box.focus();
  return closed;
}
