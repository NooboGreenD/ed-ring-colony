import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  advanceDueEmpire,
  restoreEmpire,
  sectorCost,
  sectorError,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import { GALAXY, GALAXY_NEIGHBORS } from '../../src/lib/colonialGalaxyMap.ts';
import { freshFleet } from '../../src/lib/colonialFleet.ts';
import {
  freshExploration,
  advanceScouts,
  explorationSight,
  scoutCapacity,
  SCOUT_COST,
  PIRATE_GROUPS,
  START_DISTANCE,
  pirateAt,
  hashRoll,
  RELIC_IDS,
  surveyDiscount,
  validExploration,
  pirateMap,
} from '../../src/lib/colonialExploration.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
import { achievementValues } from '../../src/lib/colonialAchievements.ts';
const rows = () =>
  GALAXY.map((s) => ({ id: s.id, owner: null, garrison: 0, development: 1, shieldUntil: 0, version: 1 }));
const user = 'alice',
  now = 1_000_000;
function funded() {
  const p = freshEmpire();
  for (const k in p.colony.stock) p.colony.stock[k] = 50000;
  p.fleet = freshFleet();
  p.tech.shipyard = 1;
  p.exploration = freshExploration();
  return p;
}
function scout(p, id = 1, location = 0) {
  p.exploration.ships.push({ id, location, mode: 'exploring', turns: 0 });
  p.exploration.nextId = Math.max(p.exploration.nextId, id + 1);
}

