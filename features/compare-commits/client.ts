// Compare commits: Compare Versions and Compare with Local (log), Compare with Local, Compare Before with Local and
// Show Changes to Parents (changes browser), Compare with the Same Repository Version and Compare with Revision… (Changes).
import type { App } from '../../public/core.ts';
import type { Change, Commit, FileDiff } from '../../git.ts';
import type { MenuCtx } from '../../public/menu.ts';
import type { ShowChangesOpts } from '../../public/log.ts';

const short = (h: string) => h.slice(0, 8);

export function install(app: App) {
  // to: undefined compares with the working tree. commit is the right side, so the tab's changesBrowser menu acts on it.
  async function compare({ title, from, to, paths, commit }: { title: string; from: string; to?: string; paths?: string[]; commit?: ShowChangesOpts['commit'] }) {
    const files = await app.api<Change[]>('compareCommitsFiles', { from, to, paths });
    app.showChanges({ title, files, commit, diffFor: (f) => app.api<FileDiff>('compareCommitsDiff', { from, to, path: f.path }) });
  }
  const withLocal = (from: string, paths?: string[]) => compare({ title: `Compare ${short(from)} with Local`, from, paths });
  const selected = (ctx: MenuCtx<'changesBrowser'>) => ctx.files.map((f) => f.path);
  const tracked = (ctx: MenuCtx<'change'>) => (ctx.files ?? []).filter((f) => f.kind !== '?');

  app.contribute('commit', [
    {
      label: 'Compare Versions', enabled: (ctx) => ctx.selectedCommits.length === 2,
      run: (ctx) => {
        const [newer, older] = ctx.selectedCommits; // log order, newest first
        return compare({ title: `Compare ${short(older.hash)} and ${short(newer.hash)}`, from: older.hash, to: newer.hash, commit: newer });
      },
    },
    { label: 'Compare with Local', enabled: (ctx) => ctx.selectedCommits.length <= 1, run: (ctx) => withLocal(ctx.commit.hash) },
  ], { anchor: 'after', relativeTo: 'Checkout' });

  // ctx.commit is undefined in a showChanges tab opened without one, so every item guards on it.
  // Every caller passes a Commit or CommitDetails, which have parents; core types it as { hash } only.
  const commitOf = (ctx: MenuCtx<'changesBrowser'>) => ctx.commit as Pick<Commit, 'hash' | 'parents'> | undefined;
  const files = (ctx: MenuCtx<'changesBrowser'>) => !!ctx.commit && ctx.files.length > 0;
  app.contribute('changesBrowser', [
    { label: 'Compare with Local', enabled: files, run: (ctx) => withLocal(ctx.commit!.hash, selected(ctx)) }, // enabled checks ctx.commit
    { label: 'Compare Before with Local', enabled: (ctx) => files(ctx) && commitOf(ctx)!.parents.length > 0, run: (ctx) => withLocal(commitOf(ctx)!.parents[0], selected(ctx)) }, // files() checks ctx.commit
  ], { anchor: 'after', relativeTo: 'Show Diff' });
  app.contribute('changesBrowser', [{
    label: 'Show Changes to Parents', visible: (ctx) => (commitOf(ctx)?.parents.length ?? 0) >= 2,
    run: async (ctx) => {
      const m = commitOf(ctx)!; // visible checks it
      for (const p of m.parents) await compare({ title: `Compare ${short(p)} and ${short(m.hash)}`, from: p, to: m.hash, commit: m });
    },
  }]);

  app.contribute('change', [
    {
      label: 'Compare with the Same Repository Version', enabled: (ctx) => tracked(ctx).length > 0,
      run: (ctx) => app.showChanges({ title: 'Compare HEAD with Local', files: tracked(ctx), diffFor: (f) => app.api<FileDiff>('diff', { path: f.path }) }),
    },
    {
      label: 'Compare with Revision…', enabled: (ctx) => ctx.files?.length === 1 && 'MD'.includes(ctx.files[0].kind),
      run: async (ctx) => {
        const { path } = ctx.files[0], revs = await app.api<Pick<Commit, 'hash' | 'author' | 'time' | 'subject'>[]>('compareCommitsRevisions', { path });
        const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-CA'); // local YYYY-MM-DD
        const v = await app.dialog<{ hash: string }>({
          title: 'Compare with Revision', ok: 'OK',
          fields: [{ name: 'hash', type: 'radio', value: revs[0]?.hash ?? '', options: revs.map((r) => ({ value: r.hash, label: `${short(r.hash)} ${r.subject}`, hint: `${r.author}, ${day(r.time)}` })) }],
        });
        if (v) await withLocal(v.hash, [path]);
      },
    },
    '-',
  ], { anchor: 'before', relativeTo: 'Refresh' });
}
