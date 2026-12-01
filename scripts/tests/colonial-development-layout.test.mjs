import test from 'node:test';
import assert from 'node:assert/strict';
import { developmentMap, developmentRoute } from '../../src/lib/colonialDevelopmentTree.ts';
import { TECH } from '../../src/lib/colonialGalaxy.ts';
import { RESEARCH_ORDER, RESEARCH_PATHS } from '../../src/lib/colonialResearchTree.ts';
import { researchDependencies, isResearchKeystone } from '../../src/lib/colonialResearchRules.ts';
const items = () =>
  RESEARCH_ORDER.map((id) => ({
    id,
    branch: RESEARCH_PATHS[id].branch,
    max: TECH[id].max,
    rank: 0,
    keystone: isResearchKeystone(id),
    prerequisites: researchDependencies(id, 1).map((d) => ({ id: d.tech, rank: d.rank })),
  }));
test('geometric atlas covers all research in fixed polygonal wedges and outward prerequisite tiers without cluster collisions', () => {
  const source = items(),
    before = structuredClone(source),
    plan = developmentMap(source);
  assert.equal(Object.keys(plan.nodes).length, 54);
  assert.equal(plan.width, plan.height);
  assert.deepEqual(
    plan.branches.map((b) => b.id),
    ['civil', 'industry', 'navy', 'stellar', 'supply'],
  );
  for (const item of source) {
    const node = plan.nodes[item.id],
      radius = Math.hypot(node.x - plan.center, node.y - plan.center),
      branch = plan.branches.find((b) => b.id === item.branch);
    assert.ok(Math.abs(radius - plan.radii[node.stage]) < 0.001);
    assert.ok(node.x > 80 && node.x < plan.width - 80 && node.y > 80 && node.y < plan.height - 80);
    const angle = Math.atan2(node.y - plan.center, node.x - plan.center);
    const difference = Math.atan2(Math.sin(angle - branch.angle), Math.cos(angle - branch.angle));
    assert.ok(Math.abs(difference) < plan.wedge / 2);
    if (item.keystone) assert.ok(node.stage >= 3);
    for (const dep of item.prerequisites)
      if (source.find((i) => i.id === dep.id).branch === item.branch)
        assert.ok(plan.nodes[dep.id].stage < node.stage);
    for (const rank of node.ranks)
      assert.ok(Math.abs(Math.hypot(rank.x - node.x, rank.y - node.y) - 65) < 0.001);
  }
  const nodes = Object.values(plan.nodes);
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++)
      assert.ok(Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y) > 170);
  assert.deepEqual(source, before);
});
test('buying ranks or changing prerequisite rank thresholds never changes coordinates, tier rings or sectors', () => {
  const source = items(),
    before = developmentMap(source),
    after = developmentMap(
      source.map((i) => ({
        ...i,
        rank: i.max,
        prerequisites: researchDependencies(i.id, i.max).map((d) => ({ id: d.tech, rank: d.rank })),
      })),
    );
  assert.deepEqual(after.branches, before.branches);
  assert.deepEqual(after.radii, before.radii);
  for (const id of Object.keys(before.nodes))
    assert.deepEqual({ ...after.nodes[id], ranks: [] }, { ...before.nodes[id], ranks: [] });
});
test('geometric prerequisite routes detour around all local clusters, including skipped rings', () => {
  const source = items(),
    plan = developmentMap(source);
  for (const item of source) {
    const local = source.filter((n) => n.branch === item.branch);
    for (const dep of item.prerequisites) {
      if (!local.some((p) => p.id === dep.id)) continue;
      const path = developmentRoute(
        plan.nodes[dep.id],
        plan.nodes[item.id],
        local.map((n) => plan.nodes[n.id]),
      );
      const points = [...path.matchAll(/[ML](-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => ({
        x: +m[1],
        y: +m[2],
      }));
      assert.ok(points.length >= 2);
      assert.equal(
        path,
        developmentRoute(
          plan.nodes[dep.id],
          plan.nodes[item.id],
          local.map((n) => plan.nodes[n.id]),
        ),
      );
      for (let i = 1; i < points.length; i++)
        for (const other of local.filter((n) => ![item.id, dep.id].includes(n.id))) {
          const a = points[i - 1],
            b = points[i],
            c = plan.nodes[other.id],
            norm = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
          const t = Math.max(
            0,
            Math.min(1, ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / norm),
          );
          assert.ok(
            Math.hypot(c.x - a.x - t * (b.x - a.x), c.y - a.y - t * (b.y - a.y)) >= 86.9,
            `${dep.id}→${item.id} crosses ${other.id}`,
          );
        }
    }
  }
});
test('empty and independent campaign trees remain valid without invented unlock requirements', () => {
  assert.deepEqual(developmentMap([]).nodes, {});
  const plan = developmentMap([
    { id: 'a', branch: 'campaign', max: 3, rank: 1 },
    { id: 'b', branch: 'campaign', max: 3, rank: 0 },
  ]);
  assert.equal(plan.branches.length, 1);
  assert.ok(Object.values(plan.nodes).every((n) => n.stage === 0));
  assert.equal(plan.nodes.a.ranks.filter((r) => r.state === 'learned').length, 1);
});
