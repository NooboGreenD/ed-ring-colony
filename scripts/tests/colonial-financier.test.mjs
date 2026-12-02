import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  empireProduction,
  empireDevelopmentYield,
  advanceDueEmpire,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import {
  empireSkillEffect,
  empireSkillPoints,
  empireSkillRequirements,
} from '../../src/lib/colonialEmpireSkills.ts';
import { nextEvent } from '../../src/lib/colonialGame.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const context = { user: 'pilot', sectors: [], now: 1000000, training: true };
const command = (p, c) => applyEmpire(p, c, context).profile;
const tick = (p) => command(p, { op: 'action', action: { type: 'advance' } });
function ready() {
  const p = freshEmpire(800);
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  p.skills = { quartermaster: 1 };
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  return p;
}
test('financier buys exactly one rank per point with rising level gates and no credit debit or instant payout', () => {
  let p = ready();
  delete p.skills;
  assert.equal(empireSkillRequirements(p, 'financier').available, false);
  assert.throws(() => command(p, { op: 'skill', skill: 'financier' }), /Интендант/);
  p.skills = { quartermaster: 1 };
  const stock = structuredClone(p.colony.stock);
  for (let rank = 1; rank <= 3; rank++) {
    p.xp = 200 * (rank + 1) - 1;
    assert.equal(empireSkillRequirements(p, 'financier').available, false);
    assert.throws(() => command(p, { op: 'skill', skill: 'financier' }));
    p.xp = 200 * (rank + 1);
    const before = structuredClone(p),
      points = empireSkillPoints(p);
    assert.equal(empireSkillRequirements(p, 'financier').available, true);
    p = command(p, { op: 'skill', skill: 'financier' });
    assert.equal(p.skills.financier, rank);
    assert.equal(empireSkillPoints(p), points - 1);
    assert.equal(p.xp, before.xp);
    assert.deepEqual(p.colony.stock, stock);
    assert.equal(empireSkillEffect('financier', rank), `+${50 * rank} кредитов за смену`);
    assert.ok(restoreEmpire(p));
  }
  p.xp = 4000;
  assert.throws(() => command(p, { op: 'skill', skill: 'financier' }), /Максимальный/);
});
test('all three ranks pay the advertised additive credit bonus once per shift even without operational buildings', () => {
  for (let rank = 1; rank <= 3; rank++) {
    const p = ready();
    p.skills.financier = rank;
    const base = ready();
    // Leave an unpowered data center: income is independent of operational facilities.
    p.colony.sites[0] = base.colony.sites[0] = 'dataCenter';
    const before = structuredClone(p);
    const forecast = empireProduction(p, []),
      n = tick(p),
      normal = tick(base);
    assert.equal(forecast.development.gain.credits, 50 * rank);
    assert.equal(forecast.income.credits - empireProduction(base, []).income.credits, 50 * rank);
    assert.equal(n.colony.stock.credits - normal.colony.stock.credits, 50 * rank);
    assert.equal(n.colony.stock.credits, p.colony.stock.credits + forecast.net.credits);
    assert.deepEqual(n.colony.stock.supplies, normal.colony.stock.supplies);
    assert.deepEqual(p, before);
  }
});
test('financier never compounds with Dyson, satellite levels or economy research', () => {
  const p = ready();
  p.skills.financier = 3;
  p.tech.economy = 10;
  const expected = empireDevelopmentYield(p);
  p.colony.dyson = { stage: 5, invested: {} };
  p.colony.sites[9] = 'relay';
  p.colony.levels[9] = 5;
  const actual = empireDevelopmentYield(p);
  assert.equal(actual.gain.credits, expected.gain.credits);
  assert.equal(actual.dyson.credits, 0);
  assert.equal(actual.repair, expected.repair);
  // The financier remains flat; the fixture's recurring supplies now follow realm-wide Dyson rules.
  assert.equal(actual.gain.supplies, expected.gain.supplies * 11);
  assert.equal(actual.dyson.supplies, expected.gain.supplies * 10);
  assert.equal(expected.gain.credits, 150);
  const owned = [{ id: 0, development: 3 }];
  const base = structuredClone(p);
  delete base.skills.financier;
  const boosted = empireProduction(p, owned),
    normal = empireProduction(base, owned);
  assert.equal(boosted.net.credits - normal.net.credits, 150);
  assert.deepEqual(boosted.bonus, normal.bonus);
});
test('non-shift orders and repeated forecasts never pay credits or increase market receipts', () => {
  const p = ready();
  p.skills.financier = 3;
  const base = structuredClone(p);
  delete base.skills.financier;
  const before = structuredClone(p);
  for (let i = 0; i < 5; i++) empireProduction(p, []);
  assert.deepEqual(p, before);
  for (const action of [
    { type: 'trade', cargo: 'ore', direction: 'sell' },
    { type: 'trade', cargo: 'ore', direction: 'buy' },
    { type: 'build', site: 0, building: 'mine' },
  ]) {
    const n = command(p, { op: 'action', action }),
      normal = command(base, { op: 'action', action });
    assert.deepEqual(n.colony.stock, normal.colony.stock);
    assert.deepEqual(n.colony.freight, normal.colony.freight);
  }
});
test('optional skill is compatible with old saves and rejects forged, excess or overspent ranks and command fields', () => {
  const old = ready();
  assert.ok(restoreEmpire(old));
  assert.equal(empireDevelopmentYield(old).gain.credits, 0);
  for (const rank of [-1, 0.5, 4, '1', null]) {
    const p = ready();
    p.skills.financier = rank;
    assert.equal(restoreEmpire(p), null);
  }
  const p = ready();
  p.xp = 200;
  p.skills.financier = 1;
  assert.equal(restoreEmpire(p), null);
  assert.equal(
    parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'skill', skill: 'financier' }).command.skill,
    'financier',
  );
  for (const extra of [{ rank: 3 }, { credits: 9999 }, { gain: { credits: 9999 } }, { xp: 9999 }])
    assert.throws(() =>
      parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'skill', skill: 'financier', ...extra }),
    );
});
test('offline catch-up pays each shift once and agrees with sequential settlement and forecast', () => {
  const p = ready();
  p.skills.financier = 3;
  const before = structuredClone(p);
  let seq = p;
  for (let i = 0; i < 20; i++)
    seq = applyEmpire(
      seq,
      { op: 'action', action: { type: 'advance' } },
      { ...context, now: context.now + i * SHIFT_MS },
    ).profile;
  const result = advanceDueEmpire(p, context.now, context.now + 19 * SHIFT_MS, {
    user: 'pilot',
    sectors: [],
  });
  assert.equal(result.shifts, 20);
  assert.deepEqual(result.profile, seq);
  const base = ready();
  const normal = advanceDueEmpire(base, context.now, context.now + 19 * SHIFT_MS, {
    user: 'pilot',
    sectors: [],
  });
  assert.equal(result.profile.colony.stock.credits - normal.profile.colony.stock.credits, 3000);
  const again = advanceDueEmpire(result.profile, result.nextShiftAt, context.now + 19 * SHIFT_MS, {
    user: 'pilot',
    sectors: [],
  });
  assert.equal(again.shifts, 0);
  assert.deepEqual(again.profile, result.profile);
  assert.deepEqual(p, before);
  assert.ok(restoreEmpire(result.profile));
});
