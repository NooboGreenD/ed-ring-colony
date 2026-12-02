import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  restoreEmpire,
  normalizeEmpire,
  applyEmpire,
  advanceDueEmpire,
  empireProduction,
  empireDevelopmentYield,
  expeditionDuration,
  TECH,
  technologyCost,
  SHIFT_MS,
  GALAXY,
  STARTER_IDS,
} from '../../src/lib/colonialGalaxy.ts';
import { ADVANCED_RESEARCH, researchDependencies } from '../../src/lib/colonialResearchRules.ts';
import {
  EMPIRE_SKILLS,
  empireSkillPoints,
  empireSkillRequirements,
  skillDependencies,
} from '../../src/lib/colonialEmpireSkills.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
import { freshFleet, fleetBattle, fleetPower } from '../../src/lib/colonialFleet.ts';
import { productionReport } from '../../src/lib/colonialGame.ts';
const user = 'pilot',
  now = 1000000;
const rows = () =>
  GALAXY.map((s) => ({ id: s.id, owner: null, development: 1, garrison: 0, shieldUntil: 0, version: 1 }));
function ready() {
  const p = freshEmpire(4000);
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  return p;
}
const command = (p, c, sectors = rows(), extra = {}) =>
  applyEmpire(p, c, { user, sectors, now, training: true, ...extra });
const tick = (p) => command(p, { op: 'action', action: { type: 'advance' } }).profile;
function industry() {
  const p = ready();
  p.colony.seed = 0;
  p.colony.sites = [
    'solar',
    'solar',
    'mine',
    'refinery',
    'factory',
    'lab',
    'repairDock',
    'farm',
    null,
    null,
    null,
    null,
  ];
  p.colony.levels = [5, 5, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1];
  p.colony.integrity = 50;
  Object.assign(p.tech, { extraction: 3, automation: 2, computation: 2, recovery: 2 });
  p.skills = { quartermaster: 1, metallurgist: 2, scientist: 2, engineer: 1 };
  return p;
}

test('forty-two advanced branches form an acyclic rank-gated progression with higher costs, without gating old research', () => {
  assert.equal(Object.keys(ADVANCED_RESEARCH).length, 45);
  assert.equal(Object.keys(TECH).length, 54);
  for (const id of Object.keys(TECH)) {
    function visit(tech, path = []) {
      assert.ok(!path.includes(tech));
      for (const dep of researchDependencies(tech, TECH[tech].max)) {
        assert.ok(dep.rank <= TECH[dep.tech].max);
        visit(dep.tech, [...path, tech]);
      }
    }
    visit(id);
    if (!Object.hasOwn(ADVANCED_RESEARCH, id) && id !== 'administration')
      assert.deepEqual(researchDependencies(id, 1), []);
  }
  let p = ready();
  const before = structuredClone(p);
  assert.throws(() => command(p, { op: 'research', tech: 'extraction' }), /Экономика.*2/);
  assert.deepEqual(p, before);
  p.tech.economy = 2;
  p = command(p, { op: 'research', tech: 'extraction' }).profile;
  assert.equal(p.tech.extraction, 1);
  assert.equal(p.colony.stock.data, 960);
  assert.equal(p.colony.stock.credits, 9840);
  assert.throws(() => command(p, { op: 'research', tech: 'extraction' }), /Экономика.*3/);
  p.tech.economy = 6;
  for (let i = 1; i < 5; i++) p = command(p, { op: 'research', tech: 'extraction' }).profile;
  assert.equal(p.tech.extraction, 5);
  assert.throws(() => command(p, { op: 'research', tech: 'extraction' }), /Максимальный|Требуется/);
  assert.deepEqual(technologyCost('automation', 2), { data: 180, credits: 720 });
});

test('all advanced requirements are enforced by the server, including rising adjacent-rank gates', () => {
  for (const tech of Object.keys(ADVANCED_RESEARCH))
    for (let rank = 0; rank < TECH[tech].max; rank++) {
      const p = ready();
      p.tech[tech] = rank;
      const deps = researchDependencies(tech, rank + 1);
      assert.throws(() => command(p, { op: 'research', tech }));
      for (const dep of deps) p.tech[dep.tech] = dep.rank;
      const result = command(p, { op: 'research', tech }).profile;
      assert.equal(result.tech[tech], rank + 1);
      for (const dep of deps) {
        const missing = structuredClone(p);
        missing.tech[dep.tech] = dep.rank - 1;
        assert.throws(() => command(missing, { op: 'research', tech }), /Требуется/);
      }
    }
});

