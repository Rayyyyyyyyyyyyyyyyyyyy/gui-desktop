// Conflict fixtures for the API and e2e tests. files: { path: [base, main, other] }, where null means absent.
import { tempRepo, git } from '../../../test/helpers.ts';

const fails = (repo: string, ...args: string[]) => { try { git(repo, ...args); } catch { return; } throw new Error(`expected git ${args.join(' ')} to fail`); };

// main and other each commit their version of every file; then `git merge other` on main, or `git rebase main` on other.
export function conflictRepo(files: Record<string, (string | Buffer | null)[]>, { rebase = false } = {}) {
  const repo = tempRepo(({ git: g, write }) => {
    // write hands a Buffer to writeFileSync as is.
    const put = (i: number) => { for (const [p, v] of Object.entries(files)) if (v[i] !== null) write(p, v[i] as string); else if (i) g('rm', '-q', '--ignore-unmatch', p); };
    write('h.txt', 'clean\n'); put(0); g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'other'); put(2); g('add', '.'); g('commit', '-q', '-m', 'other');
    g('switch', '-q', 'main'); put(1); g('add', '.'); g('commit', '-q', '-m', 'main');
    if (rebase) g('switch', '-q', 'other');
  });
  fails(repo, ...(rebase ? ['rebase', 'main'] : ['merge', 'other']));
  return repo;
}

// Nine lines: main changes line 2, other changes line 8, both change line 5 (the only conflict).
export const LINES = Array.from({ length: 9 }, (_, i) => `line ${i + 1}\n`).join('');
const edit = (edits: Record<number, string>) => LINES.split(/(?<=\n)/).map((l, i) => edits[i + 1] ?? l).join('');
export const MAIN = edit({ 2: 'main 2\n', 5: 'main 5\n' });
export const OTHER = edit({ 5: 'other 5\n', 8: 'other 8\n' });
export const mergeConflict = () => conflictRepo({ 'f.txt': [LINES, MAIN, OTHER] });
