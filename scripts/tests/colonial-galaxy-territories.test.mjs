import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GALAXY,
  GALAXY_ROUTES,
  GALAXY_NEIGHBORS,
  STARTER_IDS,
  CORE_ID,
  ARM_CROSSINGS,
  CORE_ROUTES,
} from '../../src/lib/colonialGalaxyMap.ts';
import { buildInfluence, influenceCell } from '../../src/lib/colonialGalaxyInfluence.ts';
import { PLAYER_COLORS, NEUTRAL_COLOR } from '../../src/lib/colonialGalaxyPalette.ts';
test('20 starts are well separated across the disk, two per arm, rather than on a rim ring', () => {
  const nearest = STARTER_IDS.map((a) =>
    Math.min(
      ...STARTER_IDS.filter((b) => a !== b).map(
        (b) => Math.hypot(GALAXY[a].x - GALAXY[b].x, GALAXY[a].y - GALAXY[b].y) / 14,
      ),
    ),
  );
  assert.equal(STARTER_IDS.length, 20);
  assert.ok(Math.min(...nearest) > 55);
  assert.ok(Math.max(...nearest) / Math.min(...nearest) < 1.7);
  assert.ok(STARTER_IDS.some((id) => Math.hypot(GALAXY[id].x, GALAXY[id].y) / 14 < 40));
  assert.ok(STARTER_IDS.some((id) => Math.hypot(GALAXY[id].x, GALAXY[id].y) / 14 > 140));
  for (let arm = 0; arm < 10; arm++) {
    assert.equal(STARTER_IDS.filter((id) => GALAXY[id].arm === arm).length, 2);
    for (const type of ['trade', 'archive', 'forge', 'garden'])
      assert.ok(GALAXY.some((s) => s.arm === arm && s.special === type));
  }
  for (let band = 0; band < 4; band++)
    assert.ok(
      GALAXY.filter((s) => s.special && Math.min(3, Math.floor(Math.hypot(s.x, s.y) / 14 / 42)) === band)
        .length > 10,
    );
});
test('every arm has just two corridors to each neighbor and all connect through a capturable central hub', () => {
  assert.equal(GALAXY[CORE_ID].x, 0);
  assert.equal(GALAXY[CORE_ID].y, 0);
  assert.equal(GALAXY[CORE_ID].gateway, false);
  assert.equal(ARM_CROSSINGS.length, 20);
  assert.equal(CORE_ROUTES.length, 9);
  for (let arm = 0; arm < 10; arm++)
    assert.equal(ARM_CROSSINGS.filter(([a, b]) => [GALAXY[a].arm, GALAXY[b].arm].includes(arm)).length, 4);
  assert.equal(new Set([CORE_ID, ...GALAXY_NEIGHBORS[CORE_ID]].map((id) => GALAXY[id].arm)).size, 10);
  const outer = new Set(ARM_CROSSINGS.map(([a, b]) => `${a}/${b}`));
  const graph = GALAXY.map(() => []);
  for (const [a, b] of GALAXY_ROUTES)
    if (!outer.has(`${a}/${b}`)) {
      graph[a].push(b);
      graph[b].push(a);
    }
  const seen = new Set([CORE_ID]),
    queue = [CORE_ID];
  for (const id of queue)
    for (const n of graph[id])
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
  assert.equal(seen.size, GALAXY.length, 'center alone must connect the entire disk');
});
function row(id, color = 0, name = 'Pilot') {
  return { id, color, name, relation: 'rival', garrison: 1, development: 1, shieldUntil: 0, version: 1 };
}
test('influence has exact shared borders, never covers neutral holes or arbitrary space, and labels actual systems', () => {
  const a = 0,
    b = GALAXY.filter((s) => s.id !== a).reduce(
      (best, s) =>
        Math.hypot(s.x - GALAXY[a].x, s.y - GALAXY[a].y) <
        Math.hypot(GALAXY[best].x - GALAXY[a].x, GALAXY[best].y - GALAXY[a].y)
          ? s.id
          : best,
      1,
    );
  const one = buildInfluence([row(a)]),
    two = buildInfluence([row(a), row(b)]),
    rivals = buildInfluence([row(a), row(b, 1, 'Other')]);
  const edges = (regions) => regions.reduce((n, r) => n + (r.borderPath.match(/M/g) ?? []).length, 0);
  assert.ok(edges(two) < edges(rivals), 'same-owner internal edge is removed, rival border kept');
  assert.equal(two.length, 1);
  assert.equal(rivals.length, 2);
  assert.equal(two[0].count, 2);
  assert.ok(one[0].triangles.length > 0);
  assert.ok(one[0].lines.length > 0);
  for (const id of [a, b, CORE_ID, 2610])
    for (const [x, y] of influenceCell(id)) {
      assert.ok(Math.abs(x - GALAXY[id].x) <= 42.00001);
      assert.ok(Math.abs(y - GALAXY[id].y) <= 42.00001);
    }
  for (const label of two[0].labels) assert.ok([a, b].includes(label.id));
  assert.equal(buildInfluence([{ ...row(a), relation: 'neutral', color: NEUTRAL_COLOR }]).length, 0);
  assert.equal(new Set(PLAYER_COLORS).size, 15);
});

test('all owned systems keep their outlines beyond the previous 1000-halo cap with bounded labels', () => {
  const rows = GALAXY.slice(0, 1600).map((s) => row(s.id, s.id % 15, `Pilot ${s.id % 15}`));
  const regions = buildInfluence(rows);
  assert.equal(regions.length, 15);
  assert.equal(
    regions.reduce((n, r) => n + r.count, 0),
    1600,
  );
  assert.ok(regions.every((r) => r.lines.length > 0 && r.labels.length <= 3));
});

test('clock-only snapshots reuse territory geometry; public identity and ownership changes invalidate it', () => {
  const initial = buildInfluence([row(0)]);
  assert.equal(buildInfluence([{ ...row(0), garrison: 4, development: 3, version: 7 }]), initial);
  const renamed = buildInfluence([row(0, 0, 'Published pilot')]);
  assert.notEqual(renamed, initial);
  assert.equal(renamed[0].name, 'Published pilot');
  assert.equal(buildInfluence([{ ...row(0), relation: 'neutral' }]).length, 0);
});
