import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GALAXY,
  GALAXY_NEIGHBORS,
  SHIFT_MS,
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  empireDevelopmentYield,
  empireShiftIncome,
  advanceDueEmpire,
  empireProduction,
} from '../../src/lib/colonialGalaxy.ts';
import {
  FRONTIER_RESEARCH,
  FRONTIER_SKILLS,
  frontierYield,
} from '../../src/lib/colonialFrontier.ts';
import {
  OUTPOST_MODULES,
  outpostIncome,
  outpostModuleCost,
  validOutposts,
} from '../../src/lib/colonialOutposts.ts';
import {
  GALACTIC_REGIONS,
  SYSTEM_REGION,
  regionAt,
  regionVertices,
  sectorControl,
  influenceIncome,
  publicInfluenceRows,
} from '../../src/lib/colonialSectors.ts';
import { nextEvent } from '../../src/lib/colonialGame.ts';
import { freshFleet, validFleet, fleetBattle } from '../../src/lib/colonialFleet.ts';
import {
  fleetAvailable,
  selectedTaskForce,
  taskForcePower,
} from '../../src/lib/colonialFleetOrders.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const now = 1000000,
  user = 'alice';
const rows = () =>
  GALAXY.map((s) => ({
    id: s.id,
    owner: null,
    garrison: 0,
    development: 1,
    shieldUntil: 0,
    version: 1,
  }));
function funded() {
  const p = freshEmpire(40000);
  p.colony.stock = {
    credits: 100000,
    ore: 100000,
    alloy: 100000,
    parts: 100000,
    supplies: 100000,
    data: 100000,
  };
  return p;
}
const run = (p, command, sectors = rows(), extra = {}) =>
  applyEmpire(p, command, { user, sectors, now, ...extra });

