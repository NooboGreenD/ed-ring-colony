import test from 'node:test';
import assert from 'node:assert/strict';
import {
  reconcileInfluenceGrowth,
  influenceGrowthAt,
  INFLUENCE_GROWTH_MS as D,
} from '../../src/lib/colonialInfluenceGrowth.ts';
import { influenceField, INFLUENCE_ISO } from '../../src/lib/colonialInfluenceSurface.ts';
const colony = (id, color = 0) => ({ id, color, relation: 'own' });
test('loaded territory is mature; new colonies grow monotonically, without resetting on polling', () => {
  const initial = reconcileInfluenceGrowth(new Map(), [colony(0)], 100, true);
  assert.equal(influenceGrowthAt(initial, 100).size, 0);
  const next = reconcileInfluenceGrowth(initial, [colony(0), colony(1)], 200);
  assert.equal(influenceGrowthAt(next, 200).get(1), 0);
  assert.equal(influenceGrowthAt(next, 200).has(0), false);
  let prev = 0;
  for (let t = 200; t < 200 + D; t += 50) {
    const p = influenceGrowthAt(next, t).get(1);
    assert.ok(p >= prev && p <= 1);
    prev = p;
  }
  const poll = reconcileInfluenceGrowth(next, [colony(0), colony(1)], 600);
  assert.equal(poll.get(1).started, 200);
  assert.equal(influenceGrowthAt(poll, 200 + D).size, 0);
  assert.equal(influenceGrowthAt(next, 200, true).size, 0, 'reduced motion settles immediately');
});
test('capture starts new-owner growth; abandonment removes it; re-colonization restarts it', () => {
  const a = reconcileInfluenceGrowth(new Map(), [colony(0)], 100, true);
  const b = reconcileInfluenceGrowth(a, [colony(0, 1)], 300);
  assert.equal(influenceGrowthAt(b, 300).get(0), 0);
  const c = reconcileInfluenceGrowth(b, [{ ...colony(0), relation: 'neutral' }], 400);
  assert.equal(c.size, 0);
  const d = reconcileInfluenceGrowth(c, [colony(0, 1)], 500);
  assert.equal(d.get(0).started, 500);
});
test('compact metaballs merge locally, are spherical in 3D and cannot bridge distant colonies', () => {
  const a = { x: -28, y: 0, height: 0, radius: 42 },
    b = { x: 28, y: 0, height: 0, radius: 42 };
  assert.ok(influenceField([a, b], 0, 0) > influenceField([a], 0, 0));
  assert.ok(influenceField([a, b], 0, 0) > INFLUENCE_ISO);
  assert.equal(influenceField([a, b], 0, 20), 0);
  const c = { x: 0, y: 0, height: 0, radius: 42 };
  assert.equal(influenceField([c], 2, 0, 0), influenceField([c], 0, 0, 2));
  assert.ok(Math.abs(influenceField([c], 3, 0, 0) - INFLUENCE_ISO) < 1e-10);
  assert.equal(influenceField([{ ...c, radius: 0 }], 0, 0, 0), 0);
});
