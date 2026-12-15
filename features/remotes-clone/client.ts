// Remotes and clone: Git ▸ Unshallow Repository, Manage Remotes…, Clone…, and Push Tag ▸ Push to <remote> in the branch menu.
import { manageRemotes, cloneRepo } from './ui/remotes.ts';
import type { App } from '../../public/core.ts';

export function install(app: App) {
  // Cached so the menu's visible() stays synchronous.
  let shallow = false;
  app.onRefresh(async () => { ({ shallow } = await app.api<{ shallow: boolean }>('remotesShallow')); });

  const act = async (op: string, body?: Record<string, unknown>) => { try { await app.api(op, body); } finally { await app.refresh(); } };

  app.contribute('main', [{ label: 'Unshallow Repository', visible: () => shallow, run: () => act('remotesUnshallow') }], { anchor: 'after', relativeTo: 'Fetch' });
  app.contribute('main', ['-', { label: 'Manage Remotes…', run: () => manageRemotes(app) }, { label: 'Clone…', run: () => cloneRepo(app) }]);
  // ctx.branch.tag comes from the branch popup's Tags section; without it the group stays hidden.
  app.contribute('branch', [{
    label: 'Push Tag',
    visible: (ctx) => 'tag' in ctx.branch && !!ctx.branch.tag && ctx.remotes.length > 0,
    items: (ctx) => ctx.remotes.map((r) => ({ label: `Push to ${r.name}`, run: () => act('remotesPushTag', { remote: r.name, tag: ctx.branch.name }) })),
  }, '-'], { anchor: 'before', relativeTo: 'Rename…' });
}
