// Diff display modes: the working-tree text of a changed file, so the diff viewer can expand unchanged fragments.
import { realpath, stat, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Ops } from '../../server.ts';

export const ops: Ops = {
  // { text } of a regular file reached without symlinks, else { text: null }.
  async diffDisplayText(ctx, { path: raw }) {
    const p = ctx.relPath(raw);
    const root = await realpath(ctx.cwd);
    const real = await realpath(path.join(root, p)).catch(() => null);
    // realpath differs from the plain join whenever a symlink is on the way, so a link can never point outside the repo.
    if (real !== path.join(root, p) || !(await stat(real)).isFile()) return { text: null };
    return { text: await readFile(real, 'utf8') };
  },
};
