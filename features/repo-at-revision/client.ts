// Repository at revision: Show Repository at Revision (log) opens a read-only tree of a commit, and Open Repository Version
// (changes browser) opens selected files as they were at that commit. Commits never change, so nothing reloads on refresh.
import { buildTree } from './ui/tree.ts';
import type { TreeNode } from './ui/tree.ts';
import type { App } from '../../public/core.ts';
import type { Change } from '../../git.ts';
import type { RepoFile, TreeEntry } from './server.ts';

const short = (h: string) => h.slice(0, 8);

export function install(app: App) {
  // file: { text, binary } from repoAtRevisionFile, or { submodule: object hash }.
  function renderFile(el: HTMLElement, file: RepoFile | { submodule: string }) {
    if ('submodule' in file) el.innerHTML = `<div class="pad dim">Submodule at ${app.esc(short(file.submodule))}</div>`;
    else if (file.binary) el.innerHTML = '<div class="pad dim">Binary file</div>';
    else {
      const lines = file.text.replace(/\n$/, '').split('\n');
      el.innerHTML = `<table class="repo-text">${lines.map((l: string, i: number) => `<tr><td class="repo-ln">${i + 1}</td><td>${app.esc(l)}</td></tr>`).join('')}</table>`;
    }
  }

  const nodeHtml = (n: TreeNode): string => n.children
    ? `<details class="repo-dir"><summary>${app.esc(n.name)}</summary>${n.children.map(nodeHtml).join('')}</details>`
    : `<div class="repo-file" data-path="${app.esc(n.path)}">${app.esc(n.name)}</div>`;

  const panels = new Map<string, HTMLElement>(); // tab id -> panel
  async function showRepository(hash: string) {
    const id = `repo:${hash}`;
    if (!panels.get(id)?.isConnected) {
      const entries = await app.api<TreeEntry[]>('repoAtRevisionTree', { hash }); // a failure opens no tab
      const byPath = new Map(entries.map((e) => [e.path, e]));
      const panel = app.addTab('git', { id, title: `Repository at ${short(hash)}`, closable: true });
      panel.innerHTML = `<div class="repo"><div class="repo-tree">${buildTree(entries).map(nodeHtml).join('')}</div><div class="repo-content"></div></div>`;
      const content = panel.querySelector<HTMLElement>('.repo-content')!;
      let selected: string | undefined;
      panel.onclick = app.run(async (e: MouseEvent) => {
        const row = (e.target as Element).closest<HTMLElement>('.repo-file');
        if (!row) return;
        panel.querySelector('.repo-file.selected')?.classList.remove('selected');
        row.classList.add('selected');
        const entry = byPath.get(row.dataset.path!)!; // each .repo-file row is drawn from an entry
        selected = entry.path;
        const file = entry.type === 'commit' ? { submodule: entry.object } : await app.api<RepoFile>('repoAtRevisionFile', { hash, path: entry.path });
        if (selected === entry.path) renderFile(content, file); // a later click may have won the race
      });
      panels.set(id, panel);
    }
    app.showTab('git', id);
  }

  async function openVersions(hash: string, files: Change[]) {
    let last: string | undefined;
    for (const { path } of files) {
      try {
        const file = await app.api<RepoFile>('repoAtRevisionFile', { hash, path });
        last = `rev:${hash}:${path}`;
        renderFile(app.addTab('git', { id: last, title: `${path.split('/').pop()} (${short(hash)})`, closable: true }), file);
      } catch (e) {
        app.showError(e); // no tab for this file; the others still open
      }
    }
    if (last) app.showTab('git', last);
  }

  app.contribute('commit', [{ label: 'Show Repository at Revision', run: (ctx) => showRepository(ctx.commit.hash) }], { anchor: 'after', relativeTo: 'Checkout' });
  // ctx.commit is undefined in a showChanges tab opened without one.
  app.contribute('changesBrowser', [{
    label: 'Open Repository Version',
    enabled: (ctx) => !!ctx.commit && ctx.files.length > 0 && ctx.files.every((f) => f.kind !== 'D'),
    run: (ctx) => openVersions(ctx.commit!.hash, ctx.files), // enabled checks ctx.commit
  }]);
}
