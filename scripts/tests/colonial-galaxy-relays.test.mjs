import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  restoreEmpire,
  applyEmpire,
  advanceDueEmpire,
  SHIFT_MS,
  GALAXY,
  empireShiftIncome,
  empireProduction,
  relayNetwork,
} from '../../src/lib/colonialGalaxy.ts';
import { productionReport, SITES } from '../../src/lib/colonialGame.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
import { COLONY_ORBITS, colonyOrbitPosition } from '../../src/lib/colonialColonyOrbits.ts';
const user = 'pilot';
function profile() {
  const p = freshEmpire();
  p.colony.sites[0] = 'solar';
  p.colony.levels[0] = 5;
  p.colony.sites[1] = 'solar';
  p.colony.levels[1] = 5;
  p.colony.sites[2] = 'farm';
  p.colony.levels[2] = 2;
  p.colony.sites[9] = 'relay';
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  return p;
}
const rows = () =>
  GALAXY.map((s) => ({
    id: s.id,
    owner: s.id === 0 ? user : null,
    development: 1,
    garrison: s.id === 0 ? 1 : 0,
    shieldUntil: 0,
    version: 1,
  }));
const tick = (p, sectors = rows(), now = 1000000) =>
  applyEmpire(p, { op: 'action', action: { type: 'advance' } }, { user, sectors, now, training: true })
    .profile;

