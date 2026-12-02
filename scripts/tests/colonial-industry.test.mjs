import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  restoreEmpire,
  applyEmpire,
  empireProduction,
  empireDevelopmentYield,
  administratorStatus,
  advanceDueEmpire,
  SHIFT_MS,
  GALAXY,
} from '../../src/lib/colonialGalaxy.ts';
import {
  powerBalance,
  powerReport,
  upkeepReport,
  productionReport,
  nextEvent,
  restoreGame,
  newGame,
  BUILDINGS,
} from '../../src/lib/colonialGame.ts';
import { industryColony, efficiencyCost } from '../../src/lib/colonialIndustry.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const technologies = ['photovoltaics', 'superconductors', 'hydroponics', 'recycling', 'maintenance'];
const context = { user: 'pilot', sectors: [], now: 1000000, training: true };
const command = (p, c) => applyEmpire(p, c, context).profile;
const tick = (p) => command(p, { op: 'action', action: { type: 'advance' } });
function ready(
  sites = [
    'solar',
    'mine',
    'refinery',
    'factory',
    'farm',
    'lab',
    'repairDock',
    'port',
    null,
    'relay',
    null,
    null,
  ],
) {
  const p = freshEmpire();
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  p.colony.sites = sites;
  p.colony.levels = sites.map(() => 1);
  p.colony.enabled = sites.map(() => true);
  p.colony.integrity = 70;
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  return p;
}
test('solar ranks boost only enabled completed solar levels, never base power or Dyson generation', () => {
  const p = ready();
  p.tech.photovoltaics = 5;
  p.colony.levels[0] = 3;
  assert.equal(powerReport(industryColony(p)).solarBonus, 30);
  assert.equal(powerBalance(industryColony(p)) - powerBalance(p.colony), 30);
  p.colony.dyson = { stage: 5, invested: {} };
  assert.equal(powerBalance(industryColony(p)) - powerBalance(p.colony), 30);
  p.colony.enabled[0] = false;
  assert.equal(powerReport(industryColony(p)).solarBonus, 0);
  p.colony.sites[0] = null;
  p.colony.levels[0] = 1;
  p.colony.enabled[0] = true;
  p.colony.construction = [{ site: 0, building: 'solar', eta: 1 }];
  assert.equal(powerReport(industryColony(p)).solarBonus, 0);
  const n = tick(p);
  assert.equal(powerReport(industryColony(n)).solarBonus, 10);
  assert.equal(p.colony.sites[0], null);
});
test('energy savings aggregate and round up without scaling generation; disabling buildings removes demand', () => {
  const p = ready();
  p.tech.superconductors = 3;
  const base = powerReport(p.colony),
    boosted = powerReport(industryColony(p));
  assert.equal(boosted.generated, base.generated);
  assert.equal(boosted.consumed, Math.ceil(base.demand * 0.7));
  assert.equal(boosted.saved, base.demand - boosted.consumed);
  p.colony.enabled = p.colony.enabled.map(() => false);
  assert.equal(powerReport(industryColony(p)).consumed, 0);
  for (let rank = 0; rank <= 3; rank++)
    for (let base = 1; base <= 200; base++) {
      assert.equal(efficiencyCost(base, rank), Math.ceil((base * (100 - 10 * rank)) / 100));
      assert.ok(efficiencyCost(base, rank) >= 1);
    }
});
test('actual settlement uses power research, matches forecast and strips runtime projections on every action', () => {
  for (const technology of ['photovoltaics', 'superconductors']) {
    const p = ready();
    assert.ok(powerBalance(p.colony) < 0);
    assert.ok(empireProduction(p, []).idle.length > 0);
    p.tech[technology] = 3;
    const before = structuredClone(p),
      report = empireProduction(p, []);
    assert.ok(report.industry.power.balance >= 0);
    assert.deepEqual(report.idle, []);
    const n = tick(p);
    for (const k of Object.keys(p.colony.stock))
      assert.equal(n.colony.stock[k], p.colony.stock[k] + report.net[k], k);
    assert.deepEqual(p, before);
    assert.equal(n.colony.efficiency, undefined);
    assert.ok(restoreEmpire(n));
    assert.equal(
      command(p, { op: 'action', action: { type: 'toggle', site: 0 } }).colony.efficiency,
      undefined,
    );
  }
});
test('recycling reduces whole-facility recipe costs, allows real production with just enough ore, never free inputs', () => {
  const p = ready(['solar', 'refinery', 'lab', null, null, null, null, null, null, null, null, null]);
  p.colony.levels[1] = 3;
  p.colony.levels[2] = 3;
  p.colony.stock.ore = 13;
  p.colony.stock.parts = 3;
  assert.ok(productionReport(p.colony).idle.includes(1));
  p.tech.recycling = 3;
  const report = empireProduction(p, []),
    n = tick(p);
  assert.deepEqual(report.idle, []);
  assert.equal(report.expense.ore, 13); // ceil(18 * .7)
  assert.equal(report.expense.parts, 3); // ceil(3 * .7)
  assert.equal(n.colony.stock.ore, 0);
  assert.equal(n.colony.stock.alloy, 1015);
  p.colony.sites[1] = null;
  p.colony.stock.parts = 0;
  assert.ok(empireProduction(p, []).idle.includes(2));
  // A level-one lab still needs its single component.
  p.colony.levels[2] = 1;
  assert.ok(empireProduction(p, []).idle.includes(2));
});
test('maintenance saves aggregate credit upkeep even during blackout, but not colony supply costs or builds', () => {
  const p = ready();
  p.tech.maintenance = 3;
  const original = upkeepReport(p.colony),
    report = empireProduction(p, []);
  assert.ok(report.idle.length > 0);
  assert.equal(report.expense.credits, Math.ceil(original.base * 0.7));
  assert.equal(report.expense.supplies, 6);
  assert.equal(report.industry.upkeep.saved, original.base - report.expense.credits);
  assert.equal(tick(p).colony.stock.credits, p.colony.stock.credits + report.net.credits);
  const before = p.colony.stock.credits;
  const n = command(p, { op: 'action', action: { type: 'build', building: 'mine', site: 8 } });
  assert.equal(n.colony.stock.credits, before - BUILDINGS.mine.cost.credits);
  p.colony.enabled = p.colony.enabled.map(() => false);
  assert.equal(upkeepReport(industryColony(p)).cost, 0);
});
test('hydroponics requires an operational completed farm and gives Dyson-amplified end-of-shift supply', () => {
  const p = ready();
  p.colony.levels[0] = 5;
  p.colony.levels[4] = 3;
  p.tech.hydroponics = 5;
  assert.equal(empireDevelopmentYield(p).gain.supplies, 30);
  const report = empireProduction(p, []);
  assert.equal(tick(p).colony.stock.supplies, p.colony.stock.supplies + report.net.supplies);
  p.colony.dyson = { stage: 5, invested: {} };
  assert.equal(empireDevelopmentYield(p).gain.supplies, 330);
  p.colony.enabled[4] = false;
  assert.equal(empireDevelopmentYield(p).gain.supplies, 0);
  p.colony.enabled[4] = true;
  p.colony.dyson = undefined;
  p.colony.enabled[0] = false;
  assert.equal(empireDevelopmentYield(p).gain.supplies, 0);
});
test('research-powered relays, administration, freight ETA and ship queues agree with actual power', () => {
  const p = ready([
    'solar',
    'factory',
    'dataCenter',
    'port',
    'farm',
    null,
    null,
    null,
    null,
    'relay',
    null,
    null,
  ]);
  p.tech.administration = 1;
  p.tech.shipyard = 1;
  const owned = [{ id: 0, development: 1 }];
  assert.ok(powerBalance(p.colony) < 0);
  assert.equal(empireProduction(p, owned).relay.levels, 0);
  assert.equal(administratorStatus(p, owned).running, false);
  assert.equal(
    command(p, { op: 'action', action: { type: 'trade', direction: 'buy', cargo: 'ore' } }).colony.freight[0]
      .eta,
    2,
  );
  assert.throws(() => command(p, { op: 'ship', ship: 'frigate', quantity: 1 }), /верфь/);
  p.tech.photovoltaics = 2;
  assert.ok(powerBalance(industryColony(p)) >= 0);
  assert.equal(empireProduction(p, owned).relay.levels, 1);
  assert.equal(administratorStatus(p, owned).running, true);
  assert.equal(
    command(p, { op: 'action', action: { type: 'trade', direction: 'buy', cargo: 'ore' } }).colony.freight[0]
      .eta,
    1,
  );
  const n = command(p, { op: 'ship', ship: 'frigate', quantity: 1 });
  assert.equal(n.fleet.queue[0].eta, 2);
  assert.equal(tick(n).fleet.queue[0].eta, 1);
  n.tech.photovoltaics = 0;
  assert.equal(tick(n).fleet.queue[0].eta, 2);
});
test('old saves default new ranks to zero; forged ranks, projections and command effects are rejected', () => {
  const p = ready();
  for (const k of technologies) delete p.tech[k];
  const restored = restoreEmpire(p);
  for (const k of technologies) assert.equal(restored.tech[k], 0);
  assert.deepEqual(empireProduction(restored, []).net, productionReport(p.colony).net);
  for (const k of technologies)
    for (const rank of [-1, 0.5, 6, '1', null]) {
      const q = structuredClone(restored);
      q.tech[k] = rank;
      assert.equal(restoreEmpire(q), null);
    }
  const projected = structuredClone(restored);
  projected.colony = industryColony({ ...restored, tech: { ...restored.tech, photovoltaics: 1 } });
  assert.equal(restoreEmpire(projected), null);
  assert.equal(restoreGame(JSON.stringify(projected.colony)), null);
  for (const tech of technologies) {
    assert.equal(
      parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'research', tech }).command.tech,
      tech,
    );
    assert.throws(() =>
      parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'research', tech, efficiency: 99 }),
    );
  }
  const campaign = newGame();
  campaign.efficiency = { photovoltaics: 5, superconductors: 3, recycling: 3, maintenance: 3 };
  assert.equal(powerBalance(campaign), powerBalance(newGame()));
});
test('offline catch-up with all efficiency technologies equals sequential authoritative shifts without persisting modifiers', () => {
  const p = ready();
  Object.assign(p.tech, {
    photovoltaics: 5,
    superconductors: 3,
    hydroponics: 5,
    recycling: 3,
    maintenance: 3,
  });
  const before = structuredClone(p);
  const sectors = GALAXY.map((s) => ({
    id: s.id,
    owner: null,
    development: 1,
    garrison: 0,
    shieldUntil: 0,
    version: 1,
  }));
  let seq = p;
  for (let i = 0; i < 20; i++)
    seq = applyEmpire(
      seq,
      { op: 'action', action: { type: 'advance' } },
      { ...context, sectors, now: context.now + i * SHIFT_MS },
    ).profile;
  const result = advanceDueEmpire(p, context.now, context.now + 19 * SHIFT_MS, { user: 'pilot', sectors });
  assert.equal(result.shifts, 20);
  assert.deepEqual(result.profile, seq);
  assert.deepEqual(p, before);
  assert.ok(restoreEmpire(seq));
  assert.equal(seq.colony.efficiency, undefined);
});

