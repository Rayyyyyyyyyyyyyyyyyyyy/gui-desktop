// File history: Show History (Changes and Git menus) and History Up to Here (changes browser) open a closable History tab in the Git tool window.
import type { App } from '../../public/core.ts';
import type { FileDiff } from '../../git.ts';
import type { MenuCtx } from '../../public/menu.ts';
import type { HistoryRow } from './server.ts';

interface HistoryTab { panel: HTMLElement; path: string; hash?: string; rows: HistoryRow[]; selected: string | null }

export function install(app: App) {
  const tabs = new Map<string, HistoryTab>(); // tab id -> { panel, path, hash, rows, selected }
  const list = (t: HistoryTab) => app.api<HistoryRow[]>('fileHistoryList', { path: t.path, hash: t.hash });
  const date = (s: number) => new Date(s * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

  function draw(t: HistoryTab) {
    const { panel, rows } = t;
    if (!rows.length) { panel.innerHTML = `<div class="pad dim">No history for ${app.esc(t.path)}</div>`; return; }
    if (!rows.some((r) => r.hash === t.selected)) t.selected = rows[0].hash;
    panel.innerHTML = `<div class="history"><div class="history-list">${rows.map((r) =>
      `<div class="history-row" data-hash="${app.esc(r.hash)}"><span class="dim">${app.esc(r.hash.slice(0, 8))}</span> <span class="history-subject">${app.esc(r.subject)}</span> <span class="dim">${app.esc(r.author)} · ${app.esc(date(r.time))}</span></div>`).join('')}</div><div class="history-diff"></div></div>`;
    return select(t, t.selected!); // set just above if no row had it
  }

  async function select(t: HistoryTab, hash: string) {
    t.selected = hash;
    for (const el of t.panel.querySelectorAll<HTMLElement>('.history-row')) el.classList.toggle('selected', el.dataset.hash === hash);
    const row = t.rows.find((r) => r.hash === hash)!, diff = await app.api<FileDiff>('commitDiff', { hash, path: row.path }); // hash is a row's
    const el = t.panel.querySelector<HTMLElement>('.history-diff');
    if (t.selected === hash && el) app.renderDiff(el, diff); // a later click may have won the race
  }

  async function openHistory(path: string, hash?: string) {
    const id = hash ? `history:${path}@${hash}` : `history:${path}`;
    if (!tabs.get(id)?.panel.isConnected) {
      // rows and panel are set below, before the tab is drawn or stored.
      const t = { path, hash, rows: null, selected: null } as unknown as HistoryTab;
      t.rows = await list(t); // a bad path or hash fails here, before any tab exists
      t.panel = app.addTab('git', { id, title: `History: ${path.split('/').pop()}`, closable: true, render: () => draw(t) });
      const rowOf = (e: Event) => t.rows.find((r) => r.hash === (e.target as Element).closest<HTMLElement>('.history-row')?.dataset.hash);
      t.panel.onclick = app.run(async (e: MouseEvent) => { const row = rowOf(e); if (row) await select(t, row.hash); });
      t.panel.oncontextmenu = app.run(async (e: MouseEvent) => {
        const row = rowOf(e);
        if (!row) return;
        e.preventDefault();
        await select(t, row.hash);
        app.openMenuById('changesBrowser', { commit: row, files: [{ path: row.path, kind: row.kind }], showFile: () => select(t, row.hash) }, e.clientX, e.clientY);
      });
      tabs.set(id, t);
    }
    app.showTab('git', id);
  }

  app.onRefresh(() => Promise.all([...tabs].map(async ([id, t]) => {
    if (!t.panel.isConnected) return tabs.delete(id);
    t.rows = await list(t);
    if (!t.panel.hidden) await draw(t);
  })));

  const oneFile = (ctx: MenuCtx<'change' | 'changesBrowser'>) => ctx.files?.length === 1;
  app.contribute('change', [
    { label: 'Show History', enabled: (ctx) => oneFile(ctx) && ctx.files[0].kind !== '?', run: (ctx) => openHistory(ctx.files[0].path) },
    '-',
  ], { anchor: 'before', relativeTo: 'Refresh' });
  app.contribute('main', ['-', { label: 'Show History', run: async () => {
    const v = await app.dialog<{ path: string }>({ title: 'Show History', fields: [{ name: 'path', type: 'text', label: 'File path:', value: '' }], ok: 'Show' });
    if (v) await openHistory(v.path); // the server's relPath is the only check
  } }]);
  app.contribute('changesBrowser', [{ label: 'History Up to Here', enabled: (ctx) => !!ctx.commit && oneFile(ctx), run: (ctx) => openHistory(ctx.files[0].path, ctx.commit!.hash) }]); // enabled checks ctx.commit
}
