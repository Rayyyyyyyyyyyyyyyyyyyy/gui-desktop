// Selected changes: Revert Selected Changes and Cherry-Pick Selected Changes in the changes browser apply
// the chosen files of the shown commit to the working tree, as local changes.
export function install(app) {
  const item = (label, reverse) => ({
    label,
    visible: (ctx) => !!ctx.commit?.hash && Array.isArray(ctx.commit.parents),
    run: async (ctx) => {
      try { await app.api('selectedChangesApply', { hash: ctx.commit.hash, paths: ctx.files.map((f) => f.path), reverse }); } finally { await app.refresh(); }
    },
  });
  app.contribute('changesBrowser', ['-', item('Revert Selected Changes', true), item('Cherry-Pick Selected Changes', false)], { anchor: 'after', relativeTo: 'Show Diff' });
}
