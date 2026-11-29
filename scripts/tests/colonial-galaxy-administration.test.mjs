import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  restoreEmpire,
  applyEmpire,
  advanceDueEmpire,
  SHIFT_MS,
  ADMINISTRATION_SHIFTS,
  administratorStatus,
  technologyCost,
  GALAXY,
  sectorCost,
} from '../../src/lib/colonialGalaxy.ts';
import {
  BUILDINGS,
  newGame,
  play,
  actionError,
  powerBalance,
  productionReport,
  restoreGame,
  nextEvent,
} from '../../src/lib/colonialGame.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const user = 'pilot';
function empire() {
  const p = freshEmpire();
  p.tech.administration = 1;
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  p.colony.sites[0] = 'dataCenter';
  p.colony.sites[1] = 'solar';
  p.colony.sites[2] = 'farm';
  p.colony.levels[1] = 2;
  return p;
}
function rows() {
  return GALAXY.map((s) => ({
    id: s.id,
    owner: s.id === 0 ? user : null,
    development: 1,
    garrison: s.id === 0 ? 1 : 0,
    shieldUntil: 0,
    version: 1,
  }));
}
function advance(p, sectors = rows(), shifts = 1) {
  return advanceDueEmpire(p, 1000000, 1000000 + (shifts - 1) * SHIFT_MS, { user, sectors });
}

test('administration research has a one-time balanced cost, restores old saves, and rejects forged intent', () => {
  const p = freshEmpire();
  delete p.tech.administration;
  assert.equal(restoreEmpire(p).tech.administration, 0);
  assert.deepEqual(technologyCost('administration', 0), { data: 60, credits: 240 });
  p.tech.administration = 0;
  p.colony.stock.data = 60;
  const next = applyEmpire(
    p,
    { op: 'research', tech: 'administration' },
    { user, sectors: rows(), now: 1 },
  ).profile;
  assert.equal(next.tech.administration, 1);
  assert.equal(next.colony.stock.data, 0);
  assert.equal(next.colony.stock.credits, p.colony.stock.credits - 240);
  assert.throws(
    () => applyEmpire(next, { op: 'research', tech: 'administration' }, { user, sectors: rows(), now: 1 }),
    /Максимальный/,
  );
  assert.equal(p.tech.administration, 0);
  for (const progress of [-1, 7, 1.5, '6'])
    assert.equal(restoreEmpire({ ...next, administrationProgress: progress }), null);
  assert.equal(
    parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'research', tech: 'administration' }).command.tech,
    'administration',
  );
  for (const injection of [
    { op: 'administration', progress: 6 },
    { op: 'research', tech: 'administration', progress: 6 },
    { op: 'action', action: { type: 'build', site: 0, building: 'dataCenter', level: 5 } },
  ])
    assert.throws(() => parseGalaxyCommand({ version: 1, worldVersion: 1, ...injection }));
});

test('data center is research-gated, unique including construction, has one level and ordinary paid construction', () => {
  let p = freshEmpire();
  p.colony.stock.alloy = 100;
  const command = { op: 'action', action: { type: 'build', site: 0, building: 'dataCenter' } };
  assert.throws(() => applyEmpire(p, command, { user, sectors: rows(), now: 1 }), /исследуйте/);
  p.tech.administration = 1;
  p = applyEmpire(p, command, { user, sectors: rows(), now: 1 }).profile;
  assert.equal(p.colony.stock.credits, 200);
  assert.equal(p.colony.stock.alloy, 40);
  assert.equal(p.colony.stock.parts, 15);
  assert.equal(p.colony.construction[0].eta, 3);
  assert.match(actionError(p.colony, { type: 'build', site: 1, building: 'dataCenter' }), /один/);
  for (let i = 0; i < 3; i++) p.colony = play(p.colony, { type: 'advance' }).state;
  assert.equal(p.colony.sites[0], 'dataCenter');
  assert.ok(restoreGame(JSON.stringify(p.colony)));
  assert.match(actionError(p.colony, { type: 'upgrade', site: 0 }), /один уровень/);
  assert.match(actionError(newGame(), { type: 'build', site: 0, building: 'dataCenter' }), /постоянной/);
  const invalid = structuredClone(p.colony);
  invalid.sites[1] = 'dataCenter';
  assert.equal(restoreGame(JSON.stringify(invalid)), null);
});

test('upkeep is exactly one supply and ten power plus four credits, not multiplied by empire size', () => {
  const p = empire(),
    off = structuredClone(p);
  off.colony.enabled[0] = false;
  const onReport = productionReport(p.colony),
    offReport = productionReport(off.colony);
  assert.equal(powerBalance(off.colony) - powerBalance(p.colony), 10);
  assert.equal(onReport.expense.supplies - offReport.expense.supplies, 1);
  assert.equal(onReport.expense.credits - offReport.expense.credits, 4);
  assert.equal(BUILDINGS.dataCenter.power, -10);
});

