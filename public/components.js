// Shared UI components: the popup menu and the dialog.
import { $, esc, run, app } from './core.js';

// ---------- popup menu (WebStorm dark popup) ----------

const menus = []; // open levels, root first: { el, items, active }

export function closeMenus(depth = 0) {
  for (const m of menus.splice(depth)) m.el.remove();
}

// items come from resolve(). altX is where the menu's right edge goes when it would overflow the right side.
export function openMenu(items, x, y, depth = 0, altX = x) {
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
export function step(depth, dir) {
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
export function dialog({ title, message = '', fields = [], ok = 'OK' }) {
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

Object.assign(app, { dialog });
