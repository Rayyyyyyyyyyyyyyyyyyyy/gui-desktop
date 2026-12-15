// Merge viewer: provides the merge.tool service, which enables conflict-list's Merge… in the Conflicts dialog and Changes menu.
import { openViewer } from './ui/viewer.ts';
import type { App } from '../../public/core.ts';

export function install(app: App) {
  app.provide('merge.tool', (path: string) => openViewer(app, path));
}
