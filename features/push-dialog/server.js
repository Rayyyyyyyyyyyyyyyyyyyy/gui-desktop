// Push dialog ops: what a push would send (pushPreview) and the push itself (pushRun).
import { parseLog, LOG_FORMAT } from '../../git.js';

const TAGS = { none: [], all: ['--tags'], current: ['--follow-tags'] };

async function currentBranch(ctx) {
  const branch = (await ctx.git(['branch', '--show-current'])).trim();
  return branch || ctx.fail('Cannot push: HEAD is detached');
}
const upstreamOf = async (ctx) => (await ctx.git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { ok: [0, 128] })).trim();
const exists = async (ctx, r) => !!(await ctx.git(['rev-parse', '-q', '--verify', r], { ok: [0, 1] })).trim();

export const ops = {
  // PushPreview: { branch, remote, target, remotes, upstream, isNew, commits }. Without remote/target, defaults to the upstream.
  async pushPreview(ctx, { remote, target }) {
    if (remote !== undefined) ctx.ref(remote);
    if (target !== undefined) ctx.ref(target);
    const branch = await currentBranch(ctx);
    if (!await exists(ctx, 'HEAD')) ctx.fail('Empty repository');
    const remotes = (await ctx.git(['remote'])).split('\n').filter(Boolean);
    if (!remotes.length) ctx.fail('no remote configured');
    const up = await upstreamOf(ctx);
    // Longest match: remotes `a` and `a/b` both prefix `a/b/main`.
    const upRemote = remotes.filter((r) => up.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
    remote ??= upRemote ?? remotes[0];
    target ??= upRemote && remote === upRemote ? up.slice(upRemote.length + 1) : branch;
    const isNew = !await exists(ctx, `refs/remotes/${remote}/${target}`);
    const range = isNew ? [`refs/heads/${branch}`, '--not', `--remotes=${remote}`] : [`refs/remotes/${remote}/${target}..refs/heads/${branch}`];
    const commits = parseLog(await ctx.git(['log', '-n', '1000', `--format=${LOG_FORMAT}`, ...range, '--']));
    return { branch, remote, target, remotes, upstream: !!up, isNew, commits };
  },

  async pushRun(ctx, { remote, target, tags = 'none', force = false }) {
    ctx.ref(remote);
    ctx.ref(target);
    // Only a configured remote: a URL or path here would push the branch anywhere.
    if (!(await ctx.git(['remote'])).split('\n').includes(remote)) ctx.fail(`unknown remote: ${remote}`);
    if (!Object.hasOwn(TAGS, tags)) ctx.fail(`invalid tags mode: ${tags}`);
    if (typeof force !== 'boolean') ctx.fail(`invalid force: ${force}`);
    const branch = await currentBranch(ctx);
    const setUpstream = !await upstreamOf(ctx);
    // Full refnames: a branch named like a tag or a path is not misread. A bare lease compares against refs/remotes/<remote>/<target>.
    await ctx.git(['push', ...(force ? ['--force-with-lease'] : []), ...TAGS[tags], ...(setUpstream ? ['-u'] : []), remote, `refs/heads/${branch}:refs/heads/${target}`]);
    return {};
  },
};
