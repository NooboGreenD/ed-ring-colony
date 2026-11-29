import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  normalizeEmpire,
  restoreEmpire,
  GALAXY,
  adjacent,
  GALAXY_NEIGHBORS,
  sectorError,
  baseInfluence,
} from '../../src/lib/colonialGalaxy.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const sectors = () => GALAXY.map((s) => ({ id: s.id, owner: null, garrison: 0, shieldUntil: 0, version: 1 }));
const context = (rows = sectors(), now = 1000000) => ({ user: 'alice', sectors: rows, now });
const step = (p, c, ctx = context()) => {
  const before = structuredClone(p);
  const r = applyEmpire(p, c, ctx);
  assert.deepEqual(p, before);
  assert.ok(restoreEmpire(r.profile), 'every reachable profile must restore');
  return r;
};
const claim = { op: 'sector', mode: 'claim', sector: 0, strength: 1 };
test('persistent galaxy has 26110 unique adjacent systems with outer gateways', () => {
  assert.equal(GALAXY.length, 26110);
  assert.equal(new Set(GALAXY.map((s) => `${s.q},${s.r}`)).size, 26110);
  assert.ok(GALAXY[0].gateway);
  assert.ok(adjacent(0, 4));
  assert.ok(!adjacent(0, 60));
});
test('endless development survives well beyond old deadlines and zero integrity; home never disappears', () => {
  let p = freshEmpire();
  for (let i = 0; i < 150; i++)
    p = step(p, { op: 'action', action: { type: 'advance' } }, { ...context(), training: true }).profile;
  assert.equal(p.colony.cycle, 151);
  assert.equal(p.colony.outcome, 'playing');
  assert.equal(p.colony.integrity, 0);
  assert.ok(p.badges.includes('veteran'));
  p = step(p, { op: 'relief' }).profile;
  assert.equal(p.colony.integrity, 40);
  assert.equal(p.colony.cycle, 151);
  assert.equal(p.reliefAt, 163);
});
test('server economic pacing is validated, not client-controlled; a pure engine call performs one scheduled shift without session expiry', () => {
  let p = freshEmpire();
  p = step(p, { op: 'action', action: { type: 'advance' } }, context()).profile;
  assert.throws(() => applyEmpire(p, { op: 'action', action: { type: 'advance' } }, context()), /10 минут/);
  const old = p.colony.cycle;
  p = step(
    p,
    { op: 'action', action: { type: 'advance' } },
    context(sectors(), Date.now() + 86400000),
  ).profile;
  assert.equal(p.colony.cycle, old + 1);
});
test('claims spend exact resources and create shield; territory yield applies only to current owner', () => {
  const p = freshEmpire();
  const { profile, sector } = step(p, claim);
  assert.equal(profile.colony.stock.credits, p.colony.stock.credits - 120);
  assert.equal(profile.colony.stock.parts, 23);
  assert.equal(sector.owner, 'alice');
  assert.equal(sector.garrison, 1);
  assert.ok(sector.shieldUntil > 1000000);
  const rows = sectors();
  rows[0] = sector;
  const owned = step(
    profile,
    { op: 'action', action: { type: 'advance' } },
    { ...context(rows), training: true },
  ).profile;
  const lostRows = sectors();
  lostRows[0] = { ...sector, owner: 'bob' };
  const lost = step(
    profile,
    { op: 'action', action: { type: 'advance' } },
    { ...context(lostRows), training: true },
  ).profile;
  const cargo = GALAXY[0].resource;
  assert.equal(owned.colony.stock[cargo] - lost.colony.stock[cargo], GALAXY[0].richness);
});
test('ownership, adjacency, garrisons, shields, expedition cooldown and territorial cap are enforced', () => {
  const p = freshEmpire();
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  const rows = sectors();
  const inner = GALAXY.find((s) => !s.gateway);
  assert.match(sectorError(p, { ...claim, sector: inner.id }, rows, 'alice', 1000000), /маршрута/);
  rows[4] = { ...rows[4], owner: 'alice', garrison: 1 };
  rows[0] = { ...rows[0], owner: 'bob', garrison: 3, shieldUntil: 2000000 };
  assert.match(sectorError(p, claim, rows, 'alice', 1000000), /маяк|занята/);
  assert.match(sectorError(p, { ...claim, mode: 'fortify' }, rows, 'alice', 1000000), /собственную/);
  assert.match(sectorError(p, { ...claim, mode: 'attack' }, rows, 'alice', 1000000), /защита/);
  p.expeditionReadyAt = 1000001;
  assert.match(sectorError(p, claim, rows, 'alice', 1000000), /возвращается/);
  p.expeditionReadyAt = 0;
  for (let i = 1; i <= 8; i++) rows[i] = { ...rows[i], owner: 'alice', garrison: 1 };
  assert.match(sectorError(p, { ...claim, mode: 'attack' }, rows, 'alice', 3000000), /8 владений/);
});
test('deterministic PvP: ties lose, attack costs are spent, stronger fleets capture; fortify never extends shield', () => {
  let p = freshEmpire();
  p.tech.fleet = 5;
  p.colony.stock.credits = 10000;
  p.colony.stock.parts = 1000;
  p.colony.stock.alloy = 1000;
  const rows = sectors();
  rows[4] = { ...rows[4], owner: 'alice', garrison: 1 };
  rows[0] = { ...rows[0], owner: 'bob', garrison: 4 };
  const fail = step(p, { ...claim, mode: 'attack', strength: 4 }, context(rows));
  assert.equal(fail.sector.owner, 'bob');
  assert.equal(fail.sector.garrison, 2);
  assert.equal(fail.profile.colony.stock.parts, 968);
  assert.ok(!fail.profile.badges.includes('conqueror'));
  const win = step(p, { ...claim, mode: 'attack', strength: 5 }, context(rows));
  assert.equal(win.sector.owner, 'alice');
  assert.equal(win.sector.garrison, 1);
  assert.ok(win.profile.badges.includes('conqueror'));
  assert.equal(win.profile.captures, 1);
  rows[0] = { ...rows[0], owner: 'alice', garrison: 2, shieldUntil: 50000 };
  const fortify = step(p, { ...claim, mode: 'fortify' }, context(rows));
  assert.equal(fortify.sector.garrison, 3);
  assert.equal(fortify.sector.shieldUntil, 50000);
});
test('technology consumes data and credits; badges award XP only once and influence follows infrastructure', () => {
  let p = freshEmpire();
  p.colony.stock.data = 100;
  p.colony.stock.credits = 1000;
  p = step(p, { op: 'research', tech: 'fleet' }).profile;
  assert.equal(p.tech.fleet, 1);
  assert.equal(p.colony.stock.data, 80);
  assert.equal(p.xp, 115);
  assert.equal(baseInfluence(p), 100);
  p = step(p, { op: 'research', tech: 'fleet' }).profile;
  assert.equal(p.xp, 155);
  assert.equal(p.colony.stock.data, 40);
  assert.throws(() => applyEmpire(p, { op: 'research', tech: '__proto__' }, context()));
});
test('v1/v2 reset drops missions and records, preserves XP and publication preference without importing resources', () => {
  const p = normalizeEmpire({
    rules: 2,
    xp: 800,
    visible: true,
    bestScore: 9999,
    badges: ['builder'],
    run: { state: { stock: { credits: 999999 } } },
  });
  assert.equal(p.xp, 800);
  assert.equal(p.visible, true);
  assert.equal(p.bestScore, 0);
  assert.equal(p.colony.stock.credits, 380);
  assert.deepEqual(p.legacyBadges, ['builder']);
  assert.ok(restoreEmpire(p));
  assert.throws(() => normalizeEmpire({ rules: 99 }));
});
test('strict protocol rejects client owners, XP, battle results, free resets and legacy mission completion', () => {
  const raw = { version: 1, worldVersion: 1, ...claim };
  assert.equal(parseGalaxyCommand(raw).command.sector, 0);
  for (const patch of [
    { owner: 'victim' },
    { score: 99999 },
    { state: {} },
    { xp: 9999 },
    { sector: 26110 },
    { strength: 7 },
    { mode: 'steal' },
    { worldVersion: 0 },
  ])
    assert.throws(() => parseGalaxyCommand({ ...raw, ...patch }));
  for (const action of [
    { type: 'commission' },
    { type: 'advance', now: 9999 },
    { type: 'convoy', cargo: 'alloy' },
    { type: 'contract', contract: 0 },
  ])
    assert.throws(() => parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'action', action }));
  assert.throws(() => parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'start' }));
});

