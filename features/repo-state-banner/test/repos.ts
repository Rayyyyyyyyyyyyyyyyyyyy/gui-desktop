// Repos stopped in each operation, shared by the API and e2e tests.
import { tempRepo, git } from '../../../test/helpers.ts';

export const fails = (repo: string, ...args: string[]) => { try { git(repo, ...args); } catch { return; } throw new Error(`expected git ${args.join(' ')} to fail`); };

// main and other both edit f.txt.
export function diverged() {
  return tempRepo(({ git: g, write }) => {
    write('f.txt', 'base\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'other'); write('f.txt', 'theirs\n'); g('commit', '-q', '-am', 'other');
    g('switch', '-q', 'main'); write('f.txt', 'ours\n'); g('commit', '-q', '-am', 'main');
  });
}

// `git merge other` on main stops on f.txt.
export function mergeConflict() {
  const repo = diverged();
  fails(repo, 'merge', 'other');
  return repo;
}

// `git cherry-pick other` on main stops on f.txt.
export function cherryPickConflict() {
  const repo = diverged();
  fails(repo, 'cherry-pick', 'other');
  return repo;
}

// Reverting the middle of three edits to f.txt stops on f.txt.
export function revertConflict() {
  const repo = tempRepo(({ git: g, write }) => {
    write('f.txt', 'base\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    write('f.txt', 'a\n'); g('commit', '-q', '-am', 'a');
    write('f.txt', 'b\n'); g('commit', '-q', '-am', 'b');
  });
  fails(repo, 'revert', '--no-edit', 'HEAD~1');
  return repo;
}

// topic has one commit, t1, that edits f.txt as main does; `git rebase main` on topic stops on t1.
export function rebaseConflict() {
  const repo = tempRepo(({ git: g, write }) => {
    write('f.txt', 'base\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'topic'); write('f.txt', 'topic\n'); g('commit', '-q', '-am', 't1');
    g('switch', '-q', 'main'); write('f.txt', 'main\n'); g('commit', '-q', '-am', 'main');
    g('switch', '-q', 'topic');
  });
  fails(repo, 'rebase', 'main');
  return repo;
}
