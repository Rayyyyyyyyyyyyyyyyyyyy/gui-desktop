// Shared UI components: popup menu, dialog, tool-window tabs and banners.
import { $, esc, run, app, ctx } from './core.ts';
import { resolve, MENUS } from './menu.ts';
import type { MenuId, MenuExtras, Resolved, ResolvedItem } from './menu.ts';

/** A radio choice in a dialog. */
export interface DialogOption { value: string; label: string; hint: string }
/** A dialog field: text and textarea take a string value, checkbox a boolean, radio one option's value. */
export interface DialogField { name: string; type: 'text' | 'textarea' | 'checkbox' | 'radio'; label?: string; options?: DialogOption[]; value: string | boolean }
export interface DialogOpts { title: string; message?: string; fields?: DialogField[]; ok?: string }
export type ToolWindow = 'commit' | 'git';
/** `app.addTab` options. render(panel) runs each time the tab is shown. */
export interface TabOptions { id: string; title: string; closable?: boolean; render?(panel: HTMLElement): unknown }

// ---------- popup menu (WebStorm dark popup) ----------

const menus: { el: HTMLElement; items: Resolved[]; active: number }[] = []; // open levels, root first: { el, items, active }

export function closeMenus(depth = 0) {
  for (const m of menus.splice(depth)) m.el.remove();
}

