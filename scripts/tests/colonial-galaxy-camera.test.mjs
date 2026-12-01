import test from 'node:test';
import assert from 'node:assert/strict';
import { GALAXY, systemPosition } from '../../src/lib/colonialGalaxyMap.ts';
import {
  regionAt,
  regionCenter,
  regionVertices,
  REGION_SIZE,
  REGION_RADIUS,
} from '../../src/lib/colonialSectors.ts';
import {
  ownershipOverview,
  ownershipCameraPose,
  OWNERSHIP_DISTANCE,
} from '../../src/lib/colonialGalaxyCamera.ts';

test('hex centres round-trip in all quadrants, with six equal edges and shared neighbour sides', () => {
  for (let q = -12; q <= 12; q++)
    for (let r = -12; r <= 12; r++) {
      const center = regionCenter(q, r);
      assert.deepEqual(regionAt(center.x, center.y), { q: q || 0, r: r || 0 });
      const vertices = regionVertices(center);
      assert.equal(vertices.length, 6);
      for (let i = 0; i < 6; i++) {
        const a = vertices[i],
          b = vertices[(i + 1) % 6];
        assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - REGION_RADIUS) < 1e-8);
      }
      const neighbour = regionVertices(regionCenter(q + 1, r));
      assert.equal(
        vertices.filter((a) => neighbour.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-8)).length,
        2,
      );
    }
  assert.equal(regionAt(REGION_SIZE * 0.49, 0).q, 0);
  assert.equal(regionAt(REGION_SIZE * 0.51, 0).q, 1);
});
test('initial ownership view centres on holdings with breathing room and portrait fitting', () => {
  const id = 15000,
    star = systemPosition(id),
    view = ownershipOverview([id], 0);
  assert.equal(view.owned, true);
  assert.deepEqual(view.target, star);
  assert.ok(view.distance >= OWNERSHIP_DISTANCE && view.distance > 18 * 3);
  assert.ok(view.zoom > 1 && view.zoom <= 8);
  const wide = ownershipCameraPose([id], 0, 1.6),
    narrow = ownershipCameraPose([id], 0, 0.4);
  const distance = (pose) => Math.hypot(...pose.position.map((v, i) => v - pose.target[i]));
  assert.ok(Math.abs(distance(wide) - view.distance) < 1e-6);
  assert.ok(distance(narrow) > distance(wide) * 2);
});
test('local group framing excludes remote holdings, honours owned selection and ignores invalid/duplicate IDs', () => {
  const anchor = 15000,
    a = GALAXY[anchor];
  const remote = GALAXY.find((s) => Math.hypot(s.x - a.x, s.y - a.y) > 2000).id;
  const nearby = GALAXY.find((s) => s.id !== anchor && Math.hypot(s.x - a.x, s.y - a.y) < 100).id;
  const expected = ownershipOverview([anchor, nearby], anchor);
  assert.deepEqual(ownershipOverview([anchor, nearby, remote, -1, 1e9, NaN, anchor], anchor), expected);
  assert.deepEqual(ownershipOverview([anchor, remote], remote).target, systemPosition(remote));
  assert.deepEqual(ownershipOverview([anchor, remote], nearby).target, systemPosition(anchor));
});
test('spectator and empty ownership retain the galaxy overview', () => {
  for (const ids of [[], [-1, NaN, 1e9]]) {
    const view = ownershipCameraPose(ids, 0);
    assert.equal(view.owned, false);
    assert.equal(view.zoom, 1);
    assert.deepEqual(view.target, [0, 0, 0]);
    assert.ok(Math.abs(view.position[1] - 430) < 1e-8);
    assert.ok(Math.abs(view.position[2] - 150) < 1e-8);
  }
});
