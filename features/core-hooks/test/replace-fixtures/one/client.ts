// Replaces Edit Commit Message… in the commit menu.
export function install(app) {
  app.contribute('commit', [{ label: 'Reword One…' }], { anchor: 'replace', relativeTo: 'Edit Commit Message…' });
}
