import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  advanceDueEmpire,
  restoreEmpire,
  BADGES,
  SHIFT_MS,
  GALAXY,
} from '../../src/lib/colonialGalaxy.ts';
import { freshFleet } from '../../src/lib/colonialFleet.ts';
import { settleExpeditionReturns } from '../../src/lib/colonialExpeditions.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_TIERS,
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_IDS,
  achievementView,
  achievementValues,
  recordAchievements,
  validAchievementProgress,
} from '../../src/lib/colonialAchievements.ts';
const now = 1800000000000,
  context = { user: 'alice', sectors: [], now };
const order = (p, c, ctx = context) => applyEmpire(p, c, ctx).profile;

test('20 distinct achievement series have 60 attainable ordered ranks and 1700 cosmetic collection points', () => {
  assert.equal(ACHIEVEMENT_IDS.length, 20);
  assert.equal(new Set(Object.values(ACHIEVEMENTS).map((a) => a.icon)).size, 20);
  for (const a of Object.values(ACHIEVEMENTS)) {
    assert.ok(ACHIEVEMENT_CATEGORIES[a.category]);
    assert.equal(a.thresholds.length, 3);
    assert.ok(a.thresholds[0] > 0 && a.thresholds[0] < a.thresholds[1] && a.thresholds[1] < a.thresholds[2]);
  }
  const p = freshEmpire();
  p.achievementProgress = Object.fromEntries(
    ACHIEVEMENT_IDS.map((id) => [id, ACHIEVEMENTS[id].thresholds[2]]),
  );
  const view = achievementView(p);
  assert.equal(
    view.reduce((s, a) => s + a.rank, 0),
    60,
  );
  assert.equal(
    view.reduce((s, a) => s + a.points, 0),
    1700,
  );
  assert.equal(ACHIEVEMENT_TIERS.length, 3);
  assert.ok(restoreEmpire(p));
});
test('legacy badges backfill their first rank without changing XP, inventing events or mutating saves on reads', () => {
  const p = freshEmpire(600);
  p.badges = Object.keys(BADGES);
  const copy = structuredClone(p);
  const all = achievementView(p);
  for (const id of p.badges) assert.ok(all.find((a) => a.id === id).rank >= 1);
  assert.equal(achievementValues(p).merchant, 1);
  assert.equal(achievementValues(p).pioneer, 1);
  assert.deepEqual(p, copy);
  assert.equal(restoreEmpire(p).achievementProgress, undefined);
  const n = order(p, { op: 'visibility', visible: true });
  assert.equal(n.xp, 600);
  assert.equal(n.achievementProgress.builder, 3);
  assert.equal(n.achievementProgress.veteran, 100);
  assert.deepEqual(p, copy);
});
test('ranks resolve exact boundaries and progress bars stay finite including zero and full completion', () => {
  for (const id of ACHIEVEMENT_IDS)
    for (let rank = 0; rank < 3; rank++)
      for (const delta of [-1, 0]) {
        const p = freshEmpire();
        p.achievementProgress = { [id]: ACHIEVEMENTS[id].thresholds[rank] + delta };
        const a = achievementView(p).find((a) => a.id === id);
        assert.equal(a.rank, delta === -1 ? rank : rank + 1);
        assert.ok(Number.isFinite(a.progress) && a.progress >= 0 && a.progress <= 100);
      }
});
test('recorded stock, building and fleet peaks survive spending, demolition and losses; queues and empty sites give no credit', () => {
  let p = freshEmpire();
  p.colony.stock.credits = 10000;
  p.colony.stock.supplies = 1000;
  p.colony.sites[0] = 'mine';
  p.colony.levels[0] = 5;
  p.colony.sites[1] = 'relay';
  p.colony.levels[1] = 3;
  p.fleet = freshFleet();
  p.fleet.ships.frigate = 20;
  p.fleet.queue = [{ ship: 'cruiser', quantity: 10, eta: 1 }];
  recordAchievements(p);
  const xp = p.xp,
    view = achievementValues(p);
  assert.equal(view.armada, 20);
  assert.equal(view.foundation, 2);
  assert.equal(view.builder, 5);
  assert.equal(view.satellites, 3);
  p.colony.stock.credits = 0;
  p.colony.stock.supplies = 0;
  p.colony.sites.fill(null);
  p.fleet.ships.frigate = 0;
  recordAchievements(p);
  assert.equal(achievementValues(p).wealth, 10000);
  assert.equal(achievementValues(p).provisions, 1000);
  assert.equal(achievementValues(p).armada, 20);
  assert.equal(achievementValues(p).builder, 5);
  assert.equal(p.xp, xp);
  assert.ok(restoreEmpire(p));
});
test('production sets, technology ranks, coordinator skills, commander levels and completed Dyson stages use real state', () => {
  const p = freshEmpire(4000);
  ['mine', 'refinery', 'factory', 'lab'].forEach((b, i) => {
    p.colony.sites[i] = b;
    p.colony.levels[i] = i === 0 ? 3 : 5;
  });
  p.tech.economy = 5;
  p.tech.armor = 10;
  p.tech.weapons = 5;
  p.skills = { quartermaster: 3, scientist: 3, navigator: 3, pathfinder: 1 };
  p.fleet = freshFleet();
  p.fleet.commanders = [
    { id: 1, specialty: 'assault', xp: 400 },
    { id: 2, specialty: 'warden', xp: 0 },
  ];
  p.colony.dyson = { stage: 3, invested: { credits: 10 } };
  const v = achievementValues(p);
  assert.equal(v.industrialist, 3);
  assert.equal(v.scientist, 20);
  assert.equal(v.coordinator, 10);
  assert.equal(v.admiralty, 2);
  assert.equal(v.academy, 5);
  assert.equal(v.dyson, 3);
  p.colony.sites[3] = null;
  assert.equal(achievementValues(p).industrialist, 0);
});
test('successful neutral claims and arrived purchase parties increment once; old 75 XP awards do not repeat for ranks', () => {
  let p = freshEmpire();
  p.badges = ['pioneer', 'merchant'];
  p.achievementProgress = { pioneer: 9, merchant: 9 };
  const rows = GALAXY.map((s) => ({
    id: s.id,
    owner: null,
    garrison: 0,
    development: 1,
    shieldUntil: 0,
    version: 1,
  }));
  p = order(p, { op: 'sector', mode: 'claim', sector: 0, strength: 1 }, { ...context, sectors: rows });
  assert.equal(p.achievementProgress.pioneer, 10);
  assert.equal(p.xp, 50);
  assert.equal(achievementView(p).find((a) => a.id === 'pioneer').rank, 2);
  p.colony.freight = [
    { cargo: 'ore', quantity: 10, eta: 1 },
    { cargo: 'credits', quantity: 20, eta: 1 },
    { cargo: 'alloy', quantity: 10, eta: 2 },
  ];
  const expectedXP = p.xp + 2;
  p = order(p, { op: 'action', action: { type: 'advance' } }, { ...context, training: true });
  assert.equal(p.achievementProgress.merchant, 10);
  assert.equal(p.xp, expectedXP);
  p = order(p, { op: 'visibility', visible: true });
  assert.equal(p.achievementProgress.merchant, 10);
  assert.equal(p.achievementProgress.pioneer, 10);
});
test('territorial high-water marks survive abandoning a colony and do not grant ranks to rivals', () => {
  let p = freshEmpire();
  const rows = GALAXY.map((s) => ({
    id: s.id,
    owner: s.id < 10 ? 'alice' : 'bob',
    garrison: 5,
    development: 2,
    shieldUntil: 0,
    version: 1,
  }));
  p = order(p, { op: 'sector', mode: 'abandon', sector: 0, strength: 1 }, { ...context, sectors: rows });
  assert.equal(p.achievementProgress.empire, 10);
  assert.equal(p.achievementProgress.developer, 10);
  assert.equal(p.achievementProgress.bastion, 10);
  rows.forEach((s) => (s.owner = 'bob'));
  p = order(p, { op: 'visibility', visible: true }, { ...context, sectors: rows });
  assert.equal(p.achievementProgress.empire, 10);
  assert.equal(achievementValues(freshEmpire(), []).empire, 0);
});
test('offline shifts and expedition returns advance collection once without adding XP or treating active groups as completed', () => {
  let p = freshEmpire();
  p.colony.cycle = 499;
  const shifted = advanceDueEmpire(p, now, now, context);
  assert.equal(shifted.profile.achievementProgress.veteran, 500);
  assert.equal(achievementView(shifted.profile).find((a) => a.id === 'veteran').rank, 2);
  const expected = order(p, { op: 'action', action: { type: 'advance' } }, { ...context, training: true });
  assert.deepEqual(shifted.profile, expected);
  const sent = order(freshEmpire(), { op: 'expedition', mission: 'debris' });
  assert.equal(achievementValues(sent).expeditions, 0);
  const r = settleExpeditionReturns(sent, now + 300000);
  assert.equal(r.profile.achievementProgress.expeditions, 1);
  assert.equal(r.profile.xp, sent.xp + 5);
  assert.equal(achievementView(r.profile).find((a) => a.id === 'expeditions').rank, 1);
  assert.equal(settleExpeditionReturns(r.profile, now + 999999).completed, 0);
  assert.equal(r.profile.achievementProgress.expeditions, 1);
});
test('progress maps are bounded, strict and cannot be forged in protocol intents or claimed through a client command', () => {
  const p = freshEmpire();
  assert.equal(restoreEmpire(p).achievementProgress, undefined);
  for (const raw of [
    null,
    [],
    1,
    { fake: 1 },
    { wealth: 100001 },
    { foundation: 13 },
    { merchant: 1.5 },
    { pioneer: -1 },
    { scientist: '1' },
  ]) {
    assert.equal(validAchievementProgress(raw), false);
    assert.equal(restoreEmpire({ ...p, achievementProgress: raw }), null);
  }
  for (const raw of [
    { op: 'achievement', id: 'wealth', rank: 3 },
    { op: 'visibility', visible: true, achievementProgress: { wealth: 100000 } },
    { op: 'skill', skill: 'quartermaster', points: 1000 },
  ])
    assert.throws(() => parseGalaxyCommand({ worldId: 1, version: 1, worldVersion: 1, ...raw }));
});
