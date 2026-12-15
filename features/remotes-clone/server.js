// Remotes and clone: add, set-url and remove a remote; clone into an absolute directory; detect and undo a shallow clone; push one tag.
import path from 'node:path';

const CONTROL = /[\x00-\x1f\x7f]/;

// ctx has no URL validator. A leading '-' would be read as an option (--upload-pack runs a command), and ext:: runs one as a transport.
function url(ctx, u) {
  if (typeof u !== 'string' || !u || u.startsWith('-') || /^ext::/i.test(u) || CONTROL.test(u)) ctx.fail(`invalid url: ${u}`);
  return u;
}

// The clone target is a trust boundary: absolute only, so it never lands relative to whichever repo is open.
function dir(ctx, d) {
  if (typeof d !== 'string' || !path.isAbsolute(d) || CONTROL.test(d)) ctx.fail(`invalid directory: ${d}`);
  return path.resolve(d);
}

export const ops = {
  async remotesAdd(ctx, { name, url: u }) {
    await ctx.git(['remote', 'add', '--', ctx.ref(name), url(ctx, u)]);
    return {};
  },

  async remotesSetUrl(ctx, { name, url: u }) {
    await ctx.git(['remote', 'set-url', '--', ctx.ref(name), url(ctx, u)]);
    return {};
  },

  async remotesRemove(ctx, { name }) {
    await ctx.git(['remote', 'remove', ctx.ref(name)]);
    return {};
  },

  async remotesClone(ctx, { url: u, dir: d }) {
    const source = url(ctx, u), target = dir(ctx, d);
    await ctx.git(['clone', '--', source, target]);
    return { dir: target };
  },

  async remotesShallow(ctx) {
    return { shallow: (await ctx.git(['rev-parse', '--is-shallow-repository'])).trim() === 'true' };
  },

  async remotesUnshallow(ctx) {
    await ctx.git(['fetch', '--unshallow']);
    return {};
  },

  async remotesPushTag(ctx, { remote, tag }) {
    const t = `refs/tags/${ctx.ref(tag)}`;
    // Only a configured remote: a URL or path here would push the tag anywhere.
    if (!(await ctx.git(['remote'])).split('\n').includes(ctx.ref(remote))) ctx.fail(`unknown remote: ${remote}`);
    await ctx.git(['push', remote, `${t}:${t}`]);
    return {};
  },
};