test('skills spend earned XP levels once, enforce branch/level gates and reject malformed or forged client state', () => {
  let p = freshEmpire();
  assert.equal(empireSkillPoints(p), 0);
  assert.throws(() => command(p, { op: 'skill', skill: 'quartermaster' }), /очков/);
  p.xp = 400;
  assert.equal(empireSkillPoints(p), 2);
  assert.throws(() => command(p, { op: 'skill', skill: 'scientist' }), /Интендант/);
  const xp = p.xp,
    stock = structuredClone(p.colony.stock);
  p = command(p, { op: 'skill', skill: 'quartermaster' }).profile;
  assert.equal(p.skills.quartermaster, 1);
  assert.equal(empireSkillPoints(p), 1);
  assert.equal(p.xp, xp);
  assert.deepEqual(p.colony.stock, stock);
  p = command(p, { op: 'skill', skill: 'scientist' }).profile;
  assert.equal(empireSkillPoints(p), 0);
  assert.throws(() => command(p, { op: 'skill', skill: 'quartermaster' }), /очков/);
  p.xp = 4000;
  for (let i = 1; i < 3; i++) p = command(p, { op: 'skill', skill: 'quartermaster' }).profile;
  assert.throws(() => command(p, { op: 'skill', skill: 'quartermaster' }), /Максимальный/);
  assert.ok(restoreEmpire(p));
  for (const skill of Object.keys(EMPIRE_SKILLS))
    assert.equal(
      parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'skill', skill }).command.skill,
      skill,
    );
  for (const input of [
    { op: 'skill', skill: '__proto__' },
    { op: 'skill', skill: 'quartermaster', rank: 3 },
    { op: 'skill', skill: 'quartermaster', xp: 1000 },
    { op: 'research', tech: 'extraction', skills: { quartermaster: 3 } },
  ])
    assert.throws(() => parseGalaxyCommand({ version: 1, worldVersion: 1, ...input }));
  for (const skills of [
    null,
    [],
    { quartermaster: 4 },
    { quartermaster: -1 },
    { quartermaster: 0.5 },
    { quartermaster: '1' },
    { invented: 1 },
  ])
    assert.equal(restoreEmpire({ ...p, skills }), null);
  assert.equal(restoreEmpire({ ...p, xp: 0 }), null);
  const waiting = freshEmpire(200);
  waiting.skills = { quartermaster: 1 };
  assert.equal(empireSkillRequirements(waiting, 'quartermaster').available, false);
});

test('legacy v3 saves gain zero-valued new technologies without mutating progress, ownership, XP or existing research', () => {
  const p = ready();
  p.tech.armor = 4;
  p.relayRemainder = { ore: 95 };
  for (const tech of Object.keys(ADVANCED_RESEARCH)) delete p.tech[tech];
  const before = structuredClone(p),
    n = normalizeEmpire(p);
  for (const tech of Object.keys(ADVANCED_RESEARCH)) assert.equal(n.tech[tech], 0);
  assert.equal(n.tech.armor, 4);
  assert.equal(n.xp, p.xp);
  assert.deepEqual(n.colony, p.colony);
  assert.deepEqual(n.relayRemainder, p.relayRemainder);
  assert.equal(n.skills, undefined);
  assert.deepEqual(p, before);
  assert.equal(tick(n).skills, undefined);
  for (const tech of Object.keys(ADVANCED_RESEARCH))
    assert.equal(restoreEmpire({ ...n, tech: { ...n.tech, [tech]: TECH[tech].max + 1 } }), null);
});

test('production and repair combine research/skills once, forecast settlement exactly and pause with their buildings', () => {
  const p = industry(),
    before = structuredClone(p),
    base = productionReport(p.colony),
    gain = empireDevelopmentYield(p);
  assert.deepEqual(gain, {
    dyson: { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 },
    gain: { credits: 0, ore: 6, alloy: 6, parts: 4, supplies: 2, data: 6 },
    repair: 9,
  });
  assert.deepEqual(p, before);
  const report = empireProduction(p, []),
    next = tick(p);
  for (const resource of Object.keys(gain.gain)) {
    assert.equal(report.net[resource], base.net[resource] + gain.gain[resource]);
    assert.equal(next.colony.stock[resource] - p.colony.stock[resource], report.net[resource]);
  }
  assert.equal(report.repair, base.repair + 9);
  assert.equal(next.colony.integrity, Math.min(100, p.colony.integrity + report.repair));
  const off = structuredClone(p);
  for (let i = 2; i <= 6; i++) off.colony.enabled[i] = false;
  assert.deepEqual(empireDevelopmentYield(off), {
    dyson: { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 },
    gain: { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 2, data: 0 },
    repair: 0,
  });
  const blackout = structuredClone(p);
  blackout.colony.enabled[0] = blackout.colony.enabled[1] = false;
  assert.equal(empireDevelopmentYield(blackout).gain.data, 0);
  assert.equal(empireDevelopmentYield(blackout).repair, 0);
  const hungry = structuredClone(p);
  hungry.colony.enabled[2] = false;
  hungry.colony.stock.ore = hungry.colony.stock.alloy = hungry.colony.stock.parts = 0;
  assert.equal(empireDevelopmentYield(hungry).gain.alloy, 0);
  assert.equal(empireDevelopmentYield(hungry).gain.parts, 0);
  assert.equal(empireDevelopmentYield(hungry).gain.data, 0);
  assert.equal(empireDevelopmentYield(hungry).repair, 0);
});