// items come from resolve(). altX is where the menu's right edge goes when it would overflow the right side.
export function openMenu(items: Resolved[], x: number, y: number, depth = 0, altX = x) {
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
  // A mouse event on the menu targets one of its elements.
  el.addEventListener('mousemove', (e) => {
    const row = (e.target as Element).closest<HTMLElement>('.mi:not(.disabled)');
    if (row && Number(row.dataset.i) !== menus[depth]?.active) highlight(depth, Number(row.dataset.i), true);
  });
  el.addEventListener('click', (e) => { const row = (e.target as Element).closest<HTMLElement>('.mi'); if (row) choose(depth, Number(row.dataset.i)); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// Opens MENUS[menuId] with every contribution, for the ctx core builds plus extra.
export function openMenuById<M extends MenuId>(menuId: M, extra: MenuExtras[M], x: number, y: number) {
  if (!MENUS[menuId]) throw new Error(`unknown menu: ${menuId}`);
  openMenu(resolve(MENUS[menuId], ctx(extra)), x, y);
}

function highlight(depth: number, i: number, openSub: boolean) {
  const m = menus[depth];
  closeMenus(depth + 1);
  m.active = i;
  for (const r of m.el.querySelectorAll<HTMLElement>('.mi')) r.classList.toggle('active', Number(r.dataset.i) === i);
  const it = m.items[i];
  if (openSub && it !== '-' && it.items) {
    const r = m.el.querySelector(`[data-i="${i}"]`)!.getBoundingClientRect();
    openMenu(it.items, r.right, r.top - 4, depth + 1, r.left);
  }
}

// Move the highlight to the next enabled item in direction dir.
export function step(depth: number, dir: number) {
  const m = menus[depth], n = m.items.length;
  let i = m.active < 0 ? (dir > 0 ? -1 : 0) : m.active;
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    if (m.items[i] !== '-' && (m.items[i] as ResolvedItem).enabled) return highlight(depth, i, false); // not '-', checked first
  }
}

function choose(depth: number, i: number) {
  const it = menus[depth].items[i];
  if (it === '-' || !it?.enabled) return;
  if (it.items) { highlight(depth, i, true); step(depth + 1, 1); return; }
  closeMenus();
  $('branchPopup').hidden = true;
  run(it.run!)(); // a leaf without run reports its TypeError through run(), as before
}

// Capture phase: while a menu is open it owns the keyboard.
window.addEventListener('keydown', (e) => {
  if (!menus.length) return;
  e.preventDefault();
  e.stopPropagation();
  const d = menus.length - 1, m = menus[d];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') step(d, e.key === 'ArrowDown' ? 1 : -1);
  else if (e.key === 'Enter' || (e.key === 'ArrowRight' && (m.items[m.active] as ResolvedItem | undefined)?.items)) choose(d, m.active);
  else if (e.key === 'ArrowLeft' && d) closeMenus(d);
  else if (e.key === 'Escape') closeMenus(d);
}, true);
// The cast holds: a mousedown targets an element.
document.addEventListener('mousedown', (e) => { if (!(e.target as Element).closest('.ctxmenu')) closeMenus(); }, true);
window.addEventListener('blur', () => closeMenus());

// ---------- dialog (Electron has no prompt()) ----------

// fields: [{ name, type: 'text'|'textarea'|'checkbox'|'radio', label?, options?: [{ value, label, hint }], value }]. Resolves to values or null.
// T names the fields' value types, as the caller declared them in fields.
export function dialog<T extends Record<string, string | boolean> = Record<string, string | boolean>>({ title, message = '', fields = [], ok = 'OK' }: DialogOpts): Promise<T | null> {
  const field = (f: DialogField) => {
    const name = `name="${esc(f.name)}"`;
    if (f.type === 'checkbox') return `<label class="check"><input type="checkbox" ${name} ${f.value ? 'checked' : ''}>${esc(f.label)}</label>`;
    if (f.type === 'textarea') {
      const box = `<textarea ${name} rows="6" spellcheck="false" aria-label="${esc(f.label ?? f.name)}">${esc(f.value)}</textarea>`;
      return f.label ? `<label>${esc(f.label)}${box}</label>` : box;
    }
    if (f.type === 'radio') {
      return `<fieldset>${f.label ? `<legend>${esc(f.label)}</legend>` : ''}${f.options!.map((o) => `<label class="check"><input type="radio" ${name} value="${esc(o.value)}" ${o.value === f.value ? 'checked' : ''}><span><b>${esc(o.label)}</b><br><span class="dim">${esc(o.hint)}</span></span></label>`).join('')}</fieldset>`;
    }
    return `<label>${esc(f.label)}<input ${name} value="${esc(f.value)}" autocomplete="off" spellcheck="false"></label>`;
  };
  const overlay = document.createElement('div');
  overlay.className = 'modal';
  overlay.innerHTML = `<form class="dialog" role="dialog" aria-label="${esc(title)}"><div class="title">${esc(title)}</div>` +
    (message ? `<pre class="msg">${esc(message)}</pre>` : '') + fields.map(field).join('') +
    `<div class="buttons"><button type="button" data-cancel>Cancel</button><button class="primary">${esc(ok)}</button></div></form>`;
  document.body.append(overlay);
  const form = overlay.firstChild as HTMLFormElement; // the <form> written above
  return new Promise((resolve) => {
    const done = (v: T | null) => { overlay.remove(); resolve(v); };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      // Each field rendered one control named f.name; the caller's T names its value types.
      const el = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
      done(Object.fromEntries(fields.map((f) => [f.name, f.type === 'checkbox' ? el(f.name).checked : el(f.name).value])) as T);
    });
    form.querySelector('[data-cancel]')!.addEventListener('click', () => done(null));
    form.addEventListener('keydown', (e) => {
      e.stopPropagation(); // app shortcuts stay out of the dialog
      if (e.key === 'Escape') done(null);
      // The cast holds: a key event targets an element.
      else if (e.key === 'Enter' && ((e.target as Element).tagName !== 'TEXTAREA' || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
    });
    (form.querySelector<HTMLElement>('input:not([type=checkbox]):not([type=radio]), textarea, input:checked') ?? form.querySelector<HTMLElement>('.primary')!).focus();
  });
}

// ---------- tool-window tabs ----------

// Tool windows: 'commit' (left) and 'git' (bottom). Each holds a .tabs bar and one .tabpanel per tab.
const renders = new WeakMap<HTMLElement, (panel: HTMLElement) => unknown>(); // panel -> render(el), run each time the tab is shown
function toolWindow(w: string) {
  const el = document.querySelector<HTMLElement>(`[data-window="${w}"]`);
  if (!el) throw new Error(`unknown tool window: ${w}`);
  return el;
}
const partsOf = (win: HTMLElement, id: string) => [[...win.querySelectorAll<HTMLElement>('.tabs .tab')].find((t) => t.dataset.tab === id), [...win.querySelectorAll<HTMLElement>(':scope > .tabpanel')].find((p) => p.dataset.tab === id)];

// Adds a tab (hidden until shown) and returns its panel. An existing tab with the same id is replaced.
export function addTab(w: ToolWindow, { id, title, closable = false, render }: TabOptions) {
  const win = toolWindow(w);
  for (const el of partsOf(win, id)) el?.remove();
  const tab = document.createElement('div');
  tab.className = 'tab';
  tab.dataset.tab = id;
  tab.innerHTML = `<button role="tab" aria-selected="false">${esc(title)}</button>` + (closable ? `<button class="close" aria-label="Close ${esc(title)}">×</button>` : '');
  const panel = document.createElement('div');
  panel.className = 'tabpanel';
  panel.dataset.tab = id;
  panel.hidden = true;
  if (render) renders.set(panel, render);
  win.querySelector('.tabs')!.append(tab);
  win.append(panel);
  return panel;
}

export function showTab(w: ToolWindow, id: string) {
  const win = toolWindow(w), [, panel] = partsOf(win, id);
  if (!panel) throw new Error(`no tab ${id} in ${w}`);
  win.hidden = false;
  // A tab's first child is its <button>.
  for (const t of win.querySelectorAll<HTMLElement>('.tabs .tab')) (t.firstChild as Element).setAttribute('aria-selected', String(t.dataset.tab === id));
  for (const p of win.querySelectorAll<HTMLElement>(':scope > .tabpanel')) p.hidden = p !== panel;
  if (renders.has(panel)) run(renders.get(panel)!)(panel);
}

export function closeTab(w: ToolWindow, id: string) {
  const win = toolWindow(w), [tab, panel] = partsOf(win, id);
  tab?.remove();
  panel?.remove();
  if (panel && !panel.hidden) showTab(w, win.querySelector<HTMLElement>('.tabs .tab')!.dataset.tab!);
}

// The casts hold: a click targets an element, and a tab sits in a tool window whose data-window is commit or git.
document.addEventListener('click', (e) => {
  const tab = (e.target as Element).closest<HTMLElement>('.tabs .tab');
  if (!tab) return;
  const w = tab.closest<HTMLElement>('[data-window]')!.dataset.window as ToolWindow;
  if ((e.target as Element).closest('.close')) closeTab(w, tab.dataset.tab!);
  else showTab(w, tab.dataset.tab!);
});

// ---------- banners ----------

// One strip per id under the toolbar; html null removes it. The html is trusted: esc() any repo data. Returns the strip to wire its buttons.
export function banner(id: string, html: string | null) {
  let el = [...$('banners').children as HTMLCollectionOf<HTMLElement>].find((b) => b.dataset.id === id); // banners holds only divs
  if (html == null) { el?.remove(); return null; }
  if (!el) {
    el = Object.assign(document.createElement('div'), { className: 'banner' });
    el.dataset.id = id;
    $('banners').append(el);
  }
  el.innerHTML = html;
  return el;
}

Object.assign(app, { dialog, openMenu, openMenuById, closeMenus, addTab, showTab, closeTab, banner });