test('scout protocol permits bounded intents only, rejects forged routes, outcomes, discounts and progress', () => {
  for (const command of [
    { op: 'scoutBuild', sector: 0 },
    { op: 'scoutOrder', id: 1, mode: 'explore' },
    { op: 'scoutOrder', id: 1, mode: 'scrap' },
  ])
    assert.deepEqual(parseGalaxyCommand({ version: 0, worldVersion: 1, ...command }).command, command);
  for (const extra of [{ route: [0, 4] }, { surveyed: [4] }, { capacity: 10 }, { won: true }])
    assert.throws(() =>
      parseGalaxyCommand({ version: 0, worldVersion: 1, op: 'scoutBuild', sector: 0, ...extra }),
    );
  for (const id of [-1, 1.2, NaN])
    assert.throws(() =>
      parseGalaxyCommand({ version: 0, worldVersion: 1, op: 'scoutOrder', id, mode: 'explore' }),
    );
});
test('research grants capacity 1/4/7/10, building/reservation cap is enforced without mutating source', () => {
  const p = funded(),
    r = rows();
  r[0].owner = user;
  // The initial colony has no shipyard: server gate must not be bypassed.
  assert.throws(() => applyEmpire(p, { op: 'scoutBuild', sector: 0 }, { user, sectors: r, now }), /верфь/);
  for (let i = 0; i <= 3; i++) {
    p.fleet.research = Array.from({ length: i }, (_, j) => `exploration-${j + 1}`);
    assert.equal(scoutCapacity(p), 1 + i * 3);
  }
  assert.equal(validExploration(p.exploration), true);
  scout(p);
  const copy = structuredClone(p);
  advanceScouts(p, r, user, false);
  assert.equal(p.exploration.ships[0].mode, 'exploring');
  assert.equal(copy.exploration.ships[0].location, 0);
  for (const invalid of [
    { ...p.exploration, ships: Array(11).fill(p.exploration.ships[0]) },
    { ...p.exploration, surveyed: [-1] },
    { ...p.exploration, ships: [null] },
  ])
    assert.equal(validExploration(invalid), false);
});
test('scouts move one actual graph edge per economic shift, prefer free/unexplored systems, chart only one-hop rings and preserve saved state', () => {
  const p = funded(),
    r = rows();
  r[0].owner = user;
  scout(p);
  const before = structuredClone(p),
    at = 0;
  advanceScouts(p, r, user, true);
  const ship = p.exploration.ships[0];
  assert.ok(GALAXY_NEIGHBORS[at].includes(ship.location));
  assert.ok(p.exploration.surveyed.includes(ship.location));
  const visible = explorationSight(new Set(), p.exploration),
    expected = new Set([ship.location, ...GALAXY_NEIGHBORS[ship.location]]);
  assert.deepEqual(visible, expected);
  assert.ok(restoreEmpire(p));
  assert.equal(before.exploration.surveyed.length, 0);
  const old = ship.location;
  advanceScouts(p, r, user, true);
  assert.ok(GALAXY_NEIGHBORS[old].includes(ship.location));
  assert.notEqual(ship.location, at);
  assert.equal(achievementValues(p).surveyed, p.exploration.surveyed.length);
});
test('post-build ship is idle, yard outages pause construction and docking repairs take two shifts', () => {
  const p = funded(),
    r = rows();
  r[0].owner = user;
  scout(p);
  const ship = p.exploration.ships[0];
  ship.mode = 'building';
  ship.turns = 2;
  advanceScouts(p, r, user, false);
  assert.equal(ship.turns, 2);
  advanceScouts(p, r, user, true);
  assert.equal(ship.turns, 1);
  advanceScouts(p, r, user, true);
  assert.equal(ship.mode, 'idle');
  assert.equal(p.exploration.built, 1);
  ship.mode = 'returning';
  advanceScouts(p, r, user, true);
  assert.equal(ship.mode, 'repair');
  assert.equal(ship.turns, 2);
  advanceScouts(p, r, user, true);
  assert.equal(ship.turns, 1);
  advanceScouts(p, r, user, true);
  assert.equal(ship.mode, 'idle');
});
test('seeded pirates form distinct 1–2-system groups at 10–12 graph hops and never occupy developed/owned/relic systems', () => {
  const r = rows(),
    ids = new Set();
  assert.ok(PIRATE_GROUPS.length > 10);
  for (const group of PIRATE_GROUPS) {
    assert.ok(group.systems.length >= 1 && group.systems.length <= 2);
    if (group.systems.length === 2) assert.ok(GALAXY_NEIGHBORS[group.systems[0]].includes(group.systems[1]));
    for (const id of group.systems) {
      assert.ok(!ids.has(id));
      ids.add(id);
      assert.ok(START_DISTANCE[id] >= 10 && START_DISTANCE[id] <= 12);
      assert.ok(!RELIC_IDS.includes(id));
      assert.ok(pirateAt(id, r));
      r[id].owner = user;
      assert.equal(pirateAt(id, r), undefined);
      r[id].owner = null;
      r[id].version = 2;
      assert.equal(pirateAt(id, r), undefined);
    }
  }
  const map = pirateMap({ sectors: rows().map((s) => ({ ...s, relation: 'neutral' })) });
  assert.ok(map.sectors.some((s) => s.pirate && s.color === 16));
});
test('unknown pirate collision can kill or escape deterministically, known positions are subsequently avoided', () => {
  const r = rows(),
    target = PIRATE_GROUPS[0].systems[0],
    origin = GALAXY_NEIGHBORS[target].find((id) => !pirateAt(id, r));
  assert.notEqual(origin, undefined);
  for (const escape of [true, false]) {
    const p = funded();
    r[origin].owner = user;
    let id = 1;
    while (hashRoll(id + target, p.colony.cycle) < 0.15 !== escape) id++;
    scout(p, id, origin);
    p.exploration.knownPirates = GALAXY_NEIGHBORS[origin].filter((n) => n !== target);
    p.exploration.surveyed = GALAXY_NEIGHBORS[origin].filter((n) => n !== target);
    advanceScouts(p, r, user, true);
    assert.ok(p.exploration.knownPirates.includes(target));
    if (escape) {
      assert.equal(p.exploration.escaped, 1);
      assert.equal(p.exploration.ships[0].mode, 'returning');
      advanceScouts(p, r, user, true);
      assert.equal(p.exploration.ships[0].location, origin);
      assert.equal(p.exploration.ships[0].mode, 'repair');
    } else {
      assert.equal(p.exploration.lost, 1);
      assert.equal(p.exploration.ships.length, 0);
    }
  }
  const p = funded();
  scout(p, 1, origin);
  p.exploration.knownPirates = [target];
  advanceScouts(p, r, user, true);
  assert.notEqual(p.exploration.ships[0].location, target);
});
test('surveyed claims cost exactly 30% less, preview and server agree; repeat scans cannot stack', () => {
  const p = funded(),
    r = rows(),
    target = GALAXY_NEIGHBORS[0][0];
  r[0].owner = user;
  p.exploration.surveyed = [target];
  const command = { op: 'sector', mode: 'claim', sector: target, strength: 1 };
  const price = sectorCost(command, r[target], surveyDiscount(p, target));
  assert.deepEqual(price, { credits: 84, alloy: 21, parts: 9 });
  const next = applyEmpire(p, command, { user, sectors: r, now });
  for (const k in price) assert.equal(p.colony.stock[k] - next.profile.colony.stock[k], price[k]);
  assert.equal(surveyDiscount(p, 0), 0);
  assert.ok(Math.abs(surveyDiscount(p, target, 20) - 44) < 1e-9);
});
test('pirate attacks require adjacent colony and real ships, victory consumes fleet resources and globally clears the contested system', () => {
  const r = rows(),
    p = funded(),
    target = PIRATE_GROUPS[0].systems[0],
    base = GALAXY_NEIGHBORS[target][0];
  assert.throws(() => applyEmpire(p, { op: 'battle', sector: target }, { user, sectors: r, now }), /границ/);
  r[base].owner = user;
  assert.throws(
    () => applyEmpire(p, { op: 'battle', sector: target }, { user, sectors: r, now }),
    /боевой флот/,
  );
  p.fleet.ships.titan = 10;
  const original = structuredClone(p),
    result = applyEmpire(p, { op: 'battle', sector: target }, { user, sectors: r, now });
  assert.equal(result.profile.fleet.lastBattle.won, true);
  assert.equal(result.profile.exploration.victories, 1);
  assert.equal(result.sector.owner, null);
  assert.equal(result.sector.version, 2);
  r[target] = result.sector;
  assert.equal(pirateAt(target, r), undefined);
  assert.deepEqual(p, original);
  assert.ok(restoreEmpire(result.profile));
});
test('ten relic systems activate only on new capture, amplify production for exactly ten shifts, then release and enforce 144-shift cooldown', () => {
  assert.equal(RELIC_IDS.length, 10);
  assert.equal(GALAXY.filter((s) => s.special === 'relic').length, 10);
  const r = rows(),
    p = funded(),
    id = RELIC_IDS[0],
    base = GALAXY_NEIGHBORS[id][0];
  r[base].owner = user;
  const captured = applyEmpire(
    p,
    { op: 'sector', mode: 'claim', sector: id, strength: 1 },
    { user, sectors: r, now },
  );
  r[id] = captured.sector;
  const active = captured.profile;
  assert.equal(active.exploration.relicLeases[0].expiresAt, now + 10 * SHIFT_MS);
  assert.equal(active.exploration.relics, 1);
  const regular = structuredClone(active);
  regular.exploration.relicLeases = [];
  const boosted = advanceDueEmpire(active, now + SHIFT_MS, now + 10 * SHIFT_MS, { user, sectors: r });
  const plain = advanceDueEmpire(regular, now + SHIFT_MS, now + 10 * SHIFT_MS, { user, sectors: r });
  assert.ok(boosted.profile.colony.stock.credits > plain.profile.colony.stock.credits);
  const released = boosted.sectors.find((s) => s.id === id);
  assert.ok(released);
  assert.equal(released.owner, null);
  assert.equal(released.shieldUntil, now + 154 * SHIFT_MS);
  assert.equal(boosted.profile.exploration.relicLeases.length, 0);
  r[id] = released;
  const cmd = { op: 'sector', mode: 'claim', sector: id, strength: 1 };
  assert.match(sectorError(boosted.profile, cmd, r, user, now + 153 * SHIFT_MS), /144/);
  assert.equal(sectorError(boosted.profile, cmd, r, user, now + 154 * SHIFT_MS), null);
  assert.ok(restoreEmpire(boosted.profile));
  const legacy = advanceDueEmpire(regular, now + SHIFT_MS, now + 11 * SHIFT_MS, {
    user,
    sectors: rows().map((s) => (s.id === id ? { ...s, owner: user, shieldUntil: 0 } : s)),
  });
  assert.equal(
    legacy.sectors.some((s) => s.id === id),
    false,
    'legacy ownership must never expire implicitly',
  );
});
test('batched/offline exploration equals one-shift settlement, while repeated same cursor produces no moves', () => {
  const p = funded(),
    r = rows();
  r[0].owner = user;
  scout(p);
  const batch = advanceDueEmpire(p, now, now + 19 * SHIFT_MS, { user, sectors: r });
  let sequential = p;
  for (let i = 0; i < 20; i++)
    sequential = advanceDueEmpire(sequential, now + i * SHIFT_MS, now + i * SHIFT_MS, {
      user,
      sectors: r,
    }).profile;
  assert.deepEqual(batch.profile.exploration, sequential.exploration);
  const repeated = advanceDueEmpire(batch.profile, batch.nextShiftAt, now + 19 * SHIFT_MS, {
    user,
    sectors: r,
  });
  assert.equal(repeated.shifts, 0);
  assert.deepEqual(repeated.profile.exploration, batch.profile.exploration);
});

