// Conflict fixtures shared by the API and e2e tests. Each returns a repo stopped on a conflict.
import { tempRepo, git } from '../../../test/helpers.ts';

const fails = (repo: string, ...args: string[]) => { try { git(repo, ...args); } catch { return; } throw new Error(`expected git ${args.join(' ')} to fail`); };

// main and other both edit f.txt (and g.txt when both), then `git merge other` stops.
export function mergeConflict({ both = false } = {}) {
  const repo = tempRepo(({ git: g, write }) => {
    write('f.txt', 'base\n'); write('g.txt', 'base\n'); write('h.txt', 'base\n');
    g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'other');
    write('f.txt', 'theirs\n'); if (both) write('g.txt', 'theirs\n'); write('h.txt', 'clean\n');
    g('commit', '-q', '-am', 'other');
    g('switch', '-q', 'main');
    write('f.txt', 'ours\n'); if (both) write('g.txt', 'ours\n');
    g('commit', '-q', '-am', 'main');
  });
  fails(repo, 'merge', 'other');
  return repo;
}

// main edits g.txt, other deletes it, then `git merge other` stops.
export function deletedByThem() {
  const repo = tempRepo(({ git: g, write }) => {
    write('g.txt', 'base\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'other'); g('rm', '-q', 'g.txt'); g('commit', '-q', '-m', 'delete');
    g('switch', '-q', 'main'); write('g.txt', 'main\n'); g('commit', '-q', '-am', 'edit');
  });
  fails(repo, 'merge', 'other');
  return repo;
}

// topic changes f.txt (or deletes g.txt), main edits both, then `git rebase main` on topic stops.
export function rebaseConflict() {
  const repo = tempRepo(({ git: g, write }) => {
    write('f.txt', 'base\n'); write('g.txt', 'base\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'topic'); write('f.txt', 'topic\n'); g('rm', '-q', 'g.txt'); g('commit', '-q', '-am', 'topic');
    g('switch', '-q', 'main'); write('f.txt', 'main\n'); write('g.txt', 'main\n'); g('commit', '-q', '-am', 'main');
    g('switch', '-q', 'topic');
  });
  fails(repo, 'rebase', 'main');
  return repo;
}

// A cherry-pick of other's f.txt edit onto main stops on f.txt.
export function cherryPickConflict() {
  const repo = tempRepo(({ git: g, write }) => {
    write('f.txt', 'base\n'); g('add', '.'); g('commit', '-q', '-m', 'init');
    g('switch', '-q', '-c', 'other'); write('f.txt', 'theirs\n'); g('commit', '-q', '-am', 'other');
    g('switch', '-q', 'main'); write('f.txt', 'ours\n'); g('commit', '-q', '-am', 'main');
  });
  fails(repo, 'cherry-pick', 'other');
  return repo;
}
