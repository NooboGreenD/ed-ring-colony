import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  GALAXY,
  advanceDueEmpire,
  SHIFT_MS,
  empireProduction,
} from '../../src/lib/colonialGalaxy.ts';
import { play, restoreGame, powerBalance, productionReport } from '../../src/lib/colonialGame.ts';
import {
  DYSON_REQUIRED,
  DYSON_STAGES,
  dysonPower,
  dysonBonus,
  dysonReady,
} from '../../src/lib/colonialMegastructures.ts';
import { freshFleet, fleetBattle, fleetCount, fleetPower } from '../../src/lib/colonialFleet.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const rows = () =>
  GALAXY.map((s) => ({ id: s.id, owner: null, garrison: 0, development: 1, version: 1, shieldUntil: 0 }));
const context = (sectors = rows()) => ({ user: 'alice', sectors, now: 1000000 });
function rich() {
  const p = freshEmpire();
  for (const k in p.colony.stock) p.colony.stock[k] = 100000;
  return p;
}
function prepared() {
  const p = rich();
  DYSON_REQUIRED.forEach((b, i) => {
    p.colony.sites[i] = b;
    p.colony.levels[i] = 5;
  });
  p.colony.sites[5] = 'solar';
  p.colony.sites[6] = 'solar';
  p.colony.levels[5] = 5;
  p.colony.levels[6] = 5;
  return p;
}
const step = (p, c, ctx = context()) => {
  const before = structuredClone(p),
    r = applyEmpire(p, c, ctx);
  assert.deepEqual(p, before);
  assert.ok(restoreEmpire(r.profile), 'transition must restore');
  return r;
};

