import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  advanceDueEmpire,
  SHIFT_MS,
  GALAXY,
} from '../../src/lib/colonialGalaxy.ts';
import { GALAXY_NEIGHBORS } from '../../src/lib/colonialGalaxyMap.ts';
import { freshFleet, fleetPower, validFleet, fleetBattle, SHIPS } from '../../src/lib/colonialFleet.ts';
import { selectedTaskForce, fleetAvailable, fleetDefenseShips } from '../../src/lib/colonialFleetOrders.ts';
import {
  NAVY_RESEARCH,
  NAVY_BRANCHES,
  navyBonuses,
  validNavyResearch,
} from '../../src/lib/colonialNavyResearch.ts';
import {
  fleetTravelRoute,
  fleetTravelQuote,
  settleFleetVoyage,
  fleetMapPosition,
} from '../../src/lib/colonialFleetManeuvers.ts';
import { DEFAULT_BATTLE_ORDERS, validBattleRecord } from '../../src/lib/colonialTacticalBattle.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
import { freshLabSide, runBattleScenario, parseBattleScenario } from '../../src/lib/colonialBattleLab.ts';
const now = 1000000,
  user = 'alice';
const rows = () =>
  GALAXY.map((s) => ({ id: s.id, owner: null, garrison: 0, development: 1, shieldUntil: 0, version: 1 }));
function funded() {
  const p = freshEmpire();
  for (const k in p.colony.stock) p.colony.stock[k] = 100000;
  p.fleet = freshFleet();
  p.fleet.ships.frigate = 30;
  return p;
}
function setup() {
  const p = funded(),
    sectors = rows(),
    a = 0,
    b = GALAXY_NEIGHBORS[a][0],
    c = GALAXY_NEIGHBORS[b].find((id) => id !== a);
  for (const id of [a, b, c]) sectors[id].owner = user;
  return { p, sectors, a, b, c };
}
function run(p, command, sectors = rows(), time = now) {
  const before = structuredClone(p);
  const r = applyEmpire(p, command, { user, sectors, now: time });
  assert.deepEqual(p, before);
  assert.ok(restoreEmpire(r.profile), 'save remains compatible');
  return r.profile;
}

