// Stash: Git ▸ Uncommitted Changes ▸ (Show Git Stash, Stash Changes…, Unstash Changes…) and the Stash tab in the Commit tool window.
export function install(app) {
  // Every action refreshes, even a failed one: a conflicting pop still changed the repo.
  const act = async (op, body) => { try { return await app.api(op, body); } finally { await app.refresh(); } };
  const branchLine = () => `Current branch: ${app.state.currentBranch}`;

  async function stashChanges() {
    const v = await app.dialog({ title: 'Stash', message: branchLine(), ok: 'Create Stash', fields: [
      { name: 'message', type: 'text', label: 'Message:', value: '' },
      { name: 'keepIndex', type: 'checkbox', label: 'Keep index', value: false },
    ] });
    if (v) await act('stashPush', v);
  }

  async function unstash(ref) {
    const list = await app.api('stashList');
    if (!list.length) throw new Error('There are no stashes');
    // shortcut: app.dialog does not render a radio field's label, so `Stashes:` also ends the message; drop it there once core renders the label.
    const v = await app.dialog({ title: 'Unstash Changes', message: `${branchLine()}\nStashes:`, ok: 'Apply Stash', fields: [
      { name: 'ref', type: 'radio', label: 'Stashes:', options: list.map((s) => ({ value: s.ref, label: s.ref, hint: s.message })), value: ref ?? list[0].ref },
      { name: 'pop', type: 'checkbox', label: 'Pop stash', value: false },
      { name: 'index', type: 'checkbox', label: 'Reinstate index', value: false },
      { name: 'branch', type: 'text', label: 'As new branch:', value: '' },
    ] });
    if (v) await act('stashUnstash', { ...v, branch: v.branch.trim() });
  }

  async function drop({ ref, message }) {
    if (await app.dialog({ title: `Remove Stash ${ref}?`, message: `Do you want to remove ${ref}?\n${message}` })) await act('stashDrop', { ref });
  }
  async function clear() {
    if (await app.dialog({ title: 'Remove All Stashes?', message: 'Remove all stashes? This cannot be undone.' })) await act('stashClear');
  }

  // WebStorm's Stash tab menu, in its order.
  const STASH_MENU = [
    { label: 'Pop', run: (ctx) => act('stashUnstash', { ref: ctx.stash.ref, pop: true }) },
    { label: 'Apply', run: (ctx) => act('stashUnstash', { ref: ctx.stash.ref }) },
    { label: 'Unstash…', run: (ctx) => unstash(ctx.stash.ref) },
    { label: 'Drop', keys: '⌫', run: (ctx) => drop(ctx.stash) },
    { label: 'Clear', run: clear },
  ];

  let stashes = [], selected = null; // selected is a hash: stash@{n} shifts after a drop
  const stashOf = (row) => stashes.find((s) => s.ref === row?.dataset.ref);
  const date = (t) => new Date(t * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
  async function render(el) {
    stashes = await app.api('stashList');
    el.innerHTML = stashes.length ? `<div class="stash-list" tabindex="0">${stashes.map((s) =>
      `<div class="stash-row${s.hash === selected ? ' selected' : ''}" data-ref="${app.esc(s.ref)}"><span class="stash-msg">${app.esc(s.message)}</span> <span class="dim">${app.esc(s.branch)} · ${app.esc(date(s.time))}</span></div>`).join('')}</div>`
      : '<div class="pad dim">No stashes</div>';
  }
  function select(row) {
    selected = stashOf(row)?.hash;
    for (const r of row.parentElement.children) r.classList.toggle('selected', r === row);
  }

  const panel = app.addTab('commit', { id: 'stash', title: 'Stash', render });
  panel.addEventListener('click', app.run(async (e) => {
    const row = e.target.closest('.stash-row');
    if (!row) return;
    select(row);
    const { ref } = row.dataset;
    app.showChanges({ title: ref, files: await app.api('stashFiles', { ref }), diffFor: (f) => app.api('stashDiff', { ref, path: f.path }) });
  }));
  panel.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.stash-row');
    if (!row) return;
    e.preventDefault();
    select(row);
    app.openMenu(app.resolve(STASH_MENU, { stash: stashOf(row) }), e.clientX, e.clientY);
  });
  // bindKey has no stash scope, so ⌫ listens on the list itself.
  panel.addEventListener('keydown', app.run(async (e) => {
    const stash = stashOf(panel.querySelector('.stash-row.selected'));
    if (e.code !== 'Backspace' || !e.target.closest('.stash-list') || !stash) return;
    e.preventDefault();
    await drop(stash);
  }));
  app.onRefresh(() => (panel.isConnected && !panel.hidden ? render(panel) : undefined));

  app.contribute('main', ['-', { label: 'Uncommitted Changes', items: [
    { label: 'Show Git Stash', run: () => app.showTab('commit', 'stash') },
    { label: 'Stash Changes…', run: stashChanges },
    { label: 'Unstash Changes…', run: () => unstash() },
  ] }], { anchor: 'after', relativeTo: 'New Tag…' });
}