test('endless buildings upgrade to five; mission balance remains capped at three', () => {
  let p = rich();
  p.colony.sites[0] = 'mine';
  p.colony.levels[0] = 3;
  p = step(p, { op: 'action', action: { type: 'upgrade', site: 0 } }).profile;
  p = step(p, { op: 'action', action: { type: 'upgrade', site: 0 } }).profile;
  assert.equal(p.colony.levels[0], 5);
  assert.throws(() => step(p, { op: 'action', action: { type: 'upgrade', site: 0 } }), /Максимальный/);
  const legacy = structuredClone(p.colony);
  delete legacy.endless;
  assert.equal(restoreGame(JSON.stringify(legacy)), null);
  legacy.levels[0] = 3;
  assert.ok(play(legacy, { type: 'upgrade', site: 0 }).error);
});
test('Dyson prerequisite is exactly five productive types at level five, not a relay or repair dock', () => {
  const p = prepared();
  assert.equal(dysonReady(p.colony), true);
  const studied = step(p, { op: 'research', tech: 'dyson' }).profile;
  assert.equal(studied.tech.dyson, 1);
  p.colony.levels[4] = 4;
  assert.equal(dysonReady(p.colony), false);
  assert.throws(() => step(p, { op: 'research', tech: 'dyson' }), /производственных/);
  assert.throws(() => step(prepared(), { op: 'dyson', resource: 'credits', amount: 1 }), /инженерия/);
});
test('partial contributions preserve stock and stage, reject overflow/negative amounts, and finish each stage exactly once', () => {
  let p = step(prepared(), { op: 'research', tech: 'dyson' }).profile;
  const before = p.colony.stock.credits;
  p = step(p, { op: 'dyson', resource: 'credits', amount: 100 }).profile;
  assert.equal(p.colony.stock.credits, before - 100);
  assert.equal(p.colony.dyson.invested.credits, 100);
  assert.equal(dysonPower(p.colony), 0);
  for (const amount of [-1, 0, 5001, 1.5])
    assert.throws(() => step(p, { op: 'dyson', resource: 'credits', amount }));
  for (let stage = 0; stage < 5; stage++) {
    for (const [resource, total] of Object.entries(DYSON_STAGES[stage].cost)) {
      let remaining = total - (p.colony.dyson?.invested[resource] ?? 0);
      while (remaining > 0) {
        const amount = Math.min(100000, remaining);
        p.colony.stock[resource] = 100000;
        p = step(p, { op: 'dyson', resource, amount }).profile;
        remaining -= amount;
      }
    }
    assert.equal(p.colony.dyson.stage, stage + 1);
    assert.equal(dysonPower(p.colony), DYSON_STAGES[stage].energy);
    assert.deepEqual(p.colony.dyson.invested, {});
  }
  assert.throws(() => step(p, { op: 'dyson', resource: 'credits', amount: 1 }), /завершена/);
  assert.equal(restoreEmpire({ ...p, colony: { ...p.colony, dyson: { stage: 6, invested: {} } } }), null);
});
test('sphere energy and material bonuses are actual settlement, not HUD-only or free output from idle facilities', () => {
  const p = prepared();
  p.colony.dyson = { stage: 5, invested: {} };
  const base = prepared(),
    report = empireProduction(p, []),
    without = productionReport(base.colony);
  assert.equal(powerBalance(p.colony) - powerBalance(base.colony), 1000000);
  for (const k of ['ore', 'alloy', 'parts', 'supplies', 'data'])
    assert.equal(report.income[k], without.income[k] * 11);
  const actual = step(
    p,
    { op: 'action', action: { type: 'advance' } },
    { ...context(), training: true },
  ).profile;
  assert.equal(actual.colony.stock.parts, Math.min(100000, p.colony.stock.parts + report.net.parts));
  p.colony.enabled[0] = false;
  assert.equal(productionReport(p.colony).income.ore, 0);
});
test('ship orders charge once, advance on server shifts and pause without a powered shipyard', () => {
  let p = prepared();
  p.tech.shipyard = 1;
  p = step(p, { op: 'ship', ship: 'frigate', quantity: 2 }).profile;
  assert.equal(p.fleet.queue[0].eta, 2);
  assert.equal(p.colony.stock.credits, 99600);
  let next = advanceDueEmpire(p, 1000000, 1000000 + SHIFT_MS, { user: 'alice', sectors: rows() });
  assert.equal(next.profile.fleet.ships.frigate, 2);
  assert.equal(next.profile.fleet.queue.length, 0);
  p.colony.enabled[2] = false;
  next = advanceDueEmpire(p, 1000000, 1000000 + SHIFT_MS, { user: 'alice', sectors: rows() });
  assert.equal(next.profile.fleet.queue[0].eta, 2);
  assert.throws(() => step(p, { op: 'ship', ship: 'titan', quantity: 1 }), /технологий/);
  p.colony.enabled[2] = true;
  p.tech.shipyard = 8;
  p.tech.weapons = 5;
  p.tech.armor = 5;
  assert.equal(step(p, { op: 'ship', ship: 'titan', quantity: 1 }).profile.fleet.queue[1].eta, 12);
});
test('commander recruitment, paid training, assignment and passive battle XP are bounded and restore safely', () => {
  let p = rich();
  p = step(p, { op: 'recruit', specialty: 'assault' }).profile;
  assert.equal(p.fleet.assigned, 1);
  assert.equal(p.colony.stock.credits, 99500);
  p = step(p, { op: 'commander', id: 1, mode: 'train' }).profile;
  assert.equal(p.fleet.commanders[0].xp, 100);
  assert.equal(p.colony.stock.credits, 99300);
  assert.throws(() => step(p, { op: 'commander', id: 3, mode: 'train' }), /не найден/);
  p = step(p, { op: 'recruit', specialty: 'warden' }).profile;
  p = step(p, { op: 'recruit', specialty: 'engineer' }).profile;
  assert.throws(() => step(p, { op: 'recruit', specialty: 'assault' }), /укомплектован/);
  const before = fleetPower(p.fleet, 0, 0);
  p.fleet.ships.frigate = 10;
  assert.ok(fleetPower(p.fleet, 0, 0).attack > before.attack);
});
test('real battles cause simultaneous permanent losses, current-owner captures and defender commander experience', () => {
  const p = rich(),
    defender = rich(),
    sectors = rows();
  p.fleet = freshFleet();
  defender.fleet = freshFleet();
  p.fleet.ships.cruiser = 8;
  defender.fleet.ships.frigate = 15;
  defender.fleet.commanders = [{ id: 1, specialty: 'warden', xp: 0 }];
  defender.fleet.assigned = 1;
  sectors[4].owner = 'alice';
  sectors[0].owner = 'bob';
  sectors[0].garrison = 3;
  const result = step(p, { op: 'battle', sector: 0 }, { ...context(sectors), defender });
  assert.equal(result.sector.owner, 'alice');
  assert.ok(fleetCount(result.defender.fleet) < 15);
  assert.ok(fleetCount(result.profile.fleet) < 8);
  assert.ok(result.profile.fleet.lastBattle.frames.some((f)=>f.defenseDamage>0));
  assert.equal(result.defender.fleet.commanders[0].xp, 20);
  assert.equal(defender.fleet.commanders[0].xp, 0);
  assert.ok(restoreEmpire(result.defender));
  assert.match(result.message, /потери/);
  assert.throws(
    () =>
      step(p, { op: 'sector', mode: 'attack', sector: 0, strength: 1 }, { ...context(sectors), defender }),
    /боевой флот/,
  );
  sectors[0].shieldUntil = 2000000;
  assert.throws(() => step(p, { op: 'battle', sector: 0 }, { ...context(sectors), defender }), /защита/);
});
test('fleet protocol only accepts intent, never forged ships, energy, stages, commander XP or battle outcome', () => {
  for (const command of [
    { op: 'dyson', resource: 'credits', amount: 10 },
    { op: 'ship', ship: 'frigate', quantity: 1 },
    { op: 'commander', id: 1, mode: 'assign' },
    { op: 'recruit', specialty: 'engineer' },
    { op: 'battle', sector: 0 },
  ]) {
    const raw = { version: 1, worldVersion: 1, ...command };
    assert.deepEqual(parseGalaxyCommand(raw).command, command);
    for (const patch of [
      { stage: 5 },
      { energy: 1000000 },
      { xp: 900 },
      { won: true },
      { ships: { titan: 100 } },
    ])
      assert.throws(() => parseGalaxyCommand({ ...raw, ...patch }));
  }
});