test('39 unique one-time navy nodes form seven complete chains, with supplies and credits only', () => {
  assert.equal(NAVY_RESEARCH.length, 39);
  assert.equal(new Set(NAVY_RESEARCH.map((n) => n.id)).size, 39);
  for (const branch of Object.keys(NAVY_BRANCHES)) {
    const chain = NAVY_RESEARCH.filter((n) => n.branch === branch);
    assert.equal(chain.length, branch==='exploration'?3:6);
    chain.forEach((n, i) => {
      assert.equal(n.parent, i ? chain[i - 1].id : null);
      assert.deepEqual(Object.keys(n.cost).sort(), ['credits', 'supplies']);
      assert.ok(n.cost.supplies > 0 && n.cost.credits > 0);
    });
  }
  assert.equal(validNavyResearch(['weapons-2']), false);
  assert.equal(validNavyResearch(['weapons-1', 'weapons-1']), false);
  assert.equal(validNavyResearch(['invented']), false);
});
test('research spends exact stock once, rejects missing prerequisite/poverty, never consumes science or ownership', () => {
  const p = funded(),
    node = NAVY_RESEARCH[0];
  const next = run(p, { op: 'navyResearch', research: node.id });
  assert.equal(next.colony.stock.credits, p.colony.stock.credits - node.cost.credits);
  assert.equal(next.colony.stock.supplies, p.colony.stock.supplies - node.cost.supplies);
  assert.equal(next.colony.stock.data, p.colony.stock.data);
  assert.throws(() => run(next, { op: 'navyResearch', research: node.id }), /завершено/);
  assert.throws(() => run(p, { op: 'navyResearch', research: 'weapons-6' }), /предыдущую/);
  p.colony.stock.supplies = 0;
  assert.throws(() => run(p, { op: 'navyResearch', research: node.id }), /Недостаточно/);
});
test('all six navy effects reach real power, travel, survival and combat experience', () => {
  const f = freshFleet();
  f.ships.frigate = 20;
  const base = fleetPower(f, 0, 0),
    route = [0, GALAXY_NEIGHBORS[0][0]],
    quote = fleetTravelQuote(f, route, f.ships);
  f.research = NAVY_RESEARCH.map((n) => n.id);
  assert.ok(validFleet(f));
  const b = navyBonuses(f),
    advanced = fleetTravelQuote(f, route, f.ships);
  assert.equal(b.attack, 0.18);
  assert.equal(b.hull, 0.18);
  assert.equal(b.survival, 0.12);
  assert.equal(b.supply, 0.24);
  assert.equal(b.speed, 0.24);
  assert.ok(Math.abs(b.xp - 0.6) < 1e-10);
  assert.ok(fleetPower(f, 0, 0).attack > base.attack);
  assert.ok(fleetPower(f, 0, 0).defense > base.defense);
  assert.ok(advanced.duration < quote.duration);
  assert.ok(advanced.cost.supplies < quote.cost.supplies);
  f.commanders = [{ id: 1, specialty: 'assault', xp: 0 }];
  f.assigned = 1;
  const enemy = freshFleet();
  enemy.ships.frigate = 20;
  fleetBattle(f, enemy, { weapons: 0, armor: 0 }, { weapons: 0, armor: 0 }, 0);
  assert.equal(f.commanders[0].xp, 32);
});
test('server builds a friendly path and ETA; movement reserves exactly one group without inventing ships', () => {
  const { p, sectors, a, b } = setup();
  p.fleet.plan = { home: a, formation: 'balanced', ships: { frigate: 12, cruiser: 0, carrier: 0, titan: 0 } };
  const path = fleetTravelRoute(a, b, [a, b]);
  assert.deepEqual(path, [a, b]);
  assert.equal(fleetTravelRoute(a, 15000, [a, b, 15000]), null);
  const quote = fleetTravelQuote(p.fleet, path, p.fleet.plan.ships),
    next = run(p, { op: 'fleetMove', sector: b }, sectors);
  assert.equal(next.fleet.voyage.arrivesAt, now + quote.duration);
  assert.equal(next.colony.stock.supplies, p.colony.stock.supplies - quote.cost.supplies);
  assert.equal(next.fleet.ships.frigate, 30);
  assert.equal(fleetAvailable(next.fleet, now).frigate, 18);
  assert.deepEqual(fleetMapPosition(next.fleet, now), { x: GALAXY[a].x, y: GALAXY[a].y });
  const mid = fleetMapPosition(next.fleet, now + quote.duration / 2);
  assert.ok(Math.abs(mid.x - (GALAXY[a].x + GALAXY[b].x) / 2) < 1e-6);
  for (const cmd of [
    { op: 'fleetMove', sector: a },
    { op: 'fleetPlan', plan: p.fleet.plan },
    { op: 'fleetTactics', tactics: DEFAULT_BATTLE_ORDERS },
  ])
    assert.throws(() => run(next, cmd, sectors), /приказ|возвращения/);
  const end = structuredClone(next);
  assert.equal(settleFleetVoyage(end.fleet, now + quote.duration), true);
  assert.equal(settleFleetVoyage(end.fleet, now + quote.duration), false);
  assert.equal(end.fleet.location, b);
  assert.equal(end.fleet.ships.frigate, 30);
  assert.equal(selectedTaskForce(end.fleet, now + quote.duration).ships.frigate, 12);
  assert.equal(fleetDefenseShips(end.fleet, now + quote.duration, b).frigate, 12);
  assert.equal(fleetDefenseShips(end.fleet, now + quote.duration, a).frigate, 18);
});
test('movement rejects rival/disconnected target and empty group; station cannot be changed by changing home', () => {
  const { p, sectors, a, b } = setup();
  assert.throws(() => run(p, { op: 'fleetMove', sector: 15000 }, sectors), /маршрута/);
  p.fleet.plan = { home: a, formation: 'balanced', ships: { frigate: 0, cruiser: 0, carrier: 0, titan: 0 } };
  assert.throws(() => run(p, { op: 'fleetMove', sector: b }, sectors), /нет кораблей/);
  p.fleet.plan.ships.frigate = 10;
  let n = run(p, { op: 'fleetMove', sector: b }, sectors);
  const end = n.fleet.voyage.arrivesAt;
  n = run(n, { op: 'fleetTactics', tactics: DEFAULT_BATTLE_ORDERS }, sectors, end);
  assert.equal(n.fleet.location, b);
  assert.throws(
    () => run(n, { op: 'fleetPlan', plan: { ...n.fleet.plan, home: b } }, sectors, end),
    /опорной базе/,
  );
  const back = run(n, { op: 'fleetMove', sector: a }, sectors, end);
  assert.deepEqual(back.fleet.voyage.route, [b, a]);
});
test('clock catch-up settles movement without manual commands or double crediting and preserves legacy fleets', () => {
  const { p, sectors, b } = setup();
  const n = run(p, { op: 'fleetMove', sector: b }, sectors),
    after = advanceDueEmpire(n, now + SHIFT_MS, now + SHIFT_MS, { user, sectors });
  assert.equal(after.profile.fleet.voyage, undefined);
  assert.equal(after.profile.fleet.location, b);
  assert.equal(after.profile.fleet.ships.frigate, 30);
  assert.ok(restoreEmpire(p));
  const invalid = structuredClone(n);
  invalid.fleet.voyage.ships.frigate = 31;
  assert.equal(restoreEmpire(invalid), null);
});
test('commander talents have permanent choice, three ranks gated by level, exact costs and away lock', () => {
  const { p, sectors, b } = setup();
  p.fleet.commanders = [{ id: 1, specialty: 'assault', xp: 0 }];
  p.fleet.assigned = 1;
  const n = run(p, { op: 'commanderTalent', id: 1, talent: 'gunnery' });
  assert.equal(n.colony.stock.supplies, p.colony.stock.supplies - 80);
  assert.equal(n.colony.stock.credits, p.colony.stock.credits - 300);
  assert.ok(fleetPower(n.fleet, 0, 0).attack > fleetPower(p.fleet, 0, 0).attack);
  assert.throws(() => run(n, { op: 'commanderTalent', id: 1, talent: 'guardian' }), /Талант/);
  assert.throws(() => run(n, { op: 'commanderTalent', id: 1, talent: 'gunnery' }), /Талант/);
  const moved = run(n, { op: 'fleetMove', sector: b }, sectors);
  for (const command of [
    { op: 'commander', id: 1, mode: 'train' },
    { op: 'commander', id: 1, mode: 'assign' },
    { op: 'commanderTalent', id: 1, talent: 'gunnery' },
  ])
    assert.throws(() => run(moved, command, sectors), /походе/);
});
test('strict intents reject forged outcomes, travel route/ETA, client bonuses and invalid tactics', () => {
  const parse = (c) => parseGalaxyCommand({ version: 1, worldVersion: 1, ...c }).command;
  for (const c of [
    { op: 'navyResearch', research: 'weapons-1' },
    { op: 'fleetMove', sector: 4 },
    { op: 'fleetTactics', tactics: DEFAULT_BATTLE_ORDERS },
    { op: 'commanderTalent', id: 1, talent: 'gunnery' },
  ])
    assert.deepEqual(parse(c), c);
  for (const c of [
    { op: 'fleetMove', sector: 4, arrivesAt: 0 },
    { op: 'fleetMove', sector: 4, route: [0, 4] },
    { op: 'battle', sector: 4, won: true },
    { op: 'navyResearch', research: 'weapons-1', bonus: 100 },
    { op: 'fleetTactics', tactics: { ...DEFAULT_BATTLE_ORDERS, maneuvers: ['invalid'] } },
    { op: 'commanderTalent', id: 1, talent: '__proto__' },
  ])
    assert.throws(() => parse(c));
});
test('rounds are deterministic, bounded, simultaneous, monotonic and their final manifests equal saved losses', () => {
  const input = { attacker: freshLabSide(), defender: freshLabSide(), garrison: 2 },
    before = structuredClone(input);
  const a = runBattleScenario(input),
    b = runBattleScenario(input);
  assert.deepEqual(a, b);
  assert.deepEqual(input, before);
  assert.ok(validBattleRecord(a.record));
  assert.ok(a.record.frames.length <= 6);
  let previous = a.record.initial;
  for (const frame of a.record.frames) {
    for (const side of ['attacker', 'defender'])
      for (const ship of Object.keys(SHIPS)) {
        assert.ok(frame[side][ship] <= previous[side][ship]);
        assert.ok(frame[side][ship] >= 0);
      }
    previous = frame;
  }
  assert.ok(a.record.frames[0].attackDamage > 0 && a.record.frames[0].defenseDamage > 0);
});
test('counter-manoeuvres change real damage; priority and retreat alter outcomes rather than only visuals', () => {
  const make = () => ({ attacker: freshLabSide(), defender: freshLabSide(), garrison: 0 });
  const plain = make();
  plain.attacker.orders.maneuvers = ['barrage', 'barrage', 'barrage'];
  plain.defender.orders.maneuvers = ['barrage', 'barrage', 'barrage'];
  const counter = structuredClone(plain);
  counter.attacker.orders.maneuvers = ['evasive', 'evasive', 'evasive'];
  assert.ok(
    runBattleScenario(counter).record.frames[0].attackDamage >
      runBattleScenario(plain).record.frames[0].attackDamage,
  );
  const capitals = structuredClone(plain);
  capitals.attacker.orders.priority = 'capital';
  assert.notDeepEqual(runBattleScenario(capitals).record.frames, runBattleScenario(plain).record.frames);
  const retreat = make();
  retreat.attacker.ships = { frigate: 8, cruiser: 0, carrier: 0, titan: 0 };
  retreat.defender.ships = { frigate: 12, cruiser: 0, carrier: 0, titan: 0 };
  retreat.attacker.orders.retreat = 50;
  assert.equal(runBattleScenario(retreat).record.withdrawal, 'attacker');
});
test('sandbox accepts only bounded synthetic fleets and has no world/profile arguments', () => {
  const input = { attacker: freshLabSide(), defender: freshLabSide(), garrison: 0 };
  assert.ok(parseBattleScenario(input));
  for (const bad of [
    { ...input, worldId: 1 },
    { ...input, profile: funded() },
    { ...input, garrison: Infinity },
    { ...input, attacker: { ...input.attacker, ships: { ...input.attacker.ships, frigate: 1001 } } },
    { ...input, attacker: { ...input.attacker, research: ['weapons-6'] } },
  ])
    assert.throws(() => parseBattleScenario(bad));
});

