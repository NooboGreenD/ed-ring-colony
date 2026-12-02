import test from 'node:test';
import assert from 'node:assert/strict';
import { developmentMap } from '../../src/lib/colonialDevelopmentTree.ts';
import { developmentConnections } from '../../src/lib/colonialDevelopmentRoutes.ts';
import { TECH } from '../../src/lib/colonialGalaxy.ts';
import { RESEARCH_PATHS } from '../../src/lib/colonialResearchTree.ts';
import { researchDependencies, isResearchKeystone } from '../../src/lib/colonialResearchRules.ts';
import {
  EMPIRE_SKILLS,
  skillDependencies,
  isSkillKeystone,
} from '../../src/lib/colonialEmpireSkills.ts';
import { FRONTIER_SKILLS } from '../../src/lib/colonialFrontier.ts';
const research = () =>
  Object.keys(TECH).map((id) => ({
    id,
    branch: RESEARCH_PATHS[id].branch,
    rank: 0,
    max: TECH[id].max,
    keystone: isResearchKeystone(id),
    prerequisites: researchDependencies(id, 1).map((d) => ({ id: d.tech, rank: d.rank })),
  }));
const skillBranches = {
  magnate: 'civil',
  fabricator: 'industry',
  logistician: 'expedition',
  quartermaster: 'civil',
  financier: 'civil',
  expansionBoom: 'civil',
  governor: 'civil',
  scientist: 'civil',
  metallurgist: 'industry',
  engineer: 'industry',
  navigator: 'navy',
  tactician: 'navy',
  pathfinder: 'expedition',
  provisioner: 'expedition',
  scavenger: 'expedition',
  dispatcher: 'expedition',
  ...Object.fromEntries(Object.entries(FRONTIER_SKILLS).map(([id, n]) => [id, n.branch])),
};
const skills = () =>
  Object.keys(EMPIRE_SKILLS).map((id) => ({
    id,
    branch: skillBranches[id],
    rank: 0,
    max: EMPIRE_SKILLS[id].max,
    keystone: isSkillKeystone(id),
    prerequisites: skillDependencies(id).map((d) => ({ id: d.skill, rank: d.rank })),
  }));
const segments = (points) => points.slice(1).map((b, i) => ({ a: points[i], b }));
function pointDistance(p, { a, b }) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    n = dx * dx + dy * dy;
  const t = n ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / n)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function clearance(a, b) {
  if (
    cross(a.a, a.b, b.a) * cross(a.a, a.b, b.b) < 0 &&
    cross(b.a, b.b, a.a) * cross(b.a, b.b, a.b) < 0
  )
    return 0;
  return Math.min(
    pointDistance(a.a, b),
    pointDistance(a.b, b),
    pointDistance(b.a, a),
    pointDistance(b.b, a),
  );
}
for (const [name, make, count] of [
  ['research', research, 46],
  ['coordinator skills', skills, 32],
]) {
  test(`${name}: every real local prerequisite is drawn exactly once, with no thread crossings or overlaps`, () => {
    const source = make(),
      before = structuredClone(source),
      plan = developmentMap(source),
      routes = developmentConnections(source, plan);
    const expected = source
      .flatMap((i) =>
        i.prerequisites
          .filter((d) => source.find((p) => p.id === d.id)?.branch === i.branch)
          .map((d) => `${d.id}→${i.id}`),
      )
      .sort();
    assert.equal(routes.length, count);
    assert.deepEqual(routes.map((r) => `${r.from}→${r.to}`).sort(), expected);
    for (let i = 0; i < routes.length; i++)
      for (let j = i + 1; j < routes.length; j++)
        for (const a of segments(routes[i].points))
          for (const b of segments(routes[j].points))
            assert.ok(
              clearance(a, b) >= 8.999,
              `${routes[i].from}→${routes[i].to} intersects or touches ${routes[j].from}→${routes[j].to}`,
            );
    for (const r of routes) {
      assert.ok(r.points.length >= 2);
      assert.equal(r.path, r.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '));
      for (const point of r.points) {
        assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
        assert.ok(point.x > 0 && point.x < plan.width && point.y > 0 && point.y < plan.height);
      }
      for (const s of segments(r.points))
        for (const item of source.filter((i) => ![r.from, r.to].includes(i.id)))
          assert.ok(
            pointDistance(plan.nodes[item.id], s) >= 87.999,
            `${r.from}→${r.to} touches ${item.id}'s orbit`,
          );
      for (const id of [r.from, r.to]) {
        const p = id === r.from ? r.points[0] : r.points.at(-1),
          n = plan.nodes[id];
        assert.ok(Math.abs(Math.hypot(p.x - n.x, p.y - n.y) - 80) < 0.001);
      }
    }
    assert.deepEqual(source, before);
  });
  test(`${name}: purchases, rank thresholds, input ordering and filtering never reroute a thread`, () => {
    const source = make(),
      plan = developmentMap(source),
      routes = developmentConnections(source, plan);
    const changed = source
      .map((i) => ({
        ...i,
        rank: i.max,
        prerequisites: i.prerequisites.map((d) => ({ ...d, rank: 99 })),
      }))
      .reverse();
    const next = developmentMap(changed);
    assert.deepEqual(developmentConnections(changed, next), routes);
    for (const branch of plan.branches) {
      const filtered = routes.filter((r) => source.find((i) => i.id === r.to).branch === branch.id);
      assert.deepEqual(
        filtered,
        routes.filter((r) => source.find((i) => i.id === r.from).branch === branch.id),
      );
    }
  });
}
test('independent and empty campaign catalogs remain valid and acquire no invented prerequisites', () => {
  for (const source of [
    [],
    [
      { id: 'a', branch: 'campaign', rank: 0, max: 3 },
      { id: 'b', branch: 'campaign', rank: 1, max: 5 },
    ],
  ])
    assert.deepEqual(developmentConnections(source, developmentMap(source)), []);
});
