import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp, MIN } from '../ui/clamp.ts';

test('clamp keeps a size between the bounds', () => {
  assert.equal(MIN, 80);
  assert.equal(clamp(150, 80, 400), 150);
  assert.equal(clamp(20, 80, 400), 80);
  assert.equal(clamp(900, 80, 400), 400);
  assert.equal(clamp(100, 80, 60), 80); // no room: the pane keeps MIN
});
