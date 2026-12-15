// Selected changes: Revert Selected Changes and Cherry-Pick Selected Changes in the changes browser apply
// the chosen files of the shown commit to the working tree, as local changes.
import type { App } from '../../public/core.ts';
import type { MenuCtx, MenuItemSpec } from '../../public/menu.ts';

export function install(app: App) {
  const item = (label: string, reverse: boolean): MenuItemSpec<MenuCtx<'changesBrowser'>> => ({
    label,
    visible: (ctx) => !!ctx.commit?.hash && 'parents' in ctx.commit && Array.isArray(ctx.commit.parents),
    run: async (ctx) => {
      try { await app.api('selectedChangesApply', { hash: ctx.commit!.hash, paths: ctx.files.map((f) => f.path), reverse }); } finally { await app.refresh(); } // visible() hides the item without a commit
    },
  });
  app.contribute('changesBrowser', ['-', item('Revert Selected Changes', true), item('Cherry-Pick Selected Changes', false)], { anchor: 'after', relativeTo: 'Show Diff' });
}
