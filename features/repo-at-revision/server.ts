// Repository at revision: the flat tree of a commit and one file's stored bytes at it. Read-only.
import type { Ops } from '../../server.ts';

export interface TreeEntry { path: string; type: string; object: string }
export interface RepoFile { text: string; binary: boolean }

// `git ls-tree -r -z` output: `<mode> <type> <object>\t<path>\0` per entry.
export function parseTree(out: string): TreeEntry[] {
  return out.split('\0').filter(Boolean).map((rec) => {
    const tab = rec.indexOf('\t'), [, type, object] = rec.slice(0, tab).split(' ');
    return { path: rec.slice(tab + 1), type, object };
  });
}

export const ops: Ops = {
  // shortcut: loads the whole tree at once, upgrade to per-folder `ls-tree <hash> -- <dir>/` if huge repos get slow.
  async repoAtRevisionTree(ctx, { hash }) {
    return parseTree(await ctx.git(['ls-tree', '-r', '-z', ctx.hash(hash)]));
  },
  // cat-file prints the stored blob with no textconv or filters. A validated hash cannot start with '-'.
  async repoAtRevisionFile(ctx, { hash, path }) {
    const h = ctx.hash(hash), p = ctx.relPath(path);
    const text = await ctx.git(['cat-file', 'blob', `${h}:${p}`]);
    return text.slice(0, 8000).includes('\0') ? { text: '', binary: true } : { text, binary: false };
  },
};
