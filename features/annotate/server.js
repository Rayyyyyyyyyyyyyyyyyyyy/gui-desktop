// Annotate: `git blame --porcelain` of a working-tree file or of a file at a commit.

// Porcelain prints a `<hash> <orig> <final> [<count>]` header before each line, and a commit's
// author/author-time/summary headers only the first time that commit appears. Uncommitted lines carry 40 zeros.
export function parseBlame(out) {
  const lines = [], commits = {};
  let hash;
  for (const line of out.split('\n')) {
    if (line.startsWith('\t')) { lines.push({ hash, text: line.slice(1) }); continue; }
    const header = /^([0-9a-f]{40,64}) \d+ \d+/.exec(line);
    if (header) { hash = header[1]; commits[hash] ??= { author: '', time: 0, summary: '' }; continue; }
    const sp = line.indexOf(' '), key = line.slice(0, sp), value = line.slice(sp + 1);
    if (key === 'author' || key === 'summary') commits[hash][key] = value;
    else if (key === 'author-time') commits[hash].time = Number(value);
  }
  return { lines, commits };
}

export const ops = {
  async annotateFile(ctx, { path, hash }) {
    ctx.relPath(path);
    const rev = hash === undefined ? [] : [ctx.hash(hash)];
    return parseBlame(await ctx.git(['blame', '--porcelain', ...rev, '--', path]));
  },
};
