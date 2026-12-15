// Git Remotes dialog (list with Add / Edit / Remove) and the Clone Repository dialog.
import type { App } from '../../../public/core.ts';

// Git Remotes needs a list with three buttons, which app.dialog cannot hold, so it is its own modal. Add, Edit and the Remove confirm stack app.dialog on top.
export function manageRemotes(app: App) {
  const overlay = document.createElement('div');
  overlay.className = 'modal remotes-dialog';
  overlay.innerHTML = '<div class="dialog" role="dialog" aria-label="Git Remotes"><div class="title">Git Remotes</div><div class="remotes-list" role="listbox" aria-label="Remotes"></div>'
    + '<div class="buttons"><button type="button" data-act="add">Add</button><button type="button" data-act="edit">Edit</button><button type="button" data-act="remove">Remove</button>'
    + '<span class="remotes-gap"></span><button type="button" class="primary" data-act="close">Close</button></div></div>';
  document.body.append(overlay);
  const list = overlay.querySelector('.remotes-list')!;
  let selected: string | null = null;

  function render() {
    const { remotes } = app.state;
    if (!remotes.some((r) => r.name === selected)) selected = remotes[0]?.name ?? null;
    list.innerHTML = remotes.length ? remotes.map((r) => `<div class="remotes-row${r.name === selected ? ' selected' : ''}" role="option" aria-selected="${r.name === selected}" data-name="${app.esc(r.name)}">`
      + `<span class="remotes-name">${app.esc(r.name)}</span><span class="remotes-url dim">${app.esc(r.url)}</span></div>`).join('') : '<div class="pad dim">No remotes</div>';
    for (const b of overlay.querySelectorAll<HTMLButtonElement>('[data-act=edit], [data-act=remove]')) b.disabled = !selected;
  }
  // Every change refreshes, even a failed one, and the list follows app.state.remotes.
  const change = async (op: string, body: Record<string, unknown>) => { try { await app.api(op, body); } finally { await app.refresh(); render(); } };
  const close = () => overlay.remove();

  const actions = {
    async add() {
      const v = await app.dialog<{ name: string; url: string }>({ title: 'Add Remote', ok: 'OK', fields: [
        { name: 'name', type: 'text', label: 'Name:', value: app.state.remotes.length ? '' : 'origin' },
        { name: 'url', type: 'text', label: 'URL:', value: '' },
      ] });
      if (v) await change('remotesAdd', { name: v.name.trim(), url: v.url.trim() });
    },
    async edit() {
      const r = app.state.remotes.find((x) => x.name === selected);
      const v = r && await app.dialog<{ url: string }>({ title: 'Edit Remote', message: `Name: ${r.name}`, fields: [{ name: 'url', type: 'text', label: 'URL:', value: r.url }] });
      if (v) await change('remotesSetUrl', { name: r.name, url: v.url.trim() });
    },
    async remove() {
      const name = selected;
      if (name && await app.dialog({ title: 'Remove Remote', message: `Remove remote ${name}?`, ok: 'Remove' })) await change('remotesRemove', { name });
    },
    close,
  };
  overlay.addEventListener('click', app.run(async (e: MouseEvent) => {
    const row = (e.target as Element).closest<HTMLElement>('.remotes-row');
    if (row) { selected = row.dataset.name!; render(); } // every row has data-name
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act) await actions[act as keyof typeof actions](); // the buttons' data-act values are the keys of actions
  }));
  overlay.addEventListener('dblclick', app.run(async (e: MouseEvent) => { if ((e.target as Element).closest('.remotes-row')) await actions.edit(); }));
  overlay.addEventListener('keydown', (e) => {
    e.stopPropagation(); // app shortcuts stay out of the dialog
    if (e.key === 'Escape') close();
  });
  render();
  overlay.querySelector<HTMLElement>('.primary')!.focus();
}

// '/a/b/r.git/' -> 'r', '/a/r/.git' -> 'r', 'git@host:team/r.git' -> 'r'.
export const repoName = (url: string) => url.trim().replace(/[/\\]+$/, '').replace(/[/\\]\.git$/, '').split(/[/\\:]/).pop()!.replace(/\.git$/, ''); // split returns at least one part

// The directory field starts at the current repo's parent with a trailing '/'; a directory left ending in '/' gets the URL's repo name appended.
// shortcut: app.dialog cannot update one field from another, so the name is appended on OK instead of live; switch once dialogs get change hooks.
export async function cloneRepo(app: App) {
  const parent = app.repo!.replace(/\/[^/]+\/?$/, ''); // features install only with a repo open
  const v = await app.dialog<{ url: string; dir: string }>({ title: 'Clone Repository', ok: 'Clone', fields: [
    { name: 'url', type: 'text', label: 'URL:', value: '' },
    { name: 'dir', type: 'text', label: 'Directory:', value: `${parent}/` },
  ] });
  if (!v) return;
  const url = v.url.trim(), dir = v.dir.trim();
  const { dir: cloned } = await app.api<{ dir: string }>('remotesClone', { url, dir: dir.endsWith('/') ? dir + repoName(url) : dir });
  app.openRepo(cloned);
}