test('end-of-shift boosts cannot feed recipes early or reward unfinished buildings, are amplified once by Dyson but not by relays', () => {
  const p = industry();
  p.colony.stock.ore = 0;
  p.colony.enabled[2] = false;
  p.colony.sites[8] = 'mine';
  p.colony.enabled[8] = true;
  p.colony.construction = [{ site: 8, building: 'mine', eta: 1 }];
  p.colony.sites[8] = null;
  p.colony.freight = [{ cargo: 'ore', quantity: 100, eta: 1 }];
  assert.equal(empireDevelopmentYield(p).gain.ore, 0);
  assert.equal(empireDevelopmentYield(p).gain.alloy, 0);
  const next = tick(p);
  assert.equal(next.colony.sites[8], 'mine');
  assert.equal(next.colony.stock.alloy, p.colony.stock.alloy + productionReport(p.colony).net.alloy);
  assert.ok(empireDevelopmentYield(next).gain.alloy > 0);
  assert.ok(empireDevelopmentYield(next).gain.ore > 0);
  const amplified = industry(),
    normal = empireDevelopmentYield(amplified);
  amplified.colony.dyson = { stage: 5, invested: {} };
  amplified.colony.sites[9] = 'relay';
  const boosted = empireDevelopmentYield(amplified);
  for (const k of Object.keys(normal.gain)) {
    assert.equal(boosted.gain[k], normal.gain[k] * (k === 'credits' ? 1 : 11));
    assert.equal(boosted.dyson[k], boosted.gain[k] - normal.gain[k]);
  }
  assert.equal(boosted.repair, normal.repair);
});

test('offline catch-up equals sequential shifts with advanced yields and never awards extra skill purchases', () => {
  const p = industry();
  const snapshot = structuredClone(p),
    sectors = rows();
  let seq = p;
  for (let i = 0; i < 20; i++)
    seq = applyEmpire(
      seq,
      { op: 'action', action: { type: 'advance' } },
      { user, sectors, now: now + i * SHIFT_MS, training: true },
    ).profile;
  const result = advanceDueEmpire(p, now, now + 19 * SHIFT_MS, { user, sectors });
  assert.equal(result.shifts, 20);
  assert.deepEqual(result.profile, seq);
  assert.deepEqual(p, snapshot);
  assert.deepEqual(result.profile.skills, p.skills);
  assert.ok(restoreEmpire(result.profile));
});

test('navigation stacks with a learned skill on real orders while abandonment preserves the existing cooldown', () => {
  const p = ready();
  p.tech.navigation = 3;
  p.skills = { navigator: 3 };
  assert.equal(expeditionDuration(p), 21000);
  assert.equal(expeditionDuration(freshEmpire()), 60000);
  const sectors = rows(),
    target = STARTER_IDS[0];
  const claim = command(p, { op: 'sector', mode: 'claim', sector: target, strength: 1 }, sectors);
  assert.equal(claim.profile.expeditionReadyAt, now + 21000);
  sectors[target] = claim.sector;
  const abandoned = command(
    claim.profile,
    { op: 'sector', mode: 'abandon', sector: target, strength: 1 },
    sectors,
  );
  assert.equal(abandoned.profile.expeditionReadyAt, claim.profile.expeditionReadyAt);
});

test('survival research and skills reduce deterministic casualties for both sides without increasing battle power', () => {
  const f = freshFleet();
  f.ships.frigate = 20;
  assert.deepEqual(fleetPower(f, 0, 0), { attack: 400, defense: 360 });
  const run = (aTech, dTech) => {
    const a = structuredClone(f),
      d = structuredClone(f);
    const result = fleetBattle(
      a,
      d,
      { weapons: 0, armor: 0, ...aTech },
      { weapons: 0, armor: 0, ...dTech },
      0,
    );
    return { a, d, result };
  };
  const base = run({}, {}),
    trained = run({ doctrine: 3, survival: 3 }, { doctrine: 3, survival: 3 });
  assert.ok(trained.a.ships.frigate > base.a.ships.frigate);
  assert.ok(trained.d.ships.frigate > base.d.ships.frigate);
  assert.equal(trained.result.won, base.result.won);
  assert.equal(f.ships.frigate, 20);
  assert.match(trained.result.report, /тактических раундов/);
  assert.ok(trained.result.record.frames.length>=1 && trained.result.record.frames.length<=6);
});
