// Annotate: Changes ▸ Annotate (working tree) and the changes-browser Annotate (at a commit) open a closable
// Annotate tab in the Git tool window: a gutter of short hash, author and date per line, tinted by age.
import { ageBuckets } from './ui/age.ts';
import type { App } from '../../public/core.ts';
import type { CommitDetails } from '../../git.ts';
import type { MenuCtx } from '../../public/menu.ts';
import type { Blame } from './server.ts';

interface AnnotateTab { panel: HTMLElement; path: string; hash?: string; ann: Blame; error: string | null; details: Map<string, Promise<string>> }

const ZERO = '0'.repeat(40);

export function install(app: App) {
  const tabs = new Map<string, AnnotateTab>(); // tab id -> { panel, path, hash, ann, error, details: Map<hash, Promise<string>> }
  const load = (t: AnnotateTab) => app.api<Blame>('annotateFile', { path: t.path, hash: t.hash });
  const day = (s: number) => new Date(s * 1000).toLocaleDateString('sv-SE'); // sv-SE formats as YYYY-MM-DD

  function draw(t: AnnotateTab) {
    if (t.error) { t.panel.innerHTML = `<div class="pad dim">${app.esc(t.error)}</div>`; return; }
    const { lines, commits } = t.ann, age = ageBuckets(t.ann);
    // shortcut: one DOM row per line; virtualize the rows if very large files get slow.
    t.panel.innerHTML = `<table class="annotate">${lines.map(({ hash, text }, i) => {
      const c = commits[hash], gutter = hash === ZERO ? 'Not Committed Yet'
        : `<span class="annotate-hash">${app.esc(hash.slice(0, 8))}</span> ${app.esc(c.author)} ${day(c.time)}`;
      return `<tr class="annotate-line" data-age="${age[hash]}"><td class="annotate-gutter"${hash === ZERO ? '' : ` data-hash="${app.esc(hash)}"`}>${gutter}</td>` +
        `<td class="annotate-num">${i + 1}</td><td class="annotate-text">${app.esc(text)}</td></tr>`;
    }).join('')}</table>`;
  }

  async function tooltip(t: AnnotateTab, hash: string) {
    if (!t.details.has(hash)) {
      t.details.set(hash, app.api<CommitDetails>('commitDetails', { hash }).then((d) => `${d.hash}\n${d.author} ${new Date(d.time * 1000).toLocaleString()}\n\n${d.body}`));
      t.details.get(hash)!.catch(() => t.details.delete(hash)); // retry on the next hover; set just above
    }
    const title = (await t.details.get(hash))!; // set above if it was missing
    for (const el of t.panel.querySelectorAll<HTMLElement>(`.annotate-gutter[data-hash="${hash}"]`)) el.title = title;
  }

  async function openAnnotate(path: string, hash?: string) {
    const id = hash ? `annotate:${path}@${hash}` : `annotate:${path}`;
    if (!tabs.get(id)?.panel.isConnected) {
      // panel and ann are set below, before the tab is drawn or stored.
      const t = { path, hash, ann: null, error: null, details: new Map() } as unknown as AnnotateTab;
      t.ann = await load(t); // a git failure rejects here, before any tab exists
      const name = path.split('/').pop();
      t.panel = app.addTab('git', { id, title: hash ? `Annotate: ${name} (${hash.slice(0, 8)})` : `Annotate: ${name}`, closable: true, render: () => draw(t) });
      const gutterOf = (e: Event) => (e.target as Element).closest<HTMLElement>('.annotate-gutter[data-hash]');
      t.panel.onclick = app.run(async (e: MouseEvent) => {
        const h = gutterOf(e)?.dataset.hash;
        if (!h) return;
        if (!app.state.commits.some((c) => c.hash === h)) throw new Error(`commit ${h.slice(0, 8)} is not in the log`);
        app.showTab('git', 'log');
        await app.selectCommit(h);
      });
      t.panel.onmouseover = app.run(async (e: MouseEvent) => {
        const g = gutterOf(e);
        if (g && !g.title) await tooltip(t, g.dataset.hash!);
      });
      tabs.set(id, t);
    }
    app.showTab('git', id);
  }

  // Working-tree tabs follow the file; a revision's annotation never changes.
  app.onRefresh(() => Promise.all([...tabs].map(async ([id, t]) => {
    if (!t.panel.isConnected) return tabs.delete(id);
    if (t.hash) return;
    try { t.ann = await load(t); t.error = null; } catch (e) { t.error = (e as Error).message; } // app.api rejects with an Error
    if (!t.panel.hidden) draw(t);
  })));

  const one = (ctx: MenuCtx<'change' | 'changesBrowser'>) => ctx.files?.length === 1;
  app.contribute('change', [
    { label: 'Annotate', enabled: (ctx) => one(ctx) && ctx.files[0].kind === 'M', run: (ctx) => openAnnotate(ctx.files[0].path) },
    '-',
  ], { anchor: 'before', relativeTo: 'Refresh' });
  app.contribute('changesBrowser', [
    { label: 'Annotate', enabled: (ctx) => !!ctx.commit && one(ctx) && ctx.files[0].kind !== 'D', run: (ctx) => openAnnotate(ctx.files[0].path, ctx.commit!.hash) }, // enabled checks ctx.commit: a tab opened without one has nothing to annotate at
  ]);
}
