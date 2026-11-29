import test from 'node:test';
import assert from 'node:assert/strict';
import { productionReport, nextEvent, BUILDINGS } from '../../src/lib/colonialGame.ts';
import { freshEmpire, empireProduction, applyEmpire, GALAXY } from '../../src/lib/colonialGalaxy.ts';

test('economy separates base funding, actual factory output, inputs and upkeep', () => {
  const p = freshEmpire();
  const initial = productionReport(p.colony);
  assert.equal(initial.income.credits, 35);
  assert.equal(initial.expense.supplies, 6);
  assert.equal(initial.net.supplies, -6);
  p.colony.sites.splice(0, 7, 'mine', 'refinery', 'factory', 'farm', 'lab', 'port', 'solar');
  const r = productionReport(p.colony);
  assert.deepEqual(r.income, { credits: 47, ore: 8, alloy: 5, parts: 3, supplies: 12, data: 3 });
  assert.deepEqual(r.expense, { credits: 21, ore: 6, alloy: 3, parts: 1, supplies: 6, data: 0 });
  assert.deepEqual(r.net, { credits: 26, ore: 2, alloy: 2, parts: 2, supplies: 6, data: 3 });
  assert.deepEqual(r.idle, []);
});

test('idled facilities still cost upkeep; missing inputs, blackout, levels and mothballing match settlement', () => {
  const p = freshEmpire();
  p.colony.sites[0] = 'refinery';
  p.colony.levels[0] = 2;
  p.colony.stock.ore = 0;
  let r = productionReport(p.colony);
  assert.deepEqual(r.idle, [0]);
  assert.equal(r.expense.credits, 8);
  assert.equal(r.expense.ore, 0);
  assert.equal(r.income.alloy, 0);
  p.colony.enabled[0] = false;
  r = productionReport(p.colony);
  assert.deepEqual(r.idle, []);
  assert.equal(r.expense.credits, 0);
  p.colony.enabled[0] = true;
  p.colony.levels[0] = 3;
  p.colony.stock.ore = 100;
  r = productionReport(p.colony);
  assert.deepEqual(r.idle, [0]); // 8 - 9 energy: blackout, even with enough ore
  assert.equal(r.expense.credits, 12);
  assert.equal(r.expense.ore, 0);
});

test('empire report includes resource richness/development, economy and logistics without mutation', () => {
  const p = freshEmpire();
  p.tech.economy = 3;
  p.tech.logistics = 2;
  const owned = [{ id: 0, development: 3 }, { id: 1, development: 2 }, { id: 630 }];
  const before = structuredClone({ p, owned });
  const r = empireProduction(p, owned);
  assert.equal(r.bonus.credits, 15);
  assert.equal(r.bonus.ore, 3);
  assert.equal(r.bonus.alloy, 4);
  assert.equal(r.bonus.parts, GALAXY[630].richness);
  assert.equal(r.bonus.supplies, 6);
  assert.equal(r.net.credits, 50);
  assert.equal(r.net.supplies, 0);
  assert.deepEqual({ p, owned }, before);
});

test('report predicts real shifts after applying documented events, freight and stock clamps', () => {
  for (let i = 0; i < 30; i++) {
    const p = freshEmpire();
    p.colony.seed = i;
    p.colony.cycle = i + 1;
    p.tech.economy = i % 5;
    p.tech.logistics = i % 4;
    p.colony.sites[0] = 'refinery';
    p.colony.sites[1] = 'factory';
    p.colony.sites[2] = 'port';
    p.colony.levels[0] = 1 + (i % 3);
    p.colony.enabled[1] = i % 2 === 0;
    p.colony.stock.ore = i % 3 ? 40 : 0;
    p.colony.stock.credits = i % 2 ? 99999 : 0;
    p.colony.stock.supplies = i % 3 ? 65 : 0;
    p.colony.freight = [{ cargo: 'supplies', quantity: 10, eta: i % 2 ? 1 : 2 }];
    const owned = [{ id: i, development: 3 }];
    const rows = owned.map((s) => ({ ...s, owner: 'alice', garrison: 1, shieldUntil: 0, version: 1 }));
    const report = empireProduction(p, owned);
    const event = nextEvent(p.colony);
    const result = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      { user: 'alice', sectors: rows, now: 1000000, training: true },
    );
    for (const k of Object.keys(p.colony.stock)) {
      let expected = p.colony.stock[k] + report.net[k] - report.bonus[k];
      if (k === 'credits') expected += event.credits;
      if (k === 'supplies') expected += event.supplies + (p.colony.freight[0].eta === 1 ? 10 : 0);
      if (k === 'credits' || k === 'supplies') expected = Math.max(0, expected);
      expected = Math.min(100000, Math.max(0, expected + report.bonus[k]));
      assert.equal(result.profile.colony.stock[k], expected, `case ${i}: ${k}`);
    }
  }
});

test('construction progresses in shifts, never produces during its completion shift', () => {
  let p = freshEmpire();
  p.colony.construction.push({ site: 0, building: 'factory', eta: BUILDINGS.factory.turns });
  const ctx = { user: 'alice', sectors: [], now: 1000000, training: true };
  for (let eta = 3; eta >= 1; eta--) {
    assert.equal(p.colony.construction[0].eta, eta);
    assert.equal(empireProduction(p, []).income.parts, 0);
    p = applyEmpire(p, { op: 'action', action: { type: 'advance' } }, ctx).profile;
  }
  assert.equal(p.colony.construction.length, 0);
  assert.equal(p.colony.sites[0], 'factory');
  assert.equal(empireProduction(p, []).income.parts, 3);
});
