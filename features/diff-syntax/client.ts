// Diff syntax colours: the viewer tokenizes each hunk side and expanded fragment through app.tokenize.
import { tokenize } from './ui/tokenize.ts';
import type { App } from '../../public/core.ts';

export function install(app: App) {
  app.tokenize = tokenize;
}
