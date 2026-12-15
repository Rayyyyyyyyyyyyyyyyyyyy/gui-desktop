// Commit Message History: the current author's recent commit messages, newest first.
import type { Ops } from '../../server.ts';

const MAX = 25;

export const ops: Ops = {
  async commitMessageHistory(ctx) {
    if (!(await ctx.git(['rev-parse', '-q', '--verify', 'HEAD'], { ok: [0, 1] })).trim()) return { messages: [] };
    // git var exits 128 when no identity is configured; then there is no author to match.
    const email = (await ctx.git(['var', 'GIT_AUTHOR_IDENT'], { ok: [0, 128] })).match(/<([^>]*)>/)?.[1].toLowerCase();
    if (!email) return { messages: [] };
    // Match the email here: --author takes a regex.
    const out = await ctx.git(['log', '-n', '200', '--format=%ae%x1f%B%x1e', 'HEAD', '--']);
    const messages = new Set();
    for (const record of out.split('\x1e')) {
      const [ae, body] = record.split('\x1f');
      if (body === undefined || ae.trim().toLowerCase() !== email) continue;
      const m = body.trim();
      if (m) messages.add(m);
      if (messages.size === MAX) break;
    }
    return { messages: [...messages] };
  },
};
