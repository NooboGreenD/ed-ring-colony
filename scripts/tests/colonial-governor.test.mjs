import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  empireShiftIncome,
  empireProduction,
  advanceDueEmpire,
  SHIFT_MS,
  GALAXY,
} from '../../src/lib/colonialGalaxy.ts';
import {
  empireSkillEffect,
  empireSkillRequirements,
  empireSkillPoints,
} from '../../src/lib/colonialEmpireSkills.ts';
import { nextEvent } from '../../src/lib/colonialGame.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const user = 'pilot',
  now = 1000000;
const rows = () =>
  Array.from({ length: 4 }, (_, id) => ({
    id,
    owner: id < 2 ? user : id === 2 ? 'rival' : null,
    development: (id % 3) + 1,
    garrison: 1,
    shieldUntil: 0,
    version: 1,
  }));
const run = (p, c, sectors = rows(), time = now) =>
  applyEmpire(p, c, { user, sectors, now: time, training: true });
const tick = (p, sectors = rows(), time = now) =>
  run(p, { op: 'action', action: { type: 'advance' } }, sectors, time).profile;
function ready() {
  const p = freshEmpire(1000);
  p.skills = { quartermaster: 1, financier: 1 };
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  return p;
}
test('governor costs one point per rank, requires financial specialization and levels 4/5/6, never grants instant credits', () => {
  let p = ready();
  delete p.skills.financier;
  assert.equal(empireSkillRequirements(p, 'governor').available, false);
  assert.throws(() => run(p, { op: 'skill', skill: 'governor' }), /Финансовый управляющий/);
  p.skills.financier = 1;
  for (let rank = 1; rank <= 3; rank++) {
    p.xp = 200 * (rank + 2) - 1;
    assert.equal(empireSkillRequirements(p, 'governor').available, false);
    assert.throws(() => run(p, { op: 'skill', skill: 'governor' }));
    p.xp = 200 * (rank + 2);
    assert.equal(empireSkillRequirements(p, 'governor').available, true);
    const before = structuredClone(p),
      points = empireSkillPoints(p);
    p = run(p, { op: 'skill', skill: 'governor' }).profile;
    assert.equal(p.skills.governor, rank);
    assert.equal(empireSkillPoints(p), points - 1);
    assert.equal(p.xp, before.xp);
    assert.deepEqual(p.colony.stock, before.colony.stock);
    assert.equal(
      empireSkillEffect('governor', rank),
      `+${10 * rank} кредитов за смену с каждого своего форпоста`,
    );
    assert.ok(restoreEmpire(p));
  }
  p.xp = 4000;
  assert.throws(() => run(p, { op: 'skill', skill: 'governor' }), /Максимальный/);
});
test('each owned system grants credits at every rank independent of resource, special type and development', () => {
  const p = ready();
  const ids = [
    ...new Set(
      [...new Set(GALAXY.map((s) => s.resource))]
        .map((resource) => GALAXY.find((s) => s.resource === resource).id)
        .concat(
          ['trade', 'archive', 'forge', 'garden'].map((type) => GALAXY.find((s) => s.special === type).id),
        ),
    ),
  ];
  for (let rank = 1; rank <= 3; rank++)
    for (const id of ids)
      for (const development of [1, 2, 3]) {
        const base = empireShiftIncome(p, [{ id, development }]);
        const q = structuredClone(p);
        q.skills.governor = rank;
        const report = empireShiftIncome(q, [{ id, development }]);
        assert.equal(report.bonus.credits - base.bonus.credits, 10 * rank);
        assert.deepEqual(report.colonialRevenue, { colonies: 1, perColony: 10 * rank, credits: 10 * rank });
        for (const k of ['ore', 'alloy', 'parts', 'supplies', 'data'])
          assert.equal(report.bonus[k], base.bonus[k]);
      }
  p.skills.governor = 3;
  assert.equal(
    empireShiftIncome(
      p,
      ids.map((id) => ({ id })),
    ).colonialRevenue.credits,
    ids.length * 30,
  );
  assert.equal(empireShiftIncome(p, []).colonialRevenue.credits, 0);
});
test('real settlement counts only current own colonies, not rival/neutral systems or the home, and equals the forecast', () => {
  for (let rank = 1; rank <= 3; rank++) {
    const p = ready();
    p.skills.governor = rank;
    const sectors = rows(),
      owned = sectors.filter((s) => s.owner === user),
      before = structuredClone(p);
    const forecast = empireProduction(p, owned),
      n = tick(p, sectors);
    assert.equal(forecast.colonialRevenue.credits, 2 * 10 * rank);
    assert.equal(n.colony.stock.credits, p.colony.stock.credits + forecast.net.credits);
    const base = ready();
    assert.equal(n.colony.stock.credits - tick(base, sectors).colony.stock.credits, 20 * rank);
    assert.deepEqual(p, before);
  }
  const p = ready();
  p.skills.governor = 3;
  const base = ready();
  assert.equal(tick(p, []).colony.stock.credits, tick(base, []).colony.stock.credits);
});
test('abandonment and loss remove the recurring bonus, while development alone does not multiply it', () => {
  const p = ready();
  p.skills.governor = 3;
  const sectors = rows();
  const abandoned = run(p, { op: 'sector', mode: 'abandon', sector: 0, strength: 1 }, sectors);
  const changed = sectors.map((s) => (s.id === 0 ? abandoned.sector : s));
  assert.equal(
    empireProduction(
      abandoned.profile,
      changed.filter((s) => s.owner === user),
    ).colonialRevenue.credits,
    30,
  );
  assert.equal(
    tick(abandoned.profile, changed).colony.stock.credits,
    abandoned.profile.colony.stock.credits + empireProduction(abandoned.profile, [changed[1]]).net.credits,
  );
  changed[1] = { ...changed[1], owner: 'rival' };
  assert.equal(
    empireProduction(
      p,
      changed.filter((s) => s.owner === user),
    ).colonialRevenue.credits,
    0,
  );
  const richer = rows().map((s) => ({ ...s, development: 3 }));
  assert.equal(
    empireProduction(
      p,
      richer.filter((s) => s.owner === user),
    ).colonialRevenue.credits,
    60,
  );
});
test('satellites amplify colonial credits with exact fractional carry, without multiplying flat financier/economy income', () => {
  const p = ready();
  p.skills.governor = 1;
  p.tech.economy = 2;
  p.colony.sites[0] = 'solar';
  p.colony.levels[0] = 5;
  p.colony.sites[9] = 'relay';
  const owned = [{ id: 0, development: 1 }];
  const a = empireShiftIncome(p, owned);
  assert.equal(a.colonialRevenue.credits, 10);
  assert.equal(a.relay.gain.credits, 0);
  assert.equal(a.relay.remainder.credits, 50);
  assert.equal(a.bonus.credits, 20); // 10 colonial + 10 economy, financier separately +50
  const n = tick(p, [{ ...rows()[0], development: 1 }]);
  const b = empireShiftIncome(n, owned);
  assert.equal(b.relay.gain.credits, 1);
  assert.equal(b.relay.remainder.credits, 0);
  assert.equal(b.bonus.credits, 21);
  assert.equal(empireProduction(n, owned).development.gain.credits, 50);
  p.colony.dyson = { stage: 5, invested: {} };
  assert.equal(empireShiftIncome(p, owned).colonialRevenue.credits, 10);
  p.colony.enabled[9] = false;
  assert.equal(empireShiftIncome(p, owned).bonus.credits, 20);
  p.colony.enabled[9] = true;
  p.colony.dyson = undefined;
  p.colony.enabled[0] = false;
  p.colony.sites[1] = 'dataCenter';
  assert.equal(empireShiftIncome(p, owned).relay.percent, 0);
  assert.equal(empireShiftIncome(p, owned).colonialRevenue.credits, 10);
});
test('old saves keep zero colonial income; invalid ranks, overspent points and forged ownership/effects are rejected', () => {
  const p = ready();
  assert.ok(restoreEmpire(p));
  assert.equal(empireShiftIncome(p, [{ id: 0 }]).colonialRevenue.credits, 0);
  for (const rank of [-1, 0.5, 4, '1', null]) {
    const q = ready();
    q.skills.governor = rank;
    assert.equal(restoreEmpire(q), null);
  }
  const q = ready();
  q.xp = 400;
  q.skills.governor = 1;
  assert.equal(restoreEmpire(q), null);
  assert.equal(
    parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'skill', skill: 'governor' }).command.skill,
    'governor',
  );
  for (const extra of [{ rank: 3 }, { credits: 9999 }, { owned: [0, 1] }, { colonialRevenue: 9999 }])
    assert.throws(() =>
      parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'skill', skill: 'governor', ...extra }),
    );
});
test('offline colony income and relay carry equal sequential shifts, and rereading cannot pay twice', () => {
  const p = ready();
  p.skills.governor = 3;
  p.colony.sites[0] = 'solar';
  p.colony.levels[0] = 5;
  p.colony.sites[9] = 'relay';
  const before = structuredClone(p),
    sectors = rows();
  let seq = p;
  for (let i = 0; i < 20; i++) seq = tick(seq, sectors, now + i * SHIFT_MS);
  const result = advanceDueEmpire(p, now, now + 19 * SHIFT_MS, { user, sectors });
  assert.equal(result.shifts, 20);
  assert.deepEqual(result.profile, seq);
  const again = advanceDueEmpire(result.profile, result.nextShiftAt, now + 19 * SHIFT_MS, { user, sectors });
  assert.equal(again.shifts, 0);
  assert.deepEqual(again.profile, result.profile);
  assert.deepEqual(p, before);
  assert.ok(restoreEmpire(seq));
});