test('24 research and 24 skills have real additive bounded effects and enforced prerequisite chains', () => {
  assert.equal(Object.keys(FRONTIER_RESEARCH).length, 24);
  assert.equal(Object.keys(FRONTIER_SKILLS).length, 24);
  for (const [id, meta] of Object.entries(FRONTIER_RESEARCH)) {
    const p = funded();
    const before = structuredClone(p);
    assert.throws(() => run(p, { op: 'research', tech: id }));
    assert.deepEqual(p, before);
    p.tech[meta.parent] = 1;
    const baseline = empireDevelopmentYield(p).gain;
    const next = run(p, { op: 'research', tech: id }).profile;
    assert.equal(next.tech[id], 1);
    assert.equal(
      empireDevelopmentYield(next).gain[meta.resource] - baseline[meta.resource],
      meta.amount,
    );
    assert.ok(restoreEmpire(next));
  }
  for (const [id, meta] of Object.entries(FRONTIER_SKILLS)) {
    const p = funded();
    assert.throws(() => run(p, { op: 'skill', skill: id }));
    p.skills = { [meta.parent]: 1 };
    const baseline = frontierYield(p);
    const next = run(p, { op: 'skill', skill: id }).profile;
    assert.equal(next.skills[id], 1);
    assert.equal(frontierYield(next)[meta.resource] - baseline[meta.resource], meta.amount);
    assert.ok(restoreEmpire(next));
  }
});
test('legacy documents gain zero research, preserve all progress and reject forged module/order fields', () => {
  const p = funded();
  for (const id of Object.keys(FRONTIER_RESEARCH)) delete p.tech[id];
  const old = structuredClone(p),
    restored = restoreEmpire(p);
  assert.ok(restored);
  for (const id of Object.keys(FRONTIER_RESEARCH)) assert.equal(restored.tech[id], 0);
  assert.deepEqual(p, old);
  assert.equal(restored.xp, old.xp);
  assert.deepEqual(restored.colony, old.colony);
  for (const outposts of [
    null,
    [],
    { '-1': {} },
    { 26110: {} },
    { '01': {} },
    { 0: { science: 4 } },
    { 0: { science: 1.5 } },
    { 0: { stock: 10 } },
  ]) {
    assert.equal(validOutposts(outposts), false);
    assert.equal(restoreEmpire({ ...restored, outposts }), null);
  }
  const head = { version: 1, worldVersion: 1 };
  for (const raw of [
    { op: 'outpost', sector: 0, module: 'science', rank: 3 },
    { op: 'outpost', sector: 0, module: '__proto__' },
    { op: 'outpost', sector: -1, module: 'science' },
    {
      op: 'fleetPlan',
      plan: {
        ships: { frigate: -1, cruiser: 0, carrier: 0, titan: 0 },
        formation: 'balanced',
        home: null,
      },
    },
    { op: 'fleetPlan', plan: { ships: freshFleet().ships, formation: 'win', home: null } },
  ])
    assert.throws(() => parseGalaxyCommand({ ...head, ...raw }));
});
test('district purchases are colony-specific, paid once, infrastructure-gated and owner-only', () => {
  const sectors = rows(),
    p = funded();
  sectors[0].owner = user;
  sectors[4].owner = user;
  let next = p;
  for (const module of Object.keys(OUTPOST_MODULES)) {
    const before = structuredClone(next.colony.stock),
      cost = outpostModuleCost(0);
    next = run(next, { op: 'outpost', sector: 0, module }, sectors).profile;
    assert.equal(next.outposts[0][module], 1);
    assert.equal(next.outposts[4], undefined);
    for (const [key, value] of Object.entries(cost))
      assert.equal(before[key] - next.colony.stock[key], value);
    assert.throws(() => run(next, { op: 'outpost', sector: 0, module }, sectors), /инфраструктуру/);
  }
  const gain = outpostIncome(next, [0]);
  assert.equal(gain[GALAXY[0].resource], GALAXY[0].richness);
  assert.equal(gain.supplies, 3);
  assert.equal(gain.data, 2);
  assert.ok(Object.values(outpostIncome(next, [4])).every((v) => v === 0));
  assert.ok(restoreEmpire(next));
  sectors[0].development = 3;
  for (let i = 0; i < 2; i++)
    next = run(next, { op: 'outpost', sector: 0, module: 'science' }, sectors).profile;
  assert.throws(
    () => run(next, { op: 'outpost', sector: 0, module: 'science' }, sectors),
    /максимального/,
  );
  const before = structuredClone(next);
  sectors[0].owner = 'bob';
  assert.throws(
    () => run(next, { op: 'outpost', sector: 0, module: 'extraction' }, sectors),
    /только свою/,
  );
  assert.deepEqual(next, before);
  assert.ok(Object.values(empireShiftIncome(next, []).bonus).every((n) => n === 0));
});
test('abandoning a colony destroys only its own districts without refunds or changing home', () => {
  const sectors = rows(),
    p = funded();
  sectors[0].owner = user;
  sectors[4].owner = user;
  p.outposts = { 0: { science: 2 }, 4: { extraction: 1 } };
  const next = run(p, { op: 'sector', mode: 'abandon', sector: 0, strength: 1 }, sectors);
  assert.equal(next.profile.outposts[0], undefined);
  assert.deepEqual(next.profile.outposts[4], p.outposts[4]);
  assert.deepEqual(next.profile.colony.stock, p.colony.stock);
  assert.equal(next.sector.owner, null);
});
test('geographic sectors partition all 26110 stable system IDs exactly once', () => {
  const all = GALACTIC_REGIONS.flatMap((s) => s.systems);
  assert.equal(all.length, GALAXY.length);
  assert.equal(new Set(all).size, GALAXY.length);
  for (const region of GALACTIC_REGIONS)
    for (const id of region.systems) {
      assert.equal(SYSTEM_REGION[id], region.id);
      assert.deepEqual(regionAt(GALAXY[id].x,GALAXY[id].y),{q:region.q,r:region.r});
      const vertices=regionVertices(region), point=GALAXY[id];
      for(let i=0;i<6;i++) {
        const [x,y]=vertices[i], [nx,ny]=vertices[(i+1)%6];
        assert.ok((nx-x)*(point.y-y)-(ny-y)*(point.x-x)>=-1e-6,'system inside its displayed hex');
      }
    }
});
test('80% uses ALL systems; any rival vetoes influence, removal restores it; no ownership/XP transfer', () => {
  const sectors = rows(),
    before = structuredClone(sectors);
  const region = GALACTIC_REGIONS.find((s) => s.systems.length >= 10 && s.systems.length % 5 === 0);
  const threshold = region.systems.length * 0.8;
  for (const id of region.systems.slice(0, threshold - 1)) sectors[id].owner = user;
  const read = () => sectorControl(sectors).find((s) => s.id === region.id);
  assert.equal(read().owner, null);
  sectors[region.systems[threshold - 1]].owner = user;
  assert.equal(read().owner, user);
  const bonus = influenceIncome(sectors, user);
  assert.ok(bonus.regions.includes(region.id));
  sectors[region.systems[threshold]].owner = 'bob';
  assert.equal(read().owner, null);
  assert.equal(read().contested, true);
  assert.ok(!influenceIncome(sectors, user).regions.includes(region.id));
  sectors[region.systems[threshold]].owner = null;
  assert.equal(read().owner, user);
  assert.equal(sectors.filter((s) => s.owner === user).length, threshold);
  for (const s of sectors) assert.equal(s.version, before[s.id].version);
  const freshWorld = rows();
  assert.ok(!influenceIncome(freshWorld, user).regions.length);
});
test('friendly neighbours yield only primary resources, cap at two, and public/server control agree', () => {
  const sectors = rows(),
    ids = [0, ...GALAXY_NEIGHBORS[0].slice(0, 4)];
  ids.forEach((id) => (sectors[id].owner = user));
  const expected = { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  for (const id of ids)
    expected[GALAXY[id].resource] += Math.min(
      2,
      GALAXY_NEIGHBORS[id].filter((n) => ids.includes(n)).length,
    );
  assert.deepEqual(influenceIncome(sectors, user).gain, expected);
  const projected = publicInfluenceRows(
    sectors.map((s) => ({ ...s, relation: s.owner === user ? 'own' : 'neutral', color: 0 })),
  );
  assert.deepEqual(influenceIncome(projected, '0').gain, expected);
});
test('new districts/research/skills and influence settle identically for online and offline shifts', () => {
  const sectors = rows(),
    p = funded();
  const region = GALACTIC_REGIONS.find((s) => s.systems.length >= 10);
  region.systems
    .slice(0, Math.ceil(region.systems.length * 0.8))
    .forEach((id) => (sectors[id].owner = user));
  p.outposts = { [region.systems[0]]: { extraction: 2, science: 3, logistics: 2 } };
  Object.keys(FRONTIER_RESEARCH).forEach((id) => (p.tech[id] = 3));
  p.skills = Object.fromEntries(Object.keys(FRONTIER_SKILLS).map((id) => [id, 2]));
  for (const key of Object.keys(p.colony.stock)) p.colony.stock[key] = 10000;
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  const stockBefore = structuredClone(p.colony.stock);
  const preview = empireProduction(
    p,
    sectors.filter((s) => s.owner === user),
    { rows: sectors, user },
  );
  const shifted = run(p, { op: 'action', action: { type: 'advance' } }, sectors, {
    training: true,
  }).profile;
  for (const key of Object.keys(stockBefore))
    assert.equal(shifted.colony.stock[key] - stockBefore[key], preview.net[key]);
  const end = now + 23 * SHIFT_MS;
  const offline = advanceDueEmpire(p, now, end, { user, sectors });
  let online = p;
  for (let i = 0; i < 24; i++)
    online = advanceDueEmpire(online, now + i * SHIFT_MS, now + i * SHIFT_MS, {
      user,
      sectors,
    }).profile;
  assert.deepEqual(offline.profile, online);
  assert.ok(restoreEmpire(online));
});
test('fleet allocation selects real ships, saves no forged units and reserves survivors while returning', () => {
  const sectors = rows(),
    p = funded(),
    defender = funded();
  sectors[0].owner = user;
  sectors[4].owner = 'bob';
  sectors[4].garrison = 1;
  p.fleet = freshFleet();
  p.fleet.ships.frigate = 10;
  defender.fleet = freshFleet();
  defender.fleet.ships.frigate = 2;
  const plan = {
    ships: { frigate: 2, cruiser: 0, carrier: 0, titan: 0 },
    formation: 'balanced',
    home: 0,
  };
  const configured = run(p, { op: 'fleetPlan', plan }, sectors).profile;
  assert.equal(fleetCountSafe(selectedTaskForce(configured.fleet, now)), 2);
  assert.throws(() => run(p, { op: 'fleetPlan', plan: { ...plan, home: 4 } }, sectors), /вашей/);
  assert.throws(
    () =>
      run(
        p,
        { op: 'fleetPlan', plan: { ...plan, ships: { ...plan.ships, frigate: 11 } } },
        sectors,
      ),
    /отсутствующие/,
  );
  const result = run(configured, { op: 'battle', sector: 4 }, sectors, { defender });
  assert.equal(result.profile.fleet.ships.frigate, 9);
  assert.equal(result.profile.fleet.deployment.ships.frigate, 1);
  assert.equal(fleetAvailable(result.profile.fleet, now).frigate, 8);
  assert.equal(fleetAvailable(result.profile.fleet, result.profile.expeditionReadyAt).frigate, 9);
  assert.ok(restoreEmpire(result.profile));
  assert.ok(restoreEmpire(result.defender));
  assert.throws(() => run(result.profile, { op: 'fleetPlan', plan }, sectors), /возвращения/);
  assert.throws(
    () => run(result.profile, { op: 'battle', sector: 4 }, sectors, { defender: result.defender }),
    /возвращается/,
  );
});
const fleetCountSafe = (f) => Object.values(f.ships).reduce((a, b) => a + b, 0);
test('formations have explicit tradeoffs, deployment metadata is bounded, legacy fleets still restore', () => {
  const fleet = freshFleet();
  fleet.ships.frigate = 10;
  const line = taskForcePower(fleet, 0, 0),
    spear = taskForcePower(fleet, 0, 0, 'spearhead'),
    sphere = taskForcePower(fleet, 0, 0, 'screen');
  assert.ok(spear.attack > line.attack && spear.defense < line.defense);
  assert.ok(sphere.attack < line.attack && sphere.defense > line.defense);
  assert.ok(validFleet(fleet));
  for (const deployment of [
    { ships: { ...fleet.ships, frigate: 11 }, returnsAt: now, target: 4, home: 0 },
    { ships: fleet.ships, returnsAt: NaN, target: 4, home: 0 },
    { ships: fleet.ships, returnsAt: now, target: 26110, home: 0 },
  ])
    assert.equal(validFleet({ ...fleet, deployment }), false);
  const defender = freshFleet();
  defender.ships.frigate = 4;
  const a = structuredClone(fleet),
    b = structuredClone(fleet);
  fleetBattle(
    a,
    structuredClone(defender),
    { weapons: 0, armor: 0, formation: 'spearhead' },
    { weapons: 0, armor: 0 },
    2,
  );
  fleetBattle(
    b,
    structuredClone(defender),
    { weapons: 0, armor: 0, formation: 'screen' },
    { weapons: 0, armor: 0 },
    2,
  );
  assert.ok(b.ships.frigate >= a.ships.frigate);
});

test('a named fleet base cannot launch across disconnected ownership pockets or after its loss', async () => {
  const { fleetSupplyRoute } = await import('../../src/lib/colonialFleetOrders.ts');
  const plan = {
    ships: { frigate: 1, cruiser: 0, carrier: 0, titan: 0 },
    formation: 'balanced',
    home: 0,
  };
  assert.deepEqual(fleetSupplyRoute(plan, 4, [0]), [0]);
  assert.equal(fleetSupplyRoute(plan, 4, []), null);
  const remote = GALAXY.find((s) => s.id !== 4 && !GALAXY_NEIGHBORS[4].includes(s.id)).id;
  assert.equal(fleetSupplyRoute({ ...plan, home: remote }, 4, [0, remote]), null);
  const sectors = rows(),
    p = funded();
  sectors[0].owner = user;
  sectors[4].owner = 'bob';
  sectors[remote].owner = user;
  p.fleet = freshFleet();
  p.fleet.ships.frigate = 1;
  p.fleet.plan = { ...plan, home: remote };
  const before = structuredClone(p);
  assert.throws(
    () => run(p, { op: 'battle', sector: 4 }, sectors, { defender: funded() }),
    /опорной базы/,
  );
  assert.deepEqual(p, before);
});

test('returning ships and their commander do not defend a second battle; capture destroys defender districts atomically', () => {
  const sectors = rows(),
    attacker = funded(),
    defender = funded();
  sectors[4].owner = user;
  sectors[0].owner = 'bob';
  sectors[0].garrison = 1;
  attacker.fleet = freshFleet();
  attacker.fleet.ships.cruiser = 5;
  defender.fleet = freshFleet();
  defender.fleet.ships.frigate = 10;
  defender.fleet.commanders = [{ id: 1, specialty: 'warden', xp: 0 }];
  defender.fleet.assigned = 1;
  defender.fleet.deployment = {
    ships: { frigate: 8, cruiser: 0, carrier: 0, titan: 0 },
    returnsAt: now + 60000,
    target: 123,
    home: 0,
  };
  defender.outposts = { 0: { science: 3, bastion: 1 } };
  const result = run(attacker, { op: 'battle', sector: 0 }, sectors, { defender });
  assert.equal(result.sector.owner, user);
  assert.equal(result.defender.fleet.ships.frigate, 8);
  assert.equal(result.defender.fleet.commanders[0].xp, 0);
  assert.deepEqual(result.defender.fleet.deployment, defender.fleet.deployment);
  assert.equal(result.defender.outposts[0], undefined);
  assert.ok(restoreEmpire(result.defender));
  assert.ok(restoreEmpire(result.profile));
});

test('expired return manifests are cleared before later losses, never invalidating saved defenders', () => {
  const sectors = rows(),
    attacker = funded(),
    defender = funded();
  sectors[4].owner = user;
  sectors[0].owner = 'bob';
  sectors[0].garrison = 1;
  attacker.fleet = freshFleet();
  attacker.fleet.ships.cruiser = 5;
  defender.fleet = freshFleet();
  defender.fleet.ships.frigate = 3;
  defender.fleet.deployment = {
    ships: { frigate: 3, cruiser: 0, carrier: 0, titan: 0 },
    returnsAt: now,
    target: 123,
    home: 0,
  };
  const result = run(attacker, { op: 'battle', sector: 0 }, sectors, { defender });
  assert.ok(result.defender.fleet.ships.frigate < 3);
  assert.equal(result.defender.fleet.deployment, undefined);
  assert.ok(restoreEmpire(result.defender));
  const own = run(
    defender,
    {
      op: 'fleetPlan',
      plan: {
        ships: { frigate: 1, cruiser: 0, carrier: 0, titan: 0 },
        formation: 'balanced',
        home: null,
      },
    },
    sectors,
  );
  assert.equal(own.profile.fleet.deployment, undefined);
  assert.ok(restoreEmpire(own.profile));
});
