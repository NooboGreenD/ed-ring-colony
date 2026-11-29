import test from 'node:test';
import assert from 'node:assert/strict';
import {
  play,
  productionReport,
  restoreGame,
  BUILDINGS,
  actionError,
  nextEvent,
} from '../../src/lib/colonialGame.ts';
import { freshEmpire, restoreEmpire, advanceDueEmpire, SHIFT_MS } from '../../src/lib/colonialGalaxy.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';

function colony(level = 1) {
  const s = freshEmpire().colony;
  s.integrity = 50;
  s.sites[0] = 'repairDock';
  s.levels[0] = level;
  s.sites[1] = 'solar';
  while (nextEvent(s).title !== 'Спокойный сектор') s.seed++;
  return s;
}
function advance(s) {
  const before = structuredClone(s);
  const r = play(s, { type: 'advance' });
  assert.equal(r.error, null);
  assert.deepEqual(s, before);
  assert.ok(restoreGame(JSON.stringify(r.state)));
  return r.state;
}

test('repair dock uses ordinary validated construction, charges once, and starts repairing only after commissioning', () => {
  let s = colony();
  s.sites[0] = null;
  const cmd = { type: 'build', site: 0, building: 'repairDock' };
  const r = play(s, cmd);
  assert.equal(r.error, null);
  s = r.state;
  assert.equal(s.stock.credits, 300);
  assert.equal(s.stock.alloy, 50);
  assert.equal(s.stock.parts, 27);
  assert.equal(s.construction[0].eta, 3);
  assert.match(actionError(s, cmd), /занят/);
  for (let i = 0; i < 3; i++) {
    assert.equal(productionReport(s).repair, 0);
    s = advance(s);
  }
  assert.equal(s.sites[0], 'repairDock');
  assert.equal(s.construction.length, 0);
  assert.equal(productionReport(s).repair, 5);
  assert.ok(restoreEmpire({ ...freshEmpire(), colony: s }));
  assert.match(actionError(colony(), { ...cmd, site: 9 }), /не подходит/);
});

test('levels repair 5/10/15 percentage points with scaled materials and upkeep; multiple docks add together', () => {
  for (const level of [1, 2, 3]) {
    const s = colony(level),
      r = productionReport(s),
      n = advance(s);
    assert.equal(r.repair, 5 * level);
    assert.equal(r.expense.credits, 4 * level + 1); // solar upkeep
    assert.equal(r.expense.alloy, level);
    assert.equal(r.expense.parts, level);
    assert.equal(n.integrity, 50 + 5 * level);
    assert.equal(n.stock.parts, s.stock.parts - level);
    assert.match(n.journal[0].text, new RegExp(`Авторемонт: \\+${5 * level} п.п.`));
  }
  const s = colony();
  s.sites[2] = 'repairDock';
  s.levels[2] = 2;
  assert.equal(productionReport(s).repair, 15);
  assert.equal(advance(s).integrity, 65);
});

test('repair is capped at 100%; enabled preventive maintenance still consumes materials at full health', () => {
  for (const integrity of [99, 100]) {
    const s = colony();
    s.integrity = integrity;
    const n = advance(s);
    assert.equal(n.integrity, 100);
    assert.equal(n.stock.parts, s.stock.parts - 1);
    assert.match(n.journal[0].text, new RegExp(`Авторемонт: \\+${100 - integrity} п.п.`));
  }
  const s = colony();
  s.integrity = 100;
  while (nextEvent(s).integrity !== -7) s.seed++;
  assert.equal(advance(s).integrity, 98, 'dock mitigates damage from the same shift');
});

test('blackout or missing inputs stops repairs, but idle facilities still charge upkeep; mothballing stops all costs', () => {
  for (const missing of ['alloy', 'parts']) {
    const s = colony();
    s.stock[missing] = 0;
    const report = productionReport(s);
    assert.equal(report.repair, 0);
    assert.deepEqual(report.idle, [0]);
    assert.equal(report.expense.credits, 5);
    assert.equal(report.expense.alloy, 0);
    assert.equal(report.expense.parts, 0);
    assert.equal(advance(s).integrity, 50);
  }
  const s = colony(3);
  s.sites[1] = null;
  assert.equal(productionReport(s).repair, 0);
  assert.equal(advance(s).integrity, 50);
  s.enabled[0] = false;
  const report = productionReport(s);
  assert.equal(report.repair, 0);
  assert.deepEqual(report.idle, []);
  assert.equal(report.expense.credits, 0);
  assert.equal(report.expense.parts, 0);
});

test('dock can consume this-shift factory output, but not freight that arrives after production', () => {
  const s = colony();
  s.sites[1] = 'factory';
  s.stock.parts = 0;
  assert.equal(productionReport(s).repair, 5);
  assert.equal(advance(s).stock.parts, 2);
  s.sites[1] = 'solar';
  s.freight = [{ cargo: 'parts', quantity: 10, eta: 1 }];
  const n = advance(s);
  assert.equal(n.integrity, 50);
  assert.equal(n.stock.parts, 10);
  assert.equal(productionReport(n).repair, 5);
});

test('repairs combine with shortage damage rather than granting immunity, and can recover an endless zero-integrity colony', () => {
  const s = colony();
  s.stock.supplies = 0;
  assert.equal(advance(s).integrity, 50 - 18 + 5);
  s.stock.supplies = 65;
  s.integrity = 0;
  const n = advance(s);
  assert.equal(n.integrity, 5);
  assert.equal(n.outcome, 'playing');
});

test('offline catch-up uses the same repair rules and remains bounded and immutable', () => {
  const p = freshEmpire();
  p.colony = colony();
  const before = structuredClone(p);
  const a = advanceDueEmpire(p, SHIFT_MS, SHIFT_MS * 3, { user: 'alice', sectors: [] });
  assert.equal(a.shifts, 3);
  assert.equal(a.profile.colony.stock.parts, p.colony.stock.parts - 3);
  assert.ok(restoreEmpire(a.profile));
  assert.deepEqual(p, before);
});

test('protocol accepts only the dock build intent, never client-provided repair strength; old saves remain valid', () => {
  const request = {
    version: 1,
    worldVersion: 1,
    op: 'action',
    action: { type: 'build', site: 0, building: 'repairDock' },
  };
  assert.equal(parseGalaxyCommand(request).command.action.building, 'repairDock');
  assert.throws(() => parseGalaxyCommand({ ...request, action: { ...request.action, repair: 100 } }));
  assert.ok(restoreEmpire(freshEmpire()));
  assert.equal(BUILDINGS.repairDock.repair, 5);
});