test('territorial infrastructure has three economic levels, scales cost/yield and survives a takeover', () => {
  const p = freshEmpire();
  p.colony.stock.credits = 10000;
  p.colony.stock.alloy = 1000;
  p.colony.stock.parts = 1000;
  p.tech.fleet = 5;
  const rows = sectors();
  rows[0] = { ...rows[0], owner: 'alice', garrison: 2, development: 1 };
  let result = step(p, { ...claim, mode: 'develop' }, context(rows));
  assert.equal(result.sector.development, 2);
  assert.equal(result.profile.colony.stock.credits, 9900);
  rows[0] = result.sector;
  const advanced = step(
    result.profile,
    { op: 'action', action: { type: 'advance' } },
    { ...context(rows), training: true },
  ).profile;
  const noOwned = step(
    result.profile,
    { op: 'action', action: { type: 'advance' } },
    { ...context(), training: true },
  ).profile;
  assert.equal(advanced.colony.stock.ore - noOwned.colony.stock.ore, 2);
  result = step(result.profile, { ...claim, mode: 'develop' }, context(rows, 2000000));
  assert.equal(result.sector.development, 3);
  assert.equal(result.profile.colony.stock.credits, 9700);
  rows[0] = result.sector;
  assert.match(
    sectorError(result.profile, { ...claim, mode: 'develop' }, rows, 'alice', 3000000),
    /максимального/,
  );
  rows[4] = { ...rows[4], owner: 'alice', garrison: 1 };
  rows[0] = { ...rows[0], owner: 'bob', shieldUntil: 0 };
  const captured = step(p, { ...claim, mode: 'attack', strength: 5 }, context(rows, 4000000));
  assert.equal(captured.sector.development, 3);
  assert.equal(captured.sector.owner, 'alice');
});
