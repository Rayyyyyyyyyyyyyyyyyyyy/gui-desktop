// Replaces the same item again, which must fail.
export function install(app) {
  app.contribute('commit', [{ label: 'Reword Two…' }], { anchor: 'replace', relativeTo: 'Edit Commit Message…' });
}
