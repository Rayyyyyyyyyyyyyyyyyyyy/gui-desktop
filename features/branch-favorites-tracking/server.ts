// Branch favorites: full ref names under the `favorites` key of <git common dir>/gui-desktop.json, shared by every worktree.
import fs from 'node:fs';
import path from 'node:path';
import type { FeatureCtx, Ops } from '../../server.ts';

const DEFAULTS = ['refs/heads/main', 'refs/heads/master'];

// Other features may own other keys of the file, so a file that does not parse fails instead of being overwritten.
async function load(ctx: FeatureCtx) {
  const file = path.resolve(ctx.cwd, (await ctx.git(['rev-parse', '--git-common-dir'])).trim(), 'gui-desktop.json');
  let data: { favorites?: string[] } | null = {};
  if (fs.existsSync(file)) {
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = null; }
    if (!data || data.constructor !== Object) ctx.fail('gui-desktop.json is not valid JSON');
  }
  return { file, data, favorites: Array.isArray(data.favorites) ? data.favorites : DEFAULTS };
}

export const ops: Ops = {
  async branchFavoritesGet(ctx) {
    return (await load(ctx)).favorites;
  },

  // The ref name is only stored, never passed to git.
  async branchFavoritesSet(ctx: FeatureCtx, { refname, on }) {
    if (typeof refname !== 'string' || !/^refs\/(heads|remotes)\/./.test(refname) || typeof on !== 'boolean') ctx.fail('invalid favorite');
    const { file, data, favorites } = await load(ctx);
    // No await from here on, so concurrent sets cannot interleave the read-modify-write.
    data.favorites = [...favorites.filter((f) => f !== refname), ...(on ? [refname] : [])];
    fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
    fs.renameSync(`${file}.tmp`, file);
    return data.favorites;
  },
};