test('authoritative build charges once, reserves capacity during construction, survives reconnect and requires an explicit exploration order', () => {
  const p = funded(),
    r = rows();
  r[0].owner = user;
  p.colony.sites[0] = 'factory';
  p.colony.sites[1] = 'solar';
  p.colony.levels[1] = 5;
  const before = structuredClone(p),
    build = applyEmpire(p, { op: 'scoutBuild', sector: 0 }, { user, sectors: r, now });
  assert.deepEqual(p, before);
  for (const k in SCOUT_COST) assert.equal(p.colony.stock[k] - build.profile.colony.stock[k], SCOUT_COST[k]);
  assert.equal(build.profile.exploration.ships[0].mode, 'building');
  assert.throws(
    () => applyEmpire(build.profile, { op: 'scoutBuild', sector: 0 }, { user, sectors: r, now }),
    /Лимит/,
  );
  const finished = advanceDueEmpire(build.profile, now + SHIFT_MS, now + 2 * SHIFT_MS, { user, sectors: r });
  assert.equal(finished.profile.exploration.ships[0].mode, 'idle');
  assert.equal(finished.profile.exploration.ships[0].location, 0);
  assert.equal(finished.profile.exploration.built, 1);
  assert.ok(restoreEmpire(finished.profile));
  const ordered = applyEmpire(
    finished.profile,
    { op: 'scoutOrder', id: 1, mode: 'explore' },
    { user, sectors: r, now: now + 2 * SHIFT_MS },
  );
  const next = advanceDueEmpire(ordered.profile, finished.nextShiftAt, finished.nextShiftAt, {
    user,
    sectors: r,
  });
  assert.ok(GALAXY_NEIGHBORS[0].includes(next.profile.exploration.ships[0].location));
  const scrapped = applyEmpire(
    next.profile,
    { op: 'scoutOrder', id: 1, mode: 'scrap' },
    { user, sectors: r, now: now + 3 * SHIFT_MS },
  );
  assert.equal(scrapped.profile.exploration.ships.length, 0);
});

