// Merge viewer: provides the merge.tool service, which enables conflict-list's Merge… in the Conflicts dialog and Changes menu.
import { openViewer } from './ui/viewer.ts';

export function install(app) {
  app.provide('merge.tool', (path) => openViewer(app, path));
}