test('hydroponic bonus is unavailable to same-shift data-center recipes and unfinished farms', () => {
  const p = ready(['solar', 'farm', 'dataCenter', null, null, null, null, null, null, null, null, null]);
  p.colony.levels[0] = 5;
  p.colony.stock.supplies = 0;
  p.tech.hydroponics = 5;
  p.colony.sites[9] = p.colony.sites[10] = 'relay';
  p.colony.levels[9] = 5;
  // Colony -6 and two relays -6 consume the base +12 before the center runs.
  // Hydroponics +10 must not retroactively enable the center's recipe.
  assert.ok(empireProduction(p, []).idle.includes(2));
  assert.equal(empireProduction(p, []).expense.supplies, 12);
  assert.equal(tick(p).colony.stock.supplies, 10);
  p.colony.sites[9] = p.colony.sites[10] = null;
  p.colony.sites[3] = 'farm';
  p.colony.enabled[1] = false;
  p.colony.construction = [{ site: 3, building: 'farm', eta: 1 }];
  p.colony.sites[3] = null;
  assert.ok(empireProduction(p, []).idle.includes(2));
  assert.equal(empireDevelopmentYield(p).gain.supplies, 0);
  assert.equal(tick(p).colony.sites[3], 'farm');
  assert.equal(empireDevelopmentYield(tick(p)).gain.supplies, 10);
});
