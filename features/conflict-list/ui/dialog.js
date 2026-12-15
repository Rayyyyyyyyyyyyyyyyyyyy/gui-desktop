// The Conflicts modal: Name / Yours / Theirs with multi-select, Accept Yours, Accept Theirs, Merge… and Close.
// Feature-owned because app.dialog has no table with row selection.
export async function openConflicts(app, mergeable) {
  const overlay = document.createElement('div');
  overlay.className = 'modal';
  overlay.innerHTML = `<div class="dialog conflict-dialog" role="dialog" aria-label="Conflicts" tabindex="-1"><div class="title">Conflicts</div>
    <div class="conflict-rows"><table class="conflict-table"><thead><tr><th>Name</th><th>Yours</th><th>Theirs</th></tr></thead><tbody></tbody></table></div>
    <div class="buttons"><button data-side="yours">Accept Yours</button><button data-side="theirs">Accept Theirs</button><button data-merge>Merge…</button><button data-close>Close</button></div></div>`;
  const box = overlay.firstChild, tbody = overlay.querySelector('tbody');
  const [yours, theirs, merge] = overlay.querySelectorAll('[data-side], [data-merge]');
  let rows = [], selected = new Set(), anchor;

  const close = () => overlay.remove();
  function render() {
    tbody.innerHTML = rows.map((r) => `<tr class="conflict-row${selected.has(r.path) ? ' selected' : ''}" data-path="${app.esc(r.path)}">` +
      `<td>${app.esc(r.path)}</td><td>${r.yours}</td><td>${r.theirs}</td></tr>`).join('');
    yours.disabled = theirs.disabled = !selected.size;
    merge.disabled = !(selected.size === 1 && mergeable(rows.find((r) => selected.has(r.path))));
  }
  async function load() {
    rows = await app.api('conflictList');
    if (!rows.length) return close();
    selected = new Set(rows.map((r) => r.path).filter((p) => selected.has(p)));
    if (!selected.size) selected.add((anchor = rows[0].path));
    render();
  }
  // Each action refreshes the app and reloads the table even when it fails, because it may have changed the repo.
  const act = (fn) => app.run(async () => { try { await fn([...selected]); } finally { await app.refresh(); if (overlay.isConnected) await load(); } });

  tbody.addEventListener('click', (e) => {
    const p = e.target.closest('[data-path]')?.dataset.path;
    if (!p) return;
    const order = rows.map((r) => r.path);
    if (e.shiftKey && order.includes(anchor)) {
      const [a, b] = [order.indexOf(anchor), order.indexOf(p)].sort((x, y) => x - y);
      if (!e.metaKey) selected.clear();
      for (const k of order.slice(a, b + 1)) selected.add(k);
    } else {
      if (e.metaKey) selected.has(p) ? selected.delete(p) : selected.add(p);
      else selected = new Set([p]);
      anchor = p;
    }
    render();
  });
  for (const b of [yours, theirs]) b.addEventListener('click', act((paths) => app.api('conflictAccept', { paths, side: b.dataset.side })));
  merge.addEventListener('click', act(([p]) => app.use('merge.tool')(p)));
  overlay.querySelector('[data-close]').addEventListener('click', close);
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // app shortcuts stay out of the dialog
    if (e.key === 'Escape') close();
  });

  document.body.append(overlay);
  await load();
  box.focus();
}
