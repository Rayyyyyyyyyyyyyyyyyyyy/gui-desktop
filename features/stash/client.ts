// Stash: Git ▸ Uncommitted Changes ▸ (Show Git Stash, Stash Changes…, Unstash Changes…) and the Stash tab in the Commit tool window.
import type { Change, FileDiff } from '../../git.ts';
import type { App } from '../../public/core.ts';
import type { MenuItem } from '../../public/menu.ts';
import type { Stash } from './server.ts';

export function install(app: App) {
  // Every action refreshes, even a failed one: a conflicting pop still changed the repo.
  const act = async (op: string, body?: Record<string, unknown>) => { try { return await app.api(op, body); } finally { await app.refresh(); } };
  const branchLine = () => `Current branch: ${app.state.currentBranch}`;

  async function stashChanges() {
    const v = await app.dialog<{ message: string; keepIndex: boolean }>({ title: 'Stash', message: branchLine(), ok: 'Create Stash', fields: [
      { name: 'message', type: 'text', label: 'Message:', value: '' },
      { name: 'keepIndex', type: 'checkbox', label: 'Keep index', value: false },
    ] });
    if (v) await act('stashPush', v);
  }

  async function unstash(ref?: string) {
    const list = await app.api<Stash[]>('stashList');
    if (!list.length) throw new Error('There are no stashes');
    const v = await app.dialog<{ ref: string; pop: boolean; index: boolean; branch: string }>({ title: 'Unstash Changes', message: branchLine(), ok: 'Apply Stash', fields: [
      { name: 'ref', type: 'radio', label: 'Stashes:', options: list.map((s) => ({ value: s.ref, label: s.ref, hint: s.message })), value: ref ?? list[0].ref },
      { name: 'pop', type: 'checkbox', label: 'Pop stash', value: false },
      { name: 'index', type: 'checkbox', label: 'Reinstate index', value: false },
      { name: 'branch', type: 'text', label: 'As new branch:', value: '' },
    ] });
    if (v) await act('stashUnstash', { ...v, branch: v.branch.trim() });
  }

  async function drop({ ref, message }: Stash) {
    if (await app.dialog({ title: `Remove Stash ${ref}?`, message: `Do you want to remove ${ref}?\n${message}` })) await act('stashDrop', { ref });
  }
  async function clear() {
    if (await app.dialog({ title: 'Remove All Stashes?', message: 'Remove all stashes? This cannot be undone.' })) await act('stashClear');
  }

  // WebStorm's Stash tab menu, in its order.
  const STASH_MENU: MenuItem<{ stash: Stash }>[] = [
    { label: 'Pop', run: (ctx) => act('stashUnstash', { ref: ctx.stash.ref, pop: true }) },
    { label: 'Apply', run: (ctx) => act('stashUnstash', { ref: ctx.stash.ref }) },
    { label: 'Unstash…', run: (ctx) => unstash(ctx.stash.ref) },
    { label: 'Drop', keys: '⌫', run: (ctx) => drop(ctx.stash) },
    { label: 'Clear', run: clear },
  ];

  let stashes: Stash[] = [], selected: string | null | undefined = null; // selected is a hash: stash@{n} shifts after a drop
  const stashOf = (row: HTMLElement | null) => stashes.find((s) => s.ref === row?.dataset.ref);
  const date = (t: number) => new Date(t * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
  async function render(el: HTMLElement) {
    stashes = await app.api<Stash[]>('stashList');
    el.innerHTML = stashes.length ? `<div class="stash-list" tabindex="0">${stashes.map((s) =>
      `<div class="stash-row${s.hash === selected ? ' selected' : ''}" data-ref="${app.esc(s.ref)}"><span class="stash-msg">${app.esc(s.message)}</span> <span class="dim">${app.esc(s.branch)} · ${app.esc(date(s.time))}</span></div>`).join('')}</div>`
      : '<div class="pad dim">No stashes</div>';
  }
  function select(row: HTMLElement) {
    selected = stashOf(row)?.hash;
    for (const r of row.parentElement!.children) r.classList.toggle('selected', r === row);
  }

  const panel = app.addTab('commit', { id: 'stash', title: 'Stash', render });
  panel.addEventListener('click', app.run(async (e: MouseEvent) => {
    const row = (e.target as Element).closest<HTMLElement>('.stash-row');
    if (!row) return;
    select(row);
    const { ref } = row.dataset; // every row has data-ref
    app.showChanges({ title: ref!, files: await app.api<Change[]>('stashFiles', { ref }), diffFor: (f) => app.api<FileDiff>('stashDiff', { ref, path: f.path }) });
  }));
  panel.addEventListener('contextmenu', (e) => {
    const row = (e.target as Element).closest<HTMLElement>('.stash-row');
    if (!row) return;
    e.preventDefault();
    select(row);
    app.openMenu(app.resolve(STASH_MENU, { stash: stashOf(row)! }), e.clientX, e.clientY); // the row was rendered from stashes
  });
  // bindKey has no stash scope, so ⌫ listens on the list itself.
  panel.addEventListener('keydown', app.run(async (e: KeyboardEvent) => {
    const stash = stashOf(panel.querySelector<HTMLElement>('.stash-row.selected'));
    if (e.code !== 'Backspace' || !(e.target as Element).closest('.stash-list') || !stash) return;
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
