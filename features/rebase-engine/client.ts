// Interactively Rebase from Here… in the log's commit menu, and the same dialog as the rebase.interactive service.
import { linearRange } from './ui/plan.ts';
import { openRebaseDialog } from './ui/dialog.ts';
import type { App } from '../../public/core.ts';

export function install(app: App) {
  app.contribute('commit', [{
    label: 'Interactively Rebase from Here…',
    enabled: (ctx) => ctx.commit.parents.length === 1 && !!linearRange(ctx.commits, ctx.headHash, ctx.commit.hash),
    run: (ctx) => openRebaseDialog(ctx.app, { hash: ctx.commit.hash }),
  }], { anchor: 'before', relativeTo: 'Push All up to Here…' });
  app.provide('rebase.interactive', (onto: string) => openRebaseDialog(app, { onto }));
}