test('a commander and ships on strategic transfer cannot defend another battle or earn duplicate XP', () => {
  const { p, sectors } = setup(),
    enemy = funded();
  sectors[0].owner = user;
  sectors[4].owner = 'bob';
  sectors[4].garrison = 1;
  const destination = GALAXY_NEIGHBORS[4].find((id) => id !== 0);
  sectors[destination].owner = 'bob';
  enemy.fleet.ships.frigate = 20;
  enemy.fleet.commanders = [{ id: 1, specialty: 'warden', xp: 0 }];
  enemy.fleet.assigned = 1;
  enemy.fleet.plan = {
    home: 4,
    formation: 'balanced',
    ships: { frigate: 18, cruiser: 0, carrier: 0, titan: 0 },
  };
  const moving = applyEmpire(
    enemy,
    { op: 'fleetMove', sector: destination },
    { user: 'bob', sectors, now },
  ).profile;
  const r = applyEmpire(p, { op: 'battle', sector: 4 }, { user, sectors, now: now + 1, defender: moving });
  assert.equal(r.defender.fleet.lastBattle.initial.defender.frigate, 2);
  assert.ok(r.defender.fleet.ships.frigate >= 18);
  assert.equal(r.defender.fleet.detachment.frigate, 18);
  assert.equal(fleetDefenseShips(r.defender.fleet, now + 2, 0).frigate, r.defender.fleet.ships.frigate - 18);
  assert.deepEqual(r.defender.fleet.voyage, moving.fleet.voyage);
  assert.equal(r.defender.fleet.commanders[0].xp, 0);
  assert.ok(restoreEmpire(r.defender));
});
