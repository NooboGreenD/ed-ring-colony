import test from 'node:test';
import assert from 'node:assert/strict';
import { developmentMap, developmentRoute, DEVELOPMENT_CARD } from '../../src/lib/colonialDevelopmentTree.ts';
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
const rectangle = (p) => ({
  left: p.x - DEVELOPMENT_CARD.width / 2,
  right: p.x + DEVELOPMENT_CARD.width / 2,
  top: p.y - DEVELOPMENT_CARD.height / 2,
  bottom: p.y + DEVELOPMENT_CARD.height / 2,
});

test('research branches have distinct labelled lanes, forward local dependencies and terminal passive nodes', () => {
  const source = items(),
    before = structuredClone(source),
    plan = developmentMap(source);
  assert.deepEqual(
    plan.branches.map((b) => b.id),
    ['civil', 'industry', 'navy', 'stellar'],
  );
  assert.equal(Object.keys(plan.nodes).length, 27);
  for (const branch of plan.branches) {
    for (const item of source.filter((i) => i.branch === branch.id)) {
      const node = plan.nodes[item.id],
        box = rectangle(node);
      assert.ok(box.left >= 20 && box.right <= plan.width - 20);
      assert.ok(box.top > branch.top + 45 && box.bottom < branch.bottom - 40);
      if (item.keystone) assert.ok(node.stage >= 3);
      for (const dep of item.prerequisites) {
        if (source.find((i) => i.id === dep.id).branch === item.branch)
          assert.ok(plan.nodes[dep.id].stage < node.stage);
      }
    }
  }
  for (let i = 1; i < plan.branches.length; i++)
    assert.ok(plan.branches[i - 1].bottom < plan.branches[i].top);
  const boxes = Object.values(plan.nodes).map(rectangle);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j];
      assert.ok(a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top);
    }
  assert.deepEqual(source, before);
});
test('learning ranks and increasing dependency thresholds never shuffles nodes or lane sizes', () => {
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
  assert.equal(after.width, before.width);
  assert.equal(after.height, before.height);
  for (const [id, node] of Object.entries(before.nodes))
    assert.deepEqual({ ...after.nodes[id], ranks: [] }, { ...node, ranks: [] });
});
test('filtering a branch preserves horizontal stages, relative row order and rank coordinates', () => {
  const source = items(),
    all = developmentMap(source);
  for (const branch of all.branches) {
    const single = developmentMap(source.filter((i) => i.branch === branch.id));
    for (const item of source.filter((i) => i.branch === branch.id)) {
      const a = all.nodes[item.id],
        b = single.nodes[item.id],
        offset = branch.top - single.branches[0].top;
      assert.equal(a.x, b.x);
      assert.equal(a.y - offset, b.y);
      assert.equal(a.stage, b.stage);
      for (let r = 0; r < a.ranks.length; r++) {
        assert.equal(a.ranks[r].x, b.ranks[r].x);
        assert.equal(a.ranks[r].y - offset, b.ranks[r].y);
      }
    }
  }
});
test('local dependency routes stay orthogonal and never cut through other node cards', () => {
  const source = items(),
    plan = developmentMap(source);
  for (const branch of plan.branches) {
    const local = source.filter((i) => i.branch === branch.id);
    for (const [rail, item] of local.entries())
      for (const dep of item.prerequisites) {
        if (!local.some((p) => p.id === dep.id)) continue;
        const path = developmentRoute(plan.nodes[dep.id], plan.nodes[item.id], branch.bottom, rail);
        assert.ok(!/[CQ]/.test(path));
        const coordinates = [];
        let x = 0,
          y = 0;
        for (const token of path.matchAll(/([MHV])(-?\d+(?:\.\d+)?)(?: (-?\d+(?:\.\d+)?))?/g)) {
          if (token[1] === 'M') {
            x = +token[2];
            y = +token[3];
          } else if (token[1] === 'H') x = +token[2];
          else y = +token[2];
          coordinates.push({ x, y });
        }
        for (let n = 1; n < coordinates.length; n++) {
          const a = coordinates[n - 1],
            b = coordinates[n];
          for (const other of source.filter((i) => i.id !== item.id && i.id !== dep.id)) {
            const box = rectangle(plan.nodes[other.id]);
            const cross =
              a.y === b.y
                ? a.y > box.top &&
                  a.y < box.bottom &&
                  Math.max(a.x, b.x) > box.left &&
                  Math.min(a.x, b.x) < box.right
                : a.x > box.left &&
                  a.x < box.right &&
                  Math.max(a.y, b.y) > box.top &&
                  Math.min(a.y, b.y) < box.bottom;
            assert.equal(cross, false, `${dep.id}→${item.id} crosses ${other.id}`);
          }
        }
      }
  }
});
test('empty and independent campaign trees need no artificial central connections', () => {
  assert.deepEqual(developmentMap([]).nodes, {});
  const plan = developmentMap([
    { id: 'a', branch: 'campaign', max: 3, rank: 1 },
    { id: 'b', branch: 'campaign', max: 3, rank: 0 },
  ]);
  assert.equal(plan.branches.length, 1);
  assert.ok(Object.values(plan.nodes).every((n) => n.stage === 0));
  assert.equal(plan.nodes.a.ranks.filter((r) => r.state === 'learned').length, 1);
});
