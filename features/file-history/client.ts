// File history: Show History (Changes and Git menus) and History Up to Here (changes browser) open a closable History tab in the Git tool window.
export function install(app) {
  const tabs = new Map(); // tab id -> { panel, path, hash, rows, selected }
  const list = (t) => app.api('fileHistoryList', { path: t.path, hash: t.hash });
  const date = (s) => new Date(s * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

  function draw(t) {
    const { panel, rows } = t;
    if (!rows.length) { panel.innerHTML = `<div class="pad dim">No history for ${app.esc(t.path)}</div>`; return; }
    if (!rows.some((r) => r.hash === t.selected)) t.selected = rows[0].hash;
    panel.innerHTML = `<div class="history"><div class="history-list">${rows.map((r) =>
      `<div class="history-row" data-hash="${app.esc(r.hash)}"><span class="dim">${app.esc(r.hash.slice(0, 8))}</span> <span class="history-subject">${app.esc(r.subject)}</span> <span class="dim">${app.esc(r.author)} · ${app.esc(date(r.time))}</span></div>`).join('')}</div><div class="history-diff"></div></div>`;
    return select(t, t.selected);
  }

  async function select(t, hash) {
    t.selected = hash;
    for (const el of t.panel.querySelectorAll('.history-row')) el.classList.toggle('selected', el.dataset.hash === hash);
    const row = t.rows.find((r) => r.hash === hash), diff = await app.api('commitDiff', { hash, path: row.path });
    const el = t.panel.querySelector('.history-diff');
    if (t.selected === hash && el) app.renderDiff(el, diff); // a later click may have won the race
  }

  async function openHistory(path, hash) {
    const id = hash ? `history:${path}@${hash}` : `history:${path}`;
    if (!tabs.get(id)?.panel.isConnected) {
      const t = { path, hash, rows: null, selected: null };
      t.rows = await list(t); // a bad path or hash fails here, before any tab exists
      t.panel = app.addTab('git', { id, title: `History: ${path.split('/').pop()}`, closable: true, render: () => draw(t) });
      const rowOf = (e) => t.rows.find((r) => r.hash === e.target.closest('.history-row')?.dataset.hash);
      t.panel.onclick = app.run(async (e) => { const row = rowOf(e); if (row) await select(t, row.hash); });
      t.panel.oncontextmenu = app.run(async (e) => {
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

  const oneFile = (ctx) => ctx.files?.length === 1;
  app.contribute('change', [
    { label: 'Show History', enabled: (ctx) => oneFile(ctx) && ctx.files[0].kind !== '?', run: (ctx) => openHistory(ctx.files[0].path) },
    '-',
  ], { anchor: 'before', relativeTo: 'Refresh' });
  app.contribute('main', ['-', { label: 'Show History', run: async () => {
    const v = await app.dialog({ title: 'Show History', fields: [{ name: 'path', type: 'text', label: 'File path:', value: '' }], ok: 'Show' });
    if (v) await openHistory(v.path); // the server's relPath is the only check
  } }]);
  app.contribute('changesBrowser', [{ label: 'History Up to Here', enabled: oneFile, run: (ctx) => openHistory(ctx.files[0].path, ctx.commit.hash) }]);
}
