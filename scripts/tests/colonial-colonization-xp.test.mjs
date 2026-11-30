import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  advanceDueEmpire,
  NEW_COLONY_XP,
  GALAXY,
  GALAXY_SIZE,
  GALAXY_NEIGHBORS,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import { freshFleet } from '../../src/lib/colonialFleet.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const user = 'alice',
  now = 1000000;
const rows = () =>
  GALAXY.map((s) => ({ id: s.id, owner: null, garrison: 0, development: 1, shieldUntil: 0, version: 1 }));
const order = (p, c, sectors, time = now, defender) =>
  applyEmpire(p, c, { user, sectors, now: time, training: true, defender });
function ready() {
  const p = freshEmpire();
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  p.tech.fleet = 5;
  return p;
}
const claim = { op: 'sector', mode: 'claim', sector: 0, strength: 1 };
const neighbor = GALAXY_NEIGHBORS[0].find((id) => !GALAXY[id].gateway);
test('each first neutral colony awards coordinator XP in addition to existing one-time badges', () => {
  const p = ready(),
    sectors = rows(),
    before = structuredClone(p);
  const first = order(p, claim, sectors);
  assert.equal(first.profile.xp, p.xp + 75 + NEW_COLONY_XP);
  assert.deepEqual(first.profile.colonizationRewards, [0]);
  assert.match(first.message, /Бонус новой колонии: \+50 XP/);
  assert.equal(first.profile.colony.journal[0].text, first.message);
  sectors[0] = first.sector;
  const second = order(first.profile, { ...claim, sector: neighbor }, sectors, now + 60000);
  assert.equal(second.profile.xp, first.profile.xp + NEW_COLONY_XP);
  assert.deepEqual(new Set(second.profile.colonizationRewards), new Set([0, neighbor]));
  assert.deepEqual(p, before);
  assert.ok(restoreEmpire(second.profile));
});
test('abandon/reclaim and loss/recapture cannot farm XP for the same system', () => {
  const sectors = rows();
  let result = order(ready(), claim, sectors),
    p = result.profile;
  sectors[0] = result.sector;
  result = order(p, { ...claim, mode: 'abandon' }, sectors);
  p = result.profile;
  sectors[0] = result.sector;
  const xp = p.xp;
  result = order(p, claim, sectors, now + 60000);
  assert.equal(result.profile.xp, xp);
  assert.ok(!result.message.includes('Бонус новой колонии'));
  p = result.profile;
  sectors[0] = { ...result.sector, owner: 'bob', shieldUntil: 0, garrison: 1 };
  sectors[neighbor].owner = user;
  p.badges.push('conqueror');
  result = order(p, { ...claim, mode: 'attack', strength: 2 }, sectors, now + 120000);
  assert.equal(result.profile.xp, xp);
  assert.equal(result.sector.owner, user);
});
test('successful garrison captures reward once and atomically preserve legacy defender history without altering home or XP', () => {
  const p = ready(),
    defender = ready(),
    sectors = rows();
  p.badges = ['conqueror'];
  sectors[neighbor].owner = user;
  sectors[0].owner = 'bob';
  sectors[0].garrison = 1;
  const before = structuredClone(defender);
  const result = order(p, { ...claim, mode: 'attack', strength: 2 }, sectors, now, defender);
  assert.equal(result.profile.xp, p.xp + NEW_COLONY_XP);
  assert.deepEqual(result.defender.colonizationRewards, [0]);
  assert.deepEqual(result.defender.colony, defender.colony);
  assert.equal(result.defender.xp, defender.xp);
  assert.deepEqual(defender, before);
  const failed = order(p, { ...claim, mode: 'attack', strength: 1 }, sectors);
  assert.equal(failed.profile.xp, p.xp);
  assert.ok(!failed.profile.colonizationRewards.includes(0));
});
test('fleet victory rewards the coordinator, not the defender, while defeat and repeat victories do not', () => {
  const p = ready(),
    defender = ready(),
    sectors = rows();
  p.badges = ['conqueror'];
  p.fleet = freshFleet();
  p.fleet.ships.cruiser = 8;
  defender.fleet = freshFleet();
  sectors[neighbor].owner = user;
  sectors[0].owner = 'bob';
  sectors[0].garrison = 1;
  const won = order(p, { op: 'battle', sector: 0 }, sectors, now, defender);
  assert.equal(won.sector.owner, user);
  assert.equal(won.profile.xp, p.xp + NEW_COLONY_XP);
  assert.equal(won.defender.xp, defender.xp);
  assert.deepEqual(won.defender.colonizationRewards, [0]);
  const repeat = order(won.profile, { op: 'battle', sector: 0 }, sectors, now + 60000, defender);
  assert.equal(repeat.profile.xp, won.profile.xp);
  const weak = ready();
  weak.fleet = freshFleet();
  weak.fleet.ships.frigate = 1;
  weak.badges = ['conqueror'];
  defender.fleet.ships.frigate = 20;
  const lost = order(weak, { op: 'battle', sector: 0 }, sectors, now, defender);
  assert.equal(lost.sector.owner, 'bob');
  assert.equal(lost.profile.xp, weak.xp);
  assert.ok(!lost.profile.colonizationRewards.includes(0));
});
test('old currently-owned systems seed history without retroactive XP, including before abandonment', () => {
  const p = ready(),
    sectors = rows();
  p.badges = ['pioneer'];
  sectors[0].owner = user;
  const result = order(p, { ...claim, mode: 'abandon' }, sectors);
  assert.equal(result.profile.xp, p.xp);
  assert.deepEqual(result.profile.colonizationRewards, [0]);
  sectors[0] = result.sector;
  const reclaimed = order(result.profile, claim, sectors);
  assert.equal(reclaimed.profile.xp, p.xp);
  assert.ok(restoreEmpire(p));
  assert.equal(p.colonizationRewards, undefined);
});
test('automatic expansion grants the same bonus once per new system and catch-up replay cannot duplicate it', () => {
  const p = ready(),
    sectors = rows();
  sectors[0].owner = user;
  p.tech.expansion = 1;
  p.expansionProgress = 5;
  p.badges = ['pioneer'];
  const result = advanceDueEmpire(p, now, now, { user, sectors });
  assert.equal(result.sectors.length, 1);
  const id = result.sectors[0].id;
  assert.notEqual(id, 0);
  assert.equal(result.profile.xp, p.xp + 2 + NEW_COLONY_XP);
  assert.deepEqual(new Set(result.profile.colonizationRewards), new Set([0, id]));
  assert.match(result.profile.colony.journal[0].text, /Автоэкспансия:.*\+50 XP/);
  const changed = sectors.map((s) => (s.id === id ? result.sectors[0] : s));
  const again = advanceDueEmpire(result.profile, result.nextShiftAt, now, { user, sectors: changed });
  assert.equal(again.shifts, 0);
  assert.equal(again.profile.xp, result.profile.xp);
  let seq = p,
    seqRows = sectors;
  for (let i = 0; i < 12; i++) {
    const r = advanceDueEmpire(seq, now + i * SHIFT_MS, now + i * SHIFT_MS, { user, sectors: seqRows });
    seq = r.profile;
    for (const s of r.sectors) seqRows = seqRows.map((row) => (row.id === s.id ? s : row));
  }
  const offline = advanceDueEmpire(p, now, now + 11 * SHIFT_MS, { user, sectors });
  assert.deepEqual(offline.profile, seq);
});
test('reward history is bounded, unique, private server state; malformed saves and forged commands are rejected', () => {
  const p = ready();
  for (const history of [
    null,
    {},
    [0, 0],
    [-1],
    [GALAXY_SIZE],
    [0.5],
    ['1'],
    [null],
    Array(1),
    Array(GALAXY_SIZE + 1).fill(0),
  ]) {
    assert.equal(restoreEmpire({ ...p, colonizationRewards: history }), null);
  }
  assert.ok(restoreEmpire({ ...p, colonizationRewards: [0, GALAXY_SIZE - 1] }));
  assert.ok(restoreEmpire({ ...p, colonizationRewards: [] }));
  for (const extra of [{ xp: 9999 }, { colonizationRewards: [] }, { reward: 9999 }])
    assert.throws(() => parseGalaxyCommand({ version: 1, worldVersion: 1, ...claim, ...extra }));
  const a = order(p, claim, rows()).profile,
    b = order(p, claim, rows()).profile;
  assert.equal(a.xp, b.xp); // separate per-world profiles do not share history
  assert.deepEqual(a.colonizationRewards, b.colonizationRewards);
});