test('ten autonomous scouts can settle 144 offline shifts with bounded state and no skipped graph edges', () => {
  const p = funded(),
    r = rows();
  r[0].owner = user;
  p.fleet.research = ['exploration-1', 'exploration-2', 'exploration-3'];
  for (let id = 1; id <= 10; id++) scout(p, id);
  const before = structuredClone(p),
    result = advanceDueEmpire(p, now, now + 143 * SHIFT_MS, { user, sectors: r });
  assert.equal(result.shifts, 144);
  assert.deepEqual(p, before);
  assert.ok(result.profile.exploration.ships.length <= 10);
  assert.ok(result.profile.exploration.reports.length <= 30);
  assert.ok(restoreEmpire(result.profile));
  assert.ok(result.profile.exploration.surveyed.length > 100);
  assert.ok(result.profile.exploration.surveyed.length <= 1440);
  for (const ship of result.profile.exploration.ships)
    if (ship.previous !== undefined) assert.ok(GALAXY_NEIGHBORS[ship.previous].includes(ship.location));
});

test('main flotilla interpolates each connection in 3D, never the direct start-to-finish chord', async () => {
  const { fleetMapPose } = await import('../../src/lib/colonialFleetManeuvers.ts');
  const a = 0,
    b = GALAXY_NEIGHBORS[a][0],
    c = GALAXY_NEIGHBORS[b].find((id) => id !== a),
    fleet = freshFleet();
  fleet.voyage = {
    route: [a, b, c],
    ships: { frigate: 1, cruiser: 0, carrier: 0, titan: 0 },
    startedAt: 1000,
    arrivesAt: 21000,
  };
  for (const [at, from, to, t] of [
    [6000, a, b, 0.5],
    [11000, b, c, 0],
    [16000, b, c, 0.5],
    [21000, b, c, 1],
  ]) {
    const pose = fleetMapPose(fleet, at);
    for (const [key, field] of [
      ['x', 'x'],
      ['y', 'y'],
      ['height', 'height'],
    ])
      assert.ok(
        Math.abs(pose[key] - (GALAXY[from][field] + (GALAXY[to][field] - GALAXY[from][field]) * t)) < 1e-9,
      );
  }
});

test('red pirate influence stays grouped into one/two-system fleets instead of merging all NPCs into one empire', async () => {
  const { buildInfluence } = await import('../../src/lib/colonialGalaxyInfluence.ts');
  const first = PIRATE_GROUPS.slice(0, 4),
    selected = new Set(first.flatMap((g) => g.systems));
  const map = pirateMap({
    sectors: rows().map((s) => ({ ...s, relation: 'neutral', color: 15, name: 'Свободная система' })),
  });
  const regions = buildInfluence(map.sectors.filter((s) => selected.has(s.id)));
  assert.equal(regions.length, first.length);
  assert.equal(new Set(regions.map((r) => r.key)).size, regions.length);
  for (const region of regions) {
    assert.equal(region.color, 16);
    assert.ok(region.count >= 1 && region.count <= 2);
    assert.match(region.name, /Пираты/);
  }
});
