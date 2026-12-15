// Compare branches: Compare with '<current>' opens a tab with the commits only on each side and the files between the tips.
// Show Diff with Working Tree and Git ▸ Compare with Branch or Tag… list the files between a ref and the working tree.
import type { App } from '../../public/core.ts';
import type { Change, Commit, FileDiff } from '../../git.ts';

interface BranchCompare { branch: string; current: string; only: Commit[]; missing: Commit[]; files: Change[] }
interface CompareTab { panel: HTMLElement; branch: string; current: string; data: BranchCompare; selected: string | null }

export function install(app: App) {
  const tabs = new Map<string, CompareTab>(); // tab id -> { panel, branch, current, data, selected }

  // BranchCompare: `only` is in branch but not in current, `missing` the reverse; `files` goes from current to branch.
  async function load(branch: string, current: string): Promise<BranchCompare> {
    const [only, missing, files] = await Promise.all([
      app.api<Commit[]>('compareBranchesCommits', { from: current, to: branch }),
      app.api<Commit[]>('compareBranchesCommits', { from: branch, to: current }),
      app.api<Change[]>('compareBranchesFiles', { from: current, to: branch }),
    ]);
    return { branch, current, only, missing, files };
  }

  const head = (text: string) => `<div class="cmpbr-head">${app.esc(text)}</div>`;
  const empty = (text: string) => `<div class="cmpbr-empty dim">${app.esc(text)}</div>`;
  const commits = (title: string, rows: Commit[], none: string) => head(title) + (rows.map((c) =>
    `<div class="cmpbr-commit"><span class="dim">${app.esc(c.hash.slice(0, 8))}</span> <span class="cmpbr-subject">${app.esc(c.subject)}</span> <span class="dim">${app.esc(c.author)}</span></div>`).join('') || empty(none));

  function draw(t: CompareTab) {
    const { branch, current, only, missing, files } = t.data;
    t.panel.innerHTML = `<div class="cmpbr"><div class="cmpbr-list">${
      commits(`Commits that exist in ${branch} but don't exist in ${current}`, only, `${current} contains all commits from ${branch}`)}${
      commits(`Commits that exist in ${current} but don't exist in ${branch}`, missing, `${branch} contains all commits from ${current}`)}${
      head('Files')}${files.map((f) => `<div class="cmpbr-file k-${app.esc(f.kind)}" data-path="${app.esc(f.path)}" title="${app.esc(f.path)}">${app.esc(f.path)}</div>`).join('') || empty('No changes')
    }</div><div class="cmpbr-diff"></div></div>`;
    if (files.some((f) => f.path === t.selected)) return select(t, t.selected!); // a file has that path
  }

  // The diff has current on the left and branch on the right.
  async function select(t: CompareTab, path: string) {
    t.selected = path;
    for (const el of t.panel.querySelectorAll<HTMLElement>('.cmpbr-file')) el.classList.toggle('selected', el.dataset.path === path);
    const diff = await app.api<FileDiff>('compareBranchesDiff', { from: t.current, to: t.branch, path });
    const el = t.panel.querySelector<HTMLElement>('.cmpbr-diff');
    if (t.selected === path && el) app.renderDiff(el, diff); // a later click may have won the race
  }

  async function openCompare(branch: string, current: string) {
    const id = `compare:${branch}:${current}`;
    if (!tabs.get(id)?.panel.isConnected) {
      // panel is set below, before the tab is drawn or stored.
      const t = { branch, current, data: await load(branch, current), selected: null } as CompareTab;
      t.panel = app.addTab('git', { id, title: `Compare: ${branch} and ${current}`, closable: true, render: () => draw(t) });
      t.panel.onclick = app.run(async (e: MouseEvent) => {
        const row = (e.target as Element).closest<HTMLElement>('.cmpbr-file');
        if (row) await select(t, row.dataset.path!);
      });
      tabs.set(id, t);
    }
    app.showTab('git', id);
  }

  // A failed reload (a deleted branch) shows the error and keeps the last content.
  app.onRefresh(() => Promise.all([...tabs].map(async ([id, t]) => {
    if (!t.panel.isConnected) return tabs.delete(id);
    try { t.data = await load(t.branch, t.current); } catch (e) { return app.showError(e); }
    if (!t.panel.hidden) await draw(t);
  })));

  // The ref's version is on the left and the working tree on the right.
  async function compareWithLocal(ref: string) {
    const files = await app.api<Change[]>('compareBranchesFiles', { from: ref });
    app.showChanges({ title: `Compare ${ref} with Local`, files, diffFor: (f) => app.api<FileDiff>('compareBranchesDiff', { from: ref, path: f.path }) });
  }

  app.contribute('branch', [
    { label: (ctx) => `Compare with '${ctx.current}'`, visible: (ctx) => !!ctx.current && ctx.branch.name !== ctx.current, run: (ctx) => openCompare(ctx.branch.name, ctx.current) },
    { label: 'Show Diff with Working Tree', visible: (ctx) => ctx.branch.name !== ctx.current, run: (ctx) => compareWithLocal(ctx.branch.name) },
    '-',
  ], { anchor: 'before', relativeTo: 'Update' });
  app.contribute('main', ['-', { label: 'Compare with Branch or Tag…', run: async () => {
    const v = await app.dialog<{ ref: string }>({ title: 'Compare with Branch or Tag', fields: [{ name: 'ref', type: 'text', label: 'Branch or tag:', value: '' }], ok: 'Compare' });
    if (v) await compareWithLocal(v.ref); // the server's ctx.ref is the only check
  } }]);
}
