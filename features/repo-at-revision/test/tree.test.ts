import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTree } from '../ui/tree.ts';
import type { TreeNode } from '../ui/tree.ts';

test('buildTree nests paths into folders, folders first, sorted by name', () => {
  const e = (path: string, type = 'blob') => ({ path, type, object: 'x' });
  const shape = (nodes: TreeNode[]): unknown[] => nodes.map((n) => (n.children ? [n.path, shape(n.children)] : n.path));
  assert.deepEqual(shape(buildTree([e('z.txt'), e('src/b.js'), e('a.txt'), e('src/a/c.js'), e('lib', 'commit'), e('B.md')])), [
    ['src', [['src/a', ['src/a/c.js']], 'src/b.js']],
    'B.md', 'a.txt', 'lib', 'z.txt',
  ]);
  assert.deepEqual(buildTree([]), []);
});
