// The Rebasing Commits dialog. It lists rows newest on top; the plan keeps git's todo order (oldest first).
import { draft, short, validate } from './plan.ts';
import { runPlan } from './run.ts';
import type { Action, Initial, Row } from './plan.ts';
import type { App } from '../../../public/core.ts';

const LABELS: Record<Action, string> = { pick: 'Pick', edit: 'Edit', reword: 'Reword', squash: 'Squash', fixup: 'Fixup', drop: 'Drop' };
const TOOLBAR: [Action, string][] = [['pick', 'Pick'], ['edit', 'Stop to Edit'], ['reword', 'Reword'], ['squash', 'Squash'], ['fixup', 'Fixup'], ['drop', 'Drop']];

// target: { hash } or { onto }. preset(rows) may change the fresh rows before the dialog shows them.
export async function openRebaseDialog(app: App, target: { hash: string } | { onto: string }, preset?: (rows: Row[]) => unknown) {
  const initial = await app.api<Initial>('rebasePlan', target);
  const fresh = () => initial.rows.map((r) => ({ ...r }));
  let rows = fresh();
  preset?.(rows);
  let sel = new Set([rows.at(-1)!.hash]); // rebasePlan fails on an empty range
  let editing: { hash: string; text: string; prev: { action: Action; message: string } } | null = null;

  const overlay = document.createElement('div');
  overlay.className = 'modal';
  overlay.innerHTML = `<div class="dialog rebase-dialog" role="dialog" aria-label="Rebasing Commits"><div class="title">Rebasing Commits</div>
    <div class="rebase-toolbar">${TOOLBAR.map(([a, l]) => `<button type="button" data-action="${a}">${l}</button>`).join('')}</div>
    <div class="rebase-list" tabindex="0" role="listbox" aria-multiselectable="true"></div>
    <div class="rebase-error" hidden></div>
    <div class="buttons"><button type="button" data-reset>Reset</button><button type="button" data-cancel>Cancel</button><button type="button" class="primary" data-start>Start Rebasing</button></div></div>`;
  document.body.append(overlay);
  const $ = (s: string) => overlay.querySelector<HTMLElement>(s)!;
  const list = $('.rebase-list');
  const index = (h: string) => rows.findIndex((r) => r.hash === h);
  const close = () => overlay.remove();
  const showError = (msg: string) => Object.assign($('.rebase-error'), { textContent: msg, hidden: !msg });

  function render() {
    const ta = list.querySelector('textarea');
    if (ta && editing) editing.text = ta.value;
    list.innerHTML = rows.map((r) => `<div class="rebase-row rebase-${r.action}${sel.has(r.hash) ? ' selected' : ''}" role="option" aria-selected="${sel.has(r.hash)}" data-hash="${r.hash}" draggable="true">` +
      `<span class="rebase-action">${LABELS[r.action]}</span><span class="rebase-hash">${short(r.hash)}</span><span class="rebase-subject">${app.esc(r.message.split('\n')[0])}</span></div>` +
      (editing?.hash === r.hash ? `<div class="rebase-editor"><textarea rows="5" spellcheck="false" aria-label="Commit message">${app.esc(editing.text)}</textarea><div class="dim">⌘↩ to apply, Esc to cancel</div></div>` : '')).reverse().join('');
    const keep = rows.findIndex((r) => r.action !== 'drop');
    const picked = [...sel].map(index);
    for (const b of overlay.querySelectorAll<HTMLButtonElement>('[data-action]')) {
      b.disabled = !picked.length || ((b.dataset.action === 'squash' || b.dataset.action === 'fixup') && picked.some((i) => i <= keep));
    }
    const editor = list.querySelector('textarea');
    if (editor) { editor.focus(); editor.setSelectionRange(editor.value.length, editor.value.length); }
  }

  function setAction(action: Action) {
    const picked = rows.filter((r) => sel.has(r.hash));
    if (editing) applyEdit();
    const prev = { action: picked.at(-1)!.action, message: picked.at(-1)!.message }; // the toolbar is disabled with no selection
    for (const r of picked) r.action = action;
    if (action === 'reword' || action === 'squash') {
      const r = picked.at(-1)!;
      editing = { hash: r.hash, prev, text: action === 'squash' ? draft(rows, index(r.hash)) : r.message };
    }
    render();
  }
  function applyEdit() {
    const ta = list.querySelector('textarea');
    rows[index(editing!.hash)].message = ta ? ta.value : editing!.text; // callers check editing, or its textarea is open
    editing = null;
  }
  function cancelEdit() {
    Object.assign(rows[index(editing!.hash)], editing!.prev); // its textarea is open
    editing = null;
  }
  // dir +1 moves the selected rows up the list (newer), -1 down.
  function move(dir: number) {
    const order = rows.map((r, i) => i).filter((i) => sel.has(rows[i].hash));
    for (const i of dir > 0 ? order.reverse() : order) {
      const j = i + dir;
      if (j >= 0 && j < rows.length && !sel.has(rows[j].hash)) [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    render();
  }

  overlay.addEventListener('click', app.run(async (e) => {
    const b = (e.target as Element).closest('button');
    if (b?.dataset.action) return setAction(b.dataset.action as Action); // TOOLBAR wrote data-action
    if (b?.hasAttribute('data-cancel')) return close();
    if (b?.hasAttribute('data-reset')) { rows = fresh(); editing = null; showError(''); return render(); }
    if (b?.hasAttribute('data-start')) {
      if (editing) applyEdit();
      render();
      const plan = { base: initial.base, rows };
      const problem = validate(plan);
      if (problem) return showError(problem);
      let result;
      try { result = await runPlan(app, plan, initial); } catch (err) { close(); throw err; } // a conflict leaves the rebase to the banner
      if (result) close();
      return;
    }
    const row = (e.target as Element).closest<HTMLElement>('.rebase-row');
    if (!row) return;
    const hash = row.dataset.hash!;
    if (e.metaKey || e.shiftKey) sel.has(hash) ? sel.delete(hash) : sel.add(hash);
    else sel = new Set([hash]);
    render();
    list.focus();
  }));

  // Sync: app.run defers to a microtask, too late for stopPropagation and preventDefault.
  overlay.addEventListener('keydown', (e) => {
    e.stopPropagation(); // app shortcuts stay out of the dialog
    const meta = e.key === 'Enter' && e.metaKey, arrow = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    if ((e.target as Element).tagName === 'TEXTAREA') {
      if (!meta && e.key !== 'Escape') return;
      e.preventDefault();
      if (meta) applyEdit(); else cancelEdit();
      render();
      list.focus();
    } else if (e.key === 'Escape') close();
    else if (e.target === list && arrow) {
      e.preventDefault();
      const dir = e.key === 'ArrowUp' ? 1 : -1;
      if (e.altKey) return move(dir);
      const at = [...sel].map(index);
      const from = !at.length ? (dir > 0 ? -1 : rows.length) : dir > 0 ? Math.max(...at) : Math.min(...at);
      sel = new Set([rows[Math.min(rows.length - 1, Math.max(0, from + dir))].hash]);
      render();
    }
  });

  let dragged: string | null | undefined = null;
  list.addEventListener('dragstart', (e) => { dragged = (e.target as Element).closest<HTMLElement>('.rebase-row')?.dataset.hash; });
  list.addEventListener('dragover', (e) => e.preventDefault());
  list.addEventListener('drop', (e) => {
    e.preventDefault();
    const over = (e.target as Element).closest<HTMLElement>('.rebase-row')?.dataset.hash;
    if (!dragged || !over || over === dragged) return;
    const to = index(over);
    rows.splice(to, 0, ...rows.splice(index(dragged), 1));
    dragged = null;
    render();
  });

  render();
  list.focus();
}
