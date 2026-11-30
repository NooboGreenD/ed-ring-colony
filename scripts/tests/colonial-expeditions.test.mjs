import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  advanceDueEmpire,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import {
  EXPEDITION_MISSIONS,
  expeditionOffer,
  expeditionCapacity,
  settleExpeditionReturns,
} from '../../src/lib/colonialExpeditions.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
import { EMPIRE_SKILLS, empireSkillRequirements } from '../../src/lib/colonialEmpireSkills.ts';
const now = 1800000000000;
const context = { user: 'test', sectors: [], now };
const dispatch = (p, mission = 'debris', at = now) =>
  applyEmpire(p, { op: 'expedition', mission }, { ...context, now: at }).profile;
const funded = () => {
  const p = freshEmpire();
  p.colony.stock.supplies = 10000;
  p.tech.logistics = 3;
  p.tech.economy = 5;
  p.tech.shipyard = 3;
  return p;
};

test('five discrete missions charge supplies once, freeze server time/rewards, preserve unrelated state and survive reload', () => {
  for (const [mission, m] of Object.entries(EXPEDITION_MISSIONS)) {
    const p = funded(),
      before = structuredClone(p),
      n = dispatch(p, mission);
    assert.deepEqual(p, before);
    assert.equal(n.colony.stock.supplies, p.colony.stock.supplies - m.supplies);
    for (const k of ['credits', 'ore', 'alloy', 'parts', 'data'])
      assert.equal(n.colony.stock[k], p.colony.stock[k]);
    assert.equal(n.xp, p.xp);
    assert.equal(n.expeditionReadyAt, p.expeditionReadyAt);
    assert.deepEqual(n.fleet, p.fleet);
    assert.equal(n.colony.actions, p.colony.actions);
    assert.deepEqual(n.expeditions.active[0], {
      id: 1,
      mission,
      sentAt: now,
      returnsAt: now + m.minutes * 60000,
      supplies: m.supplies,
      rewards: m.rewards,
      xp: m.xp,
    });
    assert.equal(n.expeditions.nextId, 2);
    assert.ok(restoreEmpire(JSON.stringify(n)));
  }
});
test('supply shortages, technology gates, integrity and parallel capacity are authoritative and immutable on rejection', () => {
  const p = freshEmpire(),
    before = structuredClone(p);
  assert.throws(() => dispatch(p, 'mining'), /технологий/);
  p.colony.stock.supplies = 11;
  assert.throws(() => dispatch(p), /снабжения/);
  p.colony.stock.supplies = 100;
  p.colony.integrity = 39;
  assert.throws(() => dispatch(p), /целостность/);
  p.colony.integrity = 40;
  const n = dispatch(p),
    copy = structuredClone(n);
  assert.throws(() => dispatch(n), /заняты/);
  assert.deepEqual(n, copy);
  assert.equal(before.expeditions, undefined);
  assert.throws(() => dispatch(p, '__proto__'), /Неизвестная/);
  for (const at of [0, -1, NaN, Infinity, now + 0.5, Number.MAX_SAFE_INTEGER])
    assert.throws(() => dispatch(p, 'debris', at), /время/);
});
test('arrivals are exact, immutable and idempotent; missions can be sent again only as a new paid flight', () => {
  const p = dispatch(funded()),
    f = p.expeditions.active[0],
    stock = { ...p.colony.stock };
  assert.equal(settleExpeditionReturns(p, f.returnsAt - 1).completed, 0);
  const r = settleExpeditionReturns(p, f.returnsAt);
  assert.equal(r.completed, 1);
  assert.equal(p.expeditions.active.length, 1);
  assert.equal(r.profile.expeditions.active.length, 0);
  assert.equal(r.profile.xp, p.xp + 5);
  for (const [k, v] of Object.entries(f.rewards)) assert.equal(r.profile.colony.stock[k], stock[k] + v);
  assert.deepEqual(r.profile.expeditions.reports[0].credited, f.rewards);
  assert.ok(restoreEmpire(r.profile));
  assert.equal(settleExpeditionReturns(r.profile, now + 86400000).profile, r.profile);
  const again = dispatch(r.profile, 'debris', f.returnsAt);
  assert.equal(again.expeditions.active[0].id, 2);
  assert.equal(again.colony.stock.supplies, r.profile.colony.stock.supplies - 12);
});
test('four expedition skills enforce points/dependencies/max ranks and affect only newly dispatched flights', () => {
  let p = funded();
  p.xp = 10000;
  assert.equal(empireSkillRequirements(p, 'pathfinder').available, false);
  p = applyEmpire(p, { op: 'skill', skill: 'quartermaster' }, context).profile;
  for (const id of ['scientist', 'pathfinder', 'provisioner', 'scavenger', 'dispatcher']) {
    const xp = p.xp;
    for (let rank = 1; rank <= EMPIRE_SKILLS[id].max; rank++)
      p = applyEmpire(p, { op: 'skill', skill: id }, context).profile;
    assert.equal(p.xp, xp);
    assert.throws(() => applyEmpire(p, { op: 'skill', skill: id }, context), /Максимальный/);
  }
  assert.equal(expeditionCapacity(p), 3);
  const offer = expeditionOffer(p, 'debris');
  assert.equal(offer.duration, 210000);
  assert.equal(offer.supplies, 9);
  assert.deepEqual(offer.rewards, { credits: 78, ore: 26, data: 3 });
  let n = dispatch(p);
  n = dispatch(n, 'mining');
  n = dispatch(n, 'salvage');
  assert.throws(() => dispatch(n), /заняты/);
  assert.ok(restoreEmpire(n));
  const old = dispatch(funded());
  old.skills = { ...p.skills };
  old.xp = p.xp;
  assert.equal(old.expeditions.active[0].returnsAt, now + 300000);
  assert.deepEqual(old.expeditions.active[0].rewards, EXPEDITION_MISSIONS.debris.rewards);
  assert.equal(restoreEmpire({ ...p, skills: { dispatcher: 3 } }), null);
});
test('server settlement observes warehouse caps and retains only eight completed reports and 48 journal entries', () => {
  let p = funded();
  for (let i = 0; i < 12; i++) {
    p = dispatch(p, 'debris', now + i * 300000);
    p.colony.stock.credits = 99999;
    p.colony.stock.ore = 100000;
    p = settleExpeditionReturns(p, now + (i + 1) * 300000).profile;
  }
  assert.equal(p.colony.stock.credits, 100000);
  assert.equal(p.colony.stock.ore, 100000);
  assert.equal(p.expeditions.reports.length, 8);
  assert.deepEqual(p.expeditions.reports[0].credited, { credits: 1, ore: 0, data: 3 });
  assert.ok(p.colony.journal.length <= 48);
  assert.ok(restoreEmpire(p));
});
test('offline settlement orders return timestamps against economic shifts and respects bounded catch-up', () => {
  const initial = dispatch(funded(), 'mining');
  initial.colony.seed = 0;
  const due = now + SHIFT_MS,
    finish = now + SHIFT_MS * 4;
  const batch = advanceDueEmpire(initial, due, finish, context);
  let p = initial,
    next = due;
  while (next <= finish) {
    p = settleExpeditionReturns(p, next).profile;
    p = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      { ...context, now: next, training: true },
    ).profile;
    next += SHIFT_MS;
  }
  assert.deepEqual(batch.profile, p);
  assert.equal(batch.profile.expeditions.reports[0].settledAt, now + SHIFT_MS * 2);
  const limited = advanceDueEmpire(initial, due, finish, context, 1);
  assert.equal(limited.profile.expeditions.active.length, 1, 'future income must not fund past shifts');
  const caught = advanceDueEmpire(limited.profile, limited.nextShiftAt, finish, context);
  assert.deepEqual(caught.profile, batch.profile);
});
test('strict intent accepts only mission identity; clients cannot pick costs, rewards, timers or completion', () => {
  for (const mission of Object.keys(EXPEDITION_MISSIONS))
    assert.deepEqual(parseGalaxyCommand({ op: 'expedition', mission, version: 1, worldVersion: 1 }).command, {
      op: 'expedition',
      mission,
    });
  for (const extra of [
    { rewards: { credits: 99999 } },
    { supplies: 0 },
    { returnsAt: now },
    { sentAt: 1 },
    { xp: 500 },
    { profile: funded() },
    { claim: true },
  ])
    assert.throws(() =>
      parseGalaxyCommand({ op: 'expedition', mission: 'debris', version: 1, worldVersion: 1, ...extra }),
    );
  for (const mission of ['constructor', '__proto__', 'invented', null, 0, {}])
    assert.throws(() => parseGalaxyCommand({ op: 'expedition', mission, version: 1, worldVersion: 1 }));
  assert.throws(() => parseGalaxyCommand({ op: 'expeditionClaim', version: 1, worldVersion: 1 }));
});
test('legacy saves are unchanged and malformed expedition histories cannot be restored', () => {
  const legacy = freshEmpire();
  assert.equal(restoreEmpire(legacy).expeditions, undefined);
  const valid = dispatch(funded());
  for (const mutate of [
    (s) => (s.active[0].rewards.credits = 999999),
    (s) => (s.active[0].returnsAt = now),
    (s) => (s.active[0].supplies = 0),
    (s) => (s.active[0].mission = 'constructor'),
    (s) => (s.active[0].xp = 500),
    (s) => (s.active[0].id = 2),
    (s) => s.active.push({ ...s.active[0] }),
    (s) => (s.nextId = 0),
    (s) => (s.active[0].extra = true),
  ]) {
    const p = structuredClone(valid);
    mutate(p.expeditions);
    assert.equal(restoreEmpire(p), null);
  }
  for (const expeditions of [null, [], {}, { nextId: 1, active: [], reports: [], fake: 1 }])
    assert.equal(restoreEmpire({ ...legacy, expeditions }), null);
  const overCapacity = structuredClone(valid);
  overCapacity.expeditions.nextId = 3;
  overCapacity.expeditions.active.push({ ...overCapacity.expeditions.active[0], id: 2 });
  assert.equal(restoreEmpire(overCapacity), null);
  const completed = settleExpeditionReturns(valid, now + 300000).profile;
  completed.expeditions.reports[0].credited.credits = 100;
  assert.equal(restoreEmpire(completed), null);
});