test('working relay levels add 5% each, up to 75%, without increasing home production or flat economy stipend', () => {
  const p = profile();
  p.tech.economy = 2;
  assert.deepEqual(relayNetwork(p.colony), { levels: 1, percent: 5 });
  for (const site of [9, 10, 11]) {
    p.colony.sites[site] = 'relay';
    p.colony.levels[site] = 5;
  }
  assert.deepEqual(relayNetwork(p.colony), { levels: 15, percent: 75 });
  const before = structuredClone(p),
    home = productionReport(p.colony),
    report = empireProduction(p, [{ id: 0 }]);
  assert.equal(report.bonus.credits, 10);
  assert.equal(report.income.credits, home.income.credits + 10);
  assert.equal(report.income.ore, home.income.ore + 1);
  assert.deepEqual(p, before);
});
test('outpost resources, logistics and special-place bonuses are boosted, with integer remainders per resource', () => {
  const p = profile();
  p.tech.logistics = 1;
  p.tech.economy = 3;
  const ids = ['trade', 'archive', 'forge', 'garden'].map((type) => ({
    id: GALAXY.find((s) => s.special === type).id,
    development: 2,
  }));
  const off = structuredClone(p);
  off.colony.enabled[9] = false;
  const base = empireShiftIncome(off, ids),
    on = empireShiftIncome(p, ids);
  assert.deepEqual(on.outposts, base.outposts);
  for (const k of Object.keys(on.outposts)) {
    assert.equal(on.relay.gain[k], Math.floor(on.outposts[k] * 0.05));
    assert.equal(on.relay.remainder[k], (on.outposts[k] * 5) % 100);
    assert.equal(on.bonus[k] - base.bonus[k], on.relay.gain[k]);
  }
  assert.equal(on.outposts.credits, 15);
  assert.equal(on.bonus.credits, 15 + 15);
  assert.equal(on.relay.remainder.credits, 75);
});
test('small empires receive the fractional benefit: 20 shifts of 5% produce one extra ore; forecasts match settlement', () => {
  let p = profile(),
    baseline = structuredClone(p);
  baseline.colony.enabled[9] = false;
  const sectors = rows(),
    start = p.colony.stock.ore;
  for (let i = 0; i < 20; i++) {
    const predicted = empireProduction(p, [sectors[0]]),
      before = p.colony.stock.ore;
    p = tick(p, sectors, 1000000 + i * SHIFT_MS);
    baseline = tick(baseline, sectors, 1000000 + i * SHIFT_MS);
    assert.equal(p.colony.stock.ore - before, predicted.net.ore);
  }
  assert.equal(p.colony.stock.ore - start, 21);
  assert.equal(p.colony.stock.ore - baseline.colony.stock.ore, 1);
  assert.equal(p.relayRemainder.ore, 0);
  assert.ok(restoreEmpire(p));
});
test('mothballing, blackout and supply starvation stop bonuses and preserve existing fractional credit', () => {
  for (const mutate of [
    (p) => {
      p.colony.enabled[9] = false;
    },
    (p) => {
      p.colony.sites[0] = null;
      p.colony.sites[1] = null;
      p.colony.levels[9] = 5;
    },
    (p) => {
      p.colony.sites[2] = null;
      p.colony.stock.supplies = 6;
    },
  ]) {
    const p = profile();
    p.relayRemainder = { ore: 95 };
    mutate(p);
    assert.equal(relayNetwork(p.colony).percent, 0);
    const next = tick(p);
    assert.equal(next.colony.stock.ore - p.colony.stock.ore, 1);
    assert.equal(next.relayRemainder.ore, 95);
  }
  const p = profile();
  p.colony.sites[2] = null;
  p.colony.stock.supplies = 8;
  p.colony.sites[10] = 'relay';
  p.colony.levels[10] = 3;
  assert.deepEqual(relayNetwork(p.colony), { levels: 1, percent: 5 });
  assert.ok(productionReport(p.colony).idle.includes(10));
});
test('completion and freight arrivals never grant a satellite bonus one shift early, and outpost income cannot fund same-shift operation', () => {
  let p = profile();
  p.colony.sites[9] = null;
  p.colony.construction = [{ site: 9, building: 'relay', eta: 1 }];
  let n = tick(p);
  assert.equal(n.colony.sites[9], 'relay');
  assert.equal(n.relayRemainder, undefined);
  assert.equal(tick(n).relayRemainder.ore, 5);
  p = profile();
  p.colony.sites[2] = null;
  p.colony.stock.supplies = 6;
  p.colony.freight = [{ cargo: 'supplies', quantity: 20, eta: 1 }];
  n = tick(p);
  assert.equal(n.relayRemainder, undefined);
  assert.equal(tick(n).relayRemainder.ore, 5);
  p.colony.freight = [];
  p.tech.logistics = 10;
  n = tick(p);
  assert.equal(n.relayRemainder, undefined);
  assert.equal(n.colony.stock.supplies, 10);
  assert.equal(tick(n).relayRemainder.ore, 5);
});
test('offline catch-up equals sequential shifts, rejects forged carry, and old saves need no migration', () => {
  const p = profile(),
    sectors = rows(),
    before = structuredClone(p);
  const bulk = advanceDueEmpire(p, 1000000, 1000000 + 39 * SHIFT_MS, { user, sectors });
  let sequential = p;
  for (let i = 0; i < 40; i++) sequential = tick(sequential, sectors, 1000000 + i * SHIFT_MS);
  assert.deepEqual(bulk.profile, sequential);
  assert.deepEqual(p, before);
  assert.equal(restoreEmpire(freshEmpire()).relayRemainder, undefined);
  for (const invalid of [{ ore: -1 }, { ore: 100 }, { ore: 0.5 }, { ore: '50' }, { owner: 1 }, [], null])
    assert.equal(restoreEmpire({ ...p, relayRemainder: invalid }), null);
  assert.throws(() =>
    parseGalaxyCommand({
      version: 1,
      worldVersion: 1,
      op: 'research',
      tech: 'economy',
      relayRemainder: { ore: 99 },
    }),
  );
});
test('three stable, separated and inclined orbit planes preserve all 12 slot IDs and satellite-only outer slots', () => {
  assert.equal(COLONY_ORBITS.length, 3);
  const slots = COLONY_ORBITS.flatMap((o) => o.sites);
  assert.deepEqual(
    [...slots].sort((a, b) => a - b),
    Array.from({ length: 12 }, (_, i) => i),
  );
  const positions = SITES.map((_, i) => colonyOrbitPosition(i));
  assert.equal(new Set(positions.map((p) => p.position.join('/'))).size, 12);
  positions.forEach(({ orbit, position: [x, y, z] }, i) => {
    assert.ok(Math.abs(Math.hypot(x, y - orbit.height, z) - orbit.radius) < 1e-9);
    assert.equal(orbit.id === 'satellites', SITES[i].role === 'relay');
    assert.ok([x, y, z].every(Number.isFinite));
  });
  assert.ok(COLONY_ORBITS[0].radius > 3.5);
  assert.ok(COLONY_ORBITS[2].radius - COLONY_ORBITS[1].radius > 2.5);
  assert.equal(new Set(COLONY_ORBITS.map((o) => o.tilt)).size, 3);
  assert.throws(() => colonyOrbitPosition(12));
});

test('orbit labels remain separated and on-screen even with twelve coincident anchors on mobile', async () => {
  const { layoutOrbitLabels } = await import('../../src/lib/colonialOrbitLabels.ts');
  for (const width of [277, 817]) {
    const height = width < 500 ? 320 : 540;
    const anchors = Array.from({ length: 12 }, (_, id) => ({ id, x: width / 2, y: height / 2 }));
    const result = layoutOrbitLabels(anchors, width, height, 0),
      boxes = [];
    for (const a of anchors) {
      const p = result.get(a.id),
        w = p.compact && a.id !== 0 ? 36 : 120,
        x = a.x + p.dx,
        y = a.y + p.dy;
      assert.ok(x >= w / 2 && x <= width - w / 2 && y >= 13 && y <= height - 13);
      for (const b of boxes) assert.ok(Math.abs(x - b.x) >= (w + b.w) / 2 || Math.abs(y - b.y) >= 26);
      boxes.push({ x, y, w });
    }
    assert.deepEqual(result, layoutOrbitLabels(anchors, width, height, 0));
  }
});
