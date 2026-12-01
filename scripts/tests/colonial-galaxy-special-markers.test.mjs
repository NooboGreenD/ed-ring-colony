import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECIAL_POINTS, GALAXY } from '../../src/lib/colonialGalaxyMap.ts';
import {
  SPECIAL_MARKERS,
  SPECIAL_SYSTEMS,
  visibleSpecialMarkers,
} from '../../src/lib/colonialGalaxySpecialMarkers.ts';

test('each special system has a distinct, type-specific icon, including occupied sites', () => {
  assert.deepEqual(Object.keys(SPECIAL_MARKERS).sort(), Object.keys(SPECIAL_POINTS).sort());
  assert.equal(new Set(Object.values(SPECIAL_MARKERS).map((m) => m.path)).size, 5);
  assert.equal(new Set(Object.values(SPECIAL_MARKERS).map((m) => m.color)).size, 5);
  assert.equal(SPECIAL_SYSTEMS.length, GALAXY.filter((s) => s.special).length);
  assert.ok(SPECIAL_SYSTEMS.length > 250);
  assert.ok(SPECIAL_SYSTEMS.every((s) => SPECIAL_MARKERS[s.special] && !s.gateway));
});
test('special badges stay on-screen, spaced, deterministic and capped on crowded overview', () => {
  const points = Array.from({ length: 10000 }, (_, id) => ({
    id,
    x: (id % 100) * 10,
    y: Math.floor(id / 100) * 10,
  }));
  points.push(
    { id: 10001, x: NaN, y: 100 },
    { id: 10002, x: 100, y: Infinity },
    { id: 10003, x: -30, y: 50 },
  );
  const visible = visibleSpecialMarkers(points, 500, 500, 1010);
  assert.equal(visible.length, 64);
  assert.equal(visible[0].id, 1010, 'selected site is never hidden behind a neighboring badge');
  assert.deepEqual(visible, visibleSpecialMarkers(points, 500, 500, 1010));
  assert.ok(visible.every((p) => p.x >= 14 && p.x <= 486 && p.y >= 14 && p.y <= 486));
  for (let i = 0; i < visible.length; i++)
    for (let j = i + 1; j < visible.length; j++)
      assert.ok(Math.abs(visible[i].x - visible[j].x) >= 30 || Math.abs(visible[i].y - visible[j].y) >= 34);
});
test('zooming to a previously decluttered site reveals it and offscreen sites do not take slots', () => {
  assert.deepEqual(
    visibleSpecialMarkers(
      [
        { id: 40, x: 100, y: 100 },
        { id: 129, x: 101, y: 101 },
      ],
      300,
      300,
      129,
    ).map((p) => p.id),
    [129],
  );
  assert.deepEqual(
    visibleSpecialMarkers(
      [
        { id: 40, x: -100, y: 100 },
        { id: 129, x: 150, y: 150 },
      ],
      300,
      300,
      0,
    ).map((p) => p.id),
    [129],
  );
  assert.deepEqual(visibleSpecialMarkers([], 300, 300, 0), []);
});
