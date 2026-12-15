// Conflict list: the Merge Conflicts group, Merge… / Accept Theirs / Accept Yours on conflicted files, and Git ▸ Resolve Conflicts….
import { openConflicts } from './ui/dialog.ts';
import type { Change } from '../../git.ts';
import type { App } from '../../public/core.ts';
import type { MenuCtx } from '../../public/menu.ts';
import type { Conflict } from './server.ts';

const isConflict = (c: Change) => c.kind === 'U';

export function install(app: App) {
  // conflictList rows by path, refilled on refresh: Merge… needs each side's state synchronously.
  let conflicts = new Map<string, Conflict>();
  app.onRefresh(async () => {
    conflicts = app.state.changes.some(isConflict) ? new Map((await app.api<Conflict[]>('conflictList')).map((c) => [c.path, c])) : new Map();
  });
  const mergeable = (c: Conflict | undefined) => c?.yours === 'Modified' && c.theirs === 'Modified' && !!app.use('merge.tool');
  const refreshAfter = (fn: (ctx: MenuCtx<'change'>) => unknown) => async (ctx: MenuCtx<'change'>) => { try { await fn(ctx); } finally { await app.refresh(); } };
  const accept = (side: string) => refreshAfter((ctx) => app.api('conflictAccept', { paths: ctx.files.map((f) => f.path), side }));
  const visible = (ctx: MenuCtx<'change'>) => ctx.files.length > 0 && ctx.files.every(isConflict);

  app.contribute('change', [
    { label: 'Merge…', visible, enabled: (ctx) => ctx.files.length === 1 && mergeable(conflicts.get(ctx.files[0].path)), run: refreshAfter((ctx) => app.use<(path: string) => unknown>('merge.tool')!(ctx.files[0].path)) }, // enabled only with merge.tool
    { label: 'Accept Theirs', visible, run: accept('theirs') },
    { label: 'Accept Yours', visible, run: accept('yours') },
    '-',
  ], { anchor: 'first' });
  app.contribute('main', ['-', { label: 'Resolve Conflicts…', enabled: () => app.state.changes.some(isConflict), run: () => openConflicts(app, mergeable) }], { anchor: 'after', relativeTo: 'Fetch' });
  app.addChangesGroup({ id: 'conflicts', title: 'Merge Conflicts', order: 'first', checkable: false, match: isConflict });
}