test('Dyson material bonus is five times each historical bonus, not five times total income or energy', () => {
  const oldBonuses = [10, 25, 50, 100, 200];
  const energies = [1000, 10000, 100000, 500000, 1000000];
  const costs = [
    {credits:5000, ore:1000, alloy:1500, parts:800, data:200},
    {credits:25000, ore:5000, alloy:8000, parts:4000, data:1000},
    {credits:100000, ore:20000, alloy:40000, parts:20000, data:5000},
    {credits:400000, ore:100000, alloy:150000, parts:100000, data:20000},
    {credits:1000000, ore:400000, alloy:600000, parts:400000, data:100000},
  ];
  const base = prepared(), without = productionReport(base.colony);
  assert.equal(dysonBonus(base.colony), 0);
  for (let i = 0; i < DYSON_STAGES.length; i++) {
    const p = structuredClone(base);
    p.colony.dyson = {stage:i + 1, invested:{}};
    const before = structuredClone(p), report = productionReport(p.colony);
    assert.equal(DYSON_STAGES[i].bonus, oldBonuses[i] * 5);
    assert.equal(dysonBonus(p.colony), oldBonuses[i] * 5);
    assert.equal(dysonPower(p.colony), energies[i]);
    assert.deepEqual(DYSON_STAGES[i].cost, costs[i]);
    for (const k of ['ore','alloy','parts','supplies','data'])
      assert.equal(report.income[k], Math.floor(without.income[k] * (1 + oldBonuses[i] * 5 / 100)), `${k}, stage ${i + 1}`);
    assert.equal(report.income.credits, without.income.credits);
    assert.deepEqual(report.expense, without.expense);
    assert.deepEqual(p, before); // A preview neither grants a reward nor rewrites saved construction progress.
    assert.ok(restoreEmpire(p));
  }
});
