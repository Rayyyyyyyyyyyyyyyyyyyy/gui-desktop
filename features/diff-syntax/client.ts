// Diff syntax colours: the viewer tokenizes each hunk side and expanded fragment through app.tokenize.
import { tokenize } from './ui/tokenize.ts';

export function install(app) {
  app.tokenize = tokenize;
}
