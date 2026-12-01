import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import {
  SHIP_FORWARD,
  SHIP_CLASSES,
  battlePhase,
  battleWings,
  battleWingPose,
  battleShot,
  shipYaw,
  svgShipBearing,
  shipDimensions,
} from '../../src/lib/colonialFleetPresentation.ts';
import { freshFleet } from '../../src/lib/colonialFleet.ts';
import { fleetMapPose, fleetMapPosition } from '../../src/lib/colonialFleetManeuvers.ts';
import { GALAXY, GALAXY_NEIGHBORS } from '../../src/lib/colonialGalaxyMap.ts';
const ships = (n) => ({ frigate: n, cruiser: 2, carrier: 1, titan: 1 });

test('canonical +Z noses face travel in every quadrant, while engines point away', () => {
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [3, 4],
    [-3, 4],
    [3, -4],
    [-3, -4],
  ]) {
    const forward = new Vector3(...SHIP_FORWARD).applyAxisAngle(new Vector3(0, 1, 0), shipYaw(dx, dz));
    const direction = new Vector3(dx, 0, dz).normalize();
    assert.ok(forward.dot(direction) > 0.999999);
    assert.ok(forward.clone().negate().dot(direction) < -0.999999);
    const angle = (svgShipBearing(dx, dz) * Math.PI) / 180;
    assert.ok(Math.abs(Math.sin(angle) - direction.x) < 1e-10);
    assert.ok(Math.abs(-Math.cos(angle) - direction.z) < 1e-10);
  }
  assert.ok(SHIP_CLASSES.every((kind) => shipDimensions(kind).width > 0 && shipDimensions(kind).length > 0));
});
test('both battle sides face inward throughout all manoeuvres, never engines-first', () => {
  for (const side of [-1, 1])
    for (const wing of battleWings(ships(8), ships(3), side))
      for (const tactic of ['barrage', 'flank', 'evasive'])
        for (let round = 1; round <= 6; round++)
          for (let p = 0; p <= 1; p += 0.05) {
            const pose = battleWingPose(wing, round, tactic, p);
            assert.ok(Math.sin(pose.yaw) * -side > 0.98);
            assert.ok(pose.position.every(Number.isFinite));
            assert.ok(pose.scale >= 0 && pose.scale <= 1);
          }
});
test('presentation actually moves ships, maintains continuous round boundaries and never mutates manifests', () => {
  const before = ships(8),
    after = ships(3),
    saved = structuredClone(before),
    wing = battleWings(before, after, -1)[1];
  const start = battleWingPose(wing, 1, 'flank', 0),
    middle = battleWingPose(wing, 1, 'flank', 0.4),
    end = battleWingPose(wing, 1, 'flank', 1),
    next = battleWingPose(wing, 2, 'evasive', 0);
  assert.notDeepEqual(start.position, middle.position);
  assert.notDeepEqual(start.position[2], middle.position[2]);
  assert.ok(end.position.every((value, i) => Math.abs(value - next.position[i]) < 1e-8));
  assert.deepEqual(before, saved);
  assert.ok(Math.abs(battleWingPose(wing, 1, 'evasive', 0.4, false).bank) < 1e-10);
});
test('representative wing IDs are stable and casualties disappear only during the impact window', () => {
  const a = battleWings(ships(9), ships(3), -1),
    b = battleWings(ships(3), ships(3), -1);
  assert.equal(a.filter((w) => w.kind === 'frigate').length, 6);
  assert.equal(new Set(a.map((w) => w.id)).size, a.length);
  assert.ok(b.every((w) => a.some((previous) => previous.id === w.id)));
  const destroyed = a.find((w) => w.destroyed);
  assert.equal(battleWingPose(destroyed, 1, 'barrage', 0.5).scale, 1);
  assert.equal(battleWingPose(destroyed, 1, 'barrage', 1).scale, 0);
  assert.equal(battleWingPose(b[0], 1, 'barrage', 1).scale, 1);
});
test('projectiles have staggered launch, real flight and bounded impacts, no permanent crossing beams', () => {
  for (let slot = 0; slot < 6; slot++)
    for (let row = 0; row < 4; row++) {
      assert.equal(battleShot(0, slot, row).visible, false);
      assert.equal(battleShot(1, slot, row).visible, false);
      assert.equal(battleShot(1, slot, row).impact, false);
      const samples = Array.from({ length: 101 }, (_, i) => battleShot(i / 100, slot, row));
      assert.ok(samples.some((s) => s.visible && s.flight > 0 && s.flight < 1));
      assert.ok(samples.some((s) => s.impact));
    }
  assert.equal(battlePhase(0.1), 'maneuver');
  assert.equal(battlePhase(0.4), 'fire');
  assert.equal(battlePhase(0.8), 'impact');
  assert.equal(battlePhase(1), 'complete');
});
test('galactic course follows each current edge, including turns, endpoints and the SVG symbol', () => {
  const a = 0,
    b = GALAXY_NEIGHBORS[a][0],
    c = GALAXY_NEIGHBORS[b].find((id) => id !== a);
  const f = freshFleet();
  f.ships.frigate = 3;
  f.voyage = { route: [a, b, c], startedAt: 1000, arrivesAt: 21000, ships: { ...f.ships } };
  const initial = structuredClone(f);
  for (const [at, from, to] of [
    [-100, a, b],
    [5000, a, b],
    [11000, b, c],
    [20000, b, c],
    [30000, b, c],
  ]) {
    const pose = fleetMapPose(f, at),
      dx = GALAXY[to].x - GALAXY[from].x,
      dy = GALAXY[to].y - GALAXY[from].y;
    assert.ok(Math.abs(pose.yaw - shipYaw(dx, dy)) < 1e-10);
    assert.equal(pose.bearing, svgShipBearing(dx, dy));
    assert.deepEqual({ x: pose.x, y: pose.y }, fleetMapPosition(f, at));
    assert.equal(pose.moving, at >= 1000 && at < 21000);
  }
  assert.deepEqual(f, initial);
  delete f.voyage;
  f.location = b;
  assert.equal(fleetMapPose(f, 1000).moving, false);
  assert.equal(fleetMapPose(freshFleet(), 1000), null);
});