test('one upgrade every six working shifts, paid normally, lowest-development own colony first; input state immutable', () => {
  const p = empire(),
    sectors = rows();
  sectors[0].development = 2;
  sectors[4].owner = user;
  sectors[4].garrison = 1;
  sectors[5].owner = 'rival';
  sectors[5].garrison = 1;
  const before = structuredClone({ p, sectors });
  assert.equal(advance(p, sectors, 5).sectors.length, 0);
  const normal = advance({ ...p, tech: { ...p.tech, administration: 0 } }, sectors, 6),
    result = advance(p, sectors, 6);
  assert.equal(result.sectors.length, 1);
  assert.equal(result.sectors[0].id, 4);
  assert.equal(result.sectors[0].development, 2);
  assert.equal(result.sectors[0].version, 2);
  const cost = sectorCost({ op: 'sector', mode: 'develop', sector: 4, strength: 1 }, sectors[4]);
  for (const k of Object.keys(cost))
    assert.equal(normal.profile.colony.stock[k] - result.profile.colony.stock[k], cost[k]);
  assert.equal(result.profile.administrationProgress, 0);
  assert.deepEqual({ p, sectors }, before);
  assert.ok(restoreEmpire(result.profile));
  const single = advance(p, rows(), 12);
  assert.equal(single.sectors[0].development, 3);
  assert.equal(single.sectors[0].version, 3);
});

test('offline batches equal sequential shifts, preserve production timing and do not spend player orders or expedition cooldown', () => {
  const p = empire(),
    sectors = rows();
  let current = p,
    world = structuredClone(sectors);
  for (let i = 0; i < 12; i++) {
    const next = advanceDueEmpire(current, 1000000 + i * SHIFT_MS, 1000000 + i * SHIFT_MS, {
      user,
      sectors: world,
    });
    current = next.profile;
    for (const s of next.sectors) world[s.id] = s;
  }
  const bulk = advance(p, sectors, 12);
  assert.deepEqual(bulk.profile, current);
  assert.equal(bulk.sectors[0].development, 3);
  assert.equal(bulk.profile.colony.actions, 4);
  assert.equal(bulk.profile.expeditionReadyAt, 0);
  assert.equal(bulk.profile.lastAdvanceAt, 1000000 + 11 * SHIFT_MS);
  const noAdmin = advance({ ...p, tech: { ...p.tech, administration: 0 } }, sectors, 6);
  const admin = advance(p, sectors, 6);
  assert.equal(
    admin.profile.colony.stock.ore,
    noAdmin.profile.colony.stock.ore,
    'sixth shift uses old infrastructure; yield increases next shift',
  );
});

test('blackout, missing supplies, disabled/demolished/newly built center and low integrity pause work; ready work waits for materials', () => {
  for (const mutate of [
    (p) => {
      p.tech.administration = 0;
    },
    (p) => {
      p.colony.sites[0] = null;
    },
    (p) => {
      p.colony.enabled[0] = false;
    },
    (p) => {
      p.colony.sites[1] = null;
    },
    (p) => {
      p.colony.sites[2] = null;
      p.colony.stock.supplies = 6;
    },
    (p) => {
      p.colony.integrity = 0;
    },
  ]) {
    const p = empire();
    p.administrationProgress = 5;
    mutate(p);
    assert.equal(
      administratorStatus(
        p,
        rows().filter((s) => s.owner === user),
      ).running,
      false,
    );
    const result = advance(p);
    assert.equal(result.sectors.length, 0);
    assert.equal(result.profile.administrationProgress, 5);
  }
  const p = empire();
  p.colony.stock.parts = 0;
  p.administrationProgress = 5;
  const wait = advance(p);
  assert.equal(wait.sectors.length, 0);
  assert.equal(wait.profile.administrationProgress, 6);
  wait.profile.colony.stock.parts = 8;
  const ready = advance(wait.profile);
  assert.equal(ready.sectors[0].development, 2);
  assert.equal(ready.profile.colony.stock.parts, 0);
  const built = empire();
  built.colony.sites[0] = null;
  built.colony.construction = [{ site: 0, building: 'dataCenter', eta: 1 }];
  built.administrationProgress = 5;
  assert.equal(advance(built).sectors.length, 0);
  const maxed = rows();
  maxed[0].development = 3;
  assert.equal(advance(p, maxed).profile.administrationProgress, 0);
});
