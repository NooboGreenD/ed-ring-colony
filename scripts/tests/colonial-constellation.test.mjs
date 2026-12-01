import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  restoreEmpire,
  autoExpansionRules,
  advanceDueEmpire,
  applyEmpire,
  empireProduction,
  empireDevelopmentYield,
  GALAXY,
  GALAXY_NEIGHBORS,
  SHIFT_MS,
  NEW_COLONY_XP,
} from '../../src/lib/colonialGalaxy.ts';
import { RESEARCH_KEYSTONES } from '../../src/lib/colonialResearchRules.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const user = 'pilot',
  now = 1000000;
const rows = () =>
  GALAXY.map((s) => ({
    id: s.id,
    owner: s.id === 0 ? user : null,
    garrison: s.id === 0 ? 1 : 0,
    development: 1,
    shieldUntil: 0,
    version: 1,
  }));
function ready() {
  const p = freshEmpire(4000);
  p.colony.stock = {
    credits: 100000,
    ore: 10000,
    alloy: 10000,
    parts: 10000,
    supplies: 10000,
    data: 10000,
  };
  p.tech.expansion = 1;
  p.badges = ['pioneer'];
  return p;
}

test('expansion research changes interval, exact rounded bill and new infrastructure for each rank', () => {
  for (let rank = 0; rank <= 5; rank++) {
    const p = ready(),
      sectors = rows();
    Object.assign(p.tech, {
      expansionDrive: rank,
      colonyLogistics: Math.min(rank, 3),
      colonyFabrication: Math.min(rank, 2),
    });
    const rules = autoExpansionRules(p);
    assert.deepEqual(rules, {
      interval: 6 - rank,
      discount: 10 * Math.min(rank, 3),
      development: 1 + Math.min(rank, 2),
    });
    const until = now + (rules.interval - 2) * SHIFT_MS;
    const before = advanceDueEmpire(p, now, until, { user, sectors });
    assert.equal(before.sectors.length, 0);
    const baseline = advanceDueEmpire({ ...p, expansionPaused: true }, now, until + SHIFT_MS, {
      user,
      sectors,
    });
    const result = advanceDueEmpire(before.profile, before.nextShiftAt, until + SHIFT_MS, { user, sectors });
    assert.equal(result.sectors.length, 1);
    assert.equal(result.sectors[0].development, rules.development);
    for (const [k, base] of Object.entries({
      credits: 120,
      alloy: 30,
      parts: 12,
    }))
      assert.equal(
        baseline.profile.colony.stock[k] - result.profile.colony.stock[k],
        Math.ceil((base * (100 - rules.discount)) / 100),
      );
    assert.equal(result.profile.xp, baseline.profile.xp + NEW_COLONY_XP);
    assert.ok(GALAXY_NEIGHBORS[0].includes(result.sectors[0].id));
    assert.equal(result.profile.expansionProgress, 0);
  }
});
test('manual founding keeps full price and infrastructure I; client cannot request automatic privileges', () => {
  const p = ready(),
    sectors = rows();
  Object.assign(p.tech, {
    expansionDrive: 3,
    colonyLogistics: 3,
    colonyFabrication: 2,
  });
  const id = GALAXY_NEIGHBORS[0].find((i) => !GALAXY[i].gateway);
  const command = { op: 'sector', mode: 'claim', sector: id, strength: 1 };
  const result = applyEmpire(p, command, {
    user,
    sectors,
    now,
    training: true,
  });
  assert.equal(p.colony.stock.credits - result.profile.colony.stock.credits, 120);
  assert.equal(p.colony.stock.alloy - result.profile.colony.stock.alloy, 30);
  assert.equal(p.colony.stock.parts - result.profile.colony.stock.parts, 12);
  assert.equal(result.sector.development, 1);
  for (const automatic of [true, 1, 'true'])
    assert.throws(() =>
      parseGalaxyCommand({
        ...command,
        version: 1,
        worldVersion: 1,
        automatic,
      }),
    );
});
test('upgraded offline catch-up equals individual authoritative shifts, including territory, bills and XP', () => {
  const p = ready(),
    sectors = rows();
  Object.assign(p.tech, {
    expansionDrive: 3,
    colonyLogistics: 3,
    colonyFabrication: 2,
    tradeNexus: 1,
  });
  p.skills = { magnate: 1, logistician: 1 };
  const before = structuredClone({ p, sectors }),
    end = now + 11 * SHIFT_MS;
  const batch = advanceDueEmpire(p, now, end, { user, sectors });
  let profile = p,
    next = now,
    current = sectors;
  for (let i = 0; i < 12; i++) {
    const one = advanceDueEmpire(profile, next, next, {
      user,
      sectors: current,
    });
    profile = one.profile;
    next = one.nextShiftAt;
    current = current.map((s) => one.sectors.find((c) => c.id === s.id) ?? s);
  }
  assert.deepEqual(profile, batch.profile);
  assert.equal(next, batch.nextShiftAt);
  for (const changed of batch.sectors) assert.deepEqual(current[changed.id], changed);
  assert.equal(batch.sectors.length, 4);
  assert.deepEqual({ p, sectors }, before);
  assert.equal(
    advanceDueEmpire(batch.profile, batch.nextShiftAt, end, {
      user,
      sectors: current,
    }).shifts,
    0,
  );
});
test('upgrades keep pause, no-unlock, no-funds and rival-neighbor protection; blocked progress caps at new interval', () => {
  const p = ready(),
    sectors = rows();
  Object.assign(p.tech, {
    expansionDrive: 3,
    colonyLogistics: 3,
    colonyFabrication: 2,
  });
  p.expansionProgress = 6;
  const poor = structuredClone(p);
  poor.colony.stock.parts = 0;
  const blocked = advanceDueEmpire(poor, now, now, { user, sectors });
  assert.equal(blocked.sectors.length, 0);
  assert.equal(blocked.profile.expansionProgress, 3);
  for (const profile of [
    { ...p, expansionPaused: true },
    { ...p, tech: { ...p.tech, expansion: 0 } },
  ])
    assert.equal(advanceDueEmpire(profile, now, now, { user, sectors }).sectors.length, 0);
  const candidate = GALAXY_NEIGHBORS[0].find((i) => !GALAXY[i].gateway),
    rival = GALAXY_NEIGHBORS[candidate].find((i) => i !== 0);
  sectors[rival].owner = 'rival';
  assert.ok(
    advanceDueEmpire(p, now, now, { user, sectors }).sectors.every(
      (s) => s.id !== candidate && !GALAXY_NEIGHBORS[s.id].includes(rival),
    ),
  );
});
test('notable production nodes grant real output only on working buildings, stipend independent of buildings', () => {
  const p = ready();
  p.colony.sites = [
    'solar',
    'solar',
    'mine',
    'refinery',
    'factory',
    'lab',
    'repairDock',
    null,
    null,
    null,
    null,
    null,
  ];
  p.colony.levels = [5, 5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  p.colony.enabled = Array(12).fill(true);
  const base = empireDevelopmentYield(p);
  Object.assign(p.tech, {
    tradeNexus: 1,
    industryNexus: 1,
    scienceNexus: 1,
    repairNexus: 1,
  });
  p.skills = { fabricator: 1 };
  const next = empireDevelopmentYield(p);
  for (const [k, v] of Object.entries({
    credits: 25,
    ore: 2,
    alloy: 1,
    parts: 1,
    data: 2,
  }))
    assert.equal(next.gain[k] - base.gain[k], v);
  assert.equal(next.repair - base.repair, 3);
  const idle = empireDevelopmentYield(p, [2, 3, 4, 5, 6]);
  assert.deepEqual(idle.gain, {
    credits: 25,
    ore: 0,
    alloy: 0,
    parts: 0,
    supplies: 0,
    data: 0,
  });
  assert.equal(idle.repair, 0);
  p.colony.enabled.fill(false);
  assert.deepEqual(empireDevelopmentYield(p).gain, idle.gain);
});
test('network skill passives follow current ownership and feed visible production totals', () => {
  const p = ready(),
    owned = [{ id: 0, development: 1 }];
  const baseline = empireProduction(p, owned);
  p.skills = { magnate: 1, logistician: 1 };
  const boosted = empireProduction(p, owned);
  assert.equal(boosted.net.credits - baseline.net.credits, 5);
  assert.equal(boosted.net.supplies - baseline.net.supplies, 2);
  const none = empireProduction(p, []);
  p.skills = {};
  assert.deepEqual(none.net, empireProduction(p, []).net);
});
test('legacy saves receive zero new tech without changing ownership rewards, XP or learned skills; invalid ranks rejected', () => {
  const p = ready();
  p.skills = { governor: 2 };
  p.colonizationRewards = [0];
  const additions = ['expansionDrive', 'colonyLogistics', 'colonyFabrication', ...RESEARCH_KEYSTONES];
  additions.forEach((k) => delete p.tech[k]);
  const before = structuredClone(p),
    restored = restoreEmpire(p);
  assert.ok(restored);
  for (const k of additions) assert.equal(restored.tech[k], 0);
  assert.equal(restored.xp, p.xp);
  assert.deepEqual(restored.skills, p.skills);
  assert.deepEqual(restored.colonizationRewards, [0]);
  assert.deepEqual(p, before);
  for (const [key, value] of [
    ['expansionDrive', 6],
    ['colonyLogistics', -1],
    ['colonyFabrication', 3],
    ['tradeNexus', 2],
    ['scienceNexus', 0.5],
  ])
    assert.equal(restoreEmpire({ ...restored, tech: { ...restored.tech, [key]: value } }), null);
});


test('router ranks IV and V are paid, require logistics V/VI, survive restore and cannot exceed one founding per shift', () => {
  let p=ready(); p.tech.expansionDrive=3; p.tech.logistics=4;
  const sectors=rows();
  const research=()=>applyEmpire(p,{op:'research',tech:'expansionDrive'},{user,sectors,now}).profile;
  assert.throws(research,/Требуется/);
  p.tech.logistics=5;
  const before=structuredClone(p);
  p=research();
  assert.equal(p.tech.expansionDrive,4);
  assert.equal(p.colony.stock.data,before.colony.stock.data-320);
  assert.equal(p.colony.stock.credits,before.colony.stock.credits-1280);
  assert.throws(research,/Требуется/);
  p.tech.logistics=6;
  p=research();
  assert.equal(p.tech.expansionDrive,5);
  assert.equal(p.colony.stock.data,before.colony.stock.data-720);
  assert.equal(p.colony.stock.credits,before.colony.stock.credits-2880);
  assert.ok(restoreEmpire(p));
  assert.throws(research,/Максимальный/);
  // A previously stalled six-shift timer cannot found six systems at once.
  p.expansionProgress=6;
  const one=advanceDueEmpire(p,now,now,{user,sectors});
  assert.equal(one.sectors.length,1);
  assert.equal(one.profile.expansionProgress,0);
  const paused=advanceDueEmpire({...p,expansionPaused:true},now,now,{user,sectors});
  assert.equal(paused.sectors.length,0);
  const empty=structuredClone(p);empty.colony.stock.parts=0;
  assert.equal(advanceDueEmpire(empty,now,now,{user,sectors}).sectors.length,0);
});
