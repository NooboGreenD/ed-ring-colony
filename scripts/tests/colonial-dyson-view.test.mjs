import test from 'node:test';
import assert from 'node:assert/strict';
import { freshEmpire, applyEmpire, GALAXY } from '../../src/lib/colonialGalaxy.ts';
import { DYSON_REQUIRED, DYSON_STAGES } from '../../src/lib/colonialMegastructures.ts';
import { dysonProject, dysonContribution } from '../../src/lib/colonialDysonView.ts';

function prepared(stage = 0) {
  const p = freshEmpire();
  DYSON_REQUIRED.forEach((kind, i) => {
    p.colony.sites[i] = kind;
    p.colony.levels[i] = 5;
  });
  for (const k in p.colony.stock) p.colony.stock[k] = 3000000;
  p.tech.dyson = 1;
  p.colony.dyson = { stage, invested: {} };
  return p;
}

test('Dyson view: prerequisites use stored levels; lost buildings block only new investments', () => {
  const p = prepared();
  assert.equal(dysonProject(p).ready, true);
  p.colony.levels[0] = 4;
  const view = dysonProject(p);
  assert.equal(view.studied, true);
  assert.equal(view.ready, false);
  assert.equal(view.requirements.filter((r) => !r.ready).length, 1);
  assert.equal(dysonContribution(p, 'credits', 1).valid, false);
  p.tech.dyson = 0;
  p.colony.levels[0] = 5;
  p.colony.stock.data = 19;
  assert.ok(dysonProject(p).researchReasons.some((r) => r.includes('20 исследований')));
  p.colony.stock.data = 20;
  assert.deepEqual(dysonProject(p).researchReasons, []);
  assert.equal(dysonContribution(p, 'credits', 1).valid, false);
});

test('Dyson view: funding is a mean of material shares, not unlike resource totals', () => {
  const p = prepared();
  p.colony.dyson.invested.credits = 5000;
  assert.equal(dysonProject(p).fundingPercent, 20);
  assert.equal(dysonProject(p).paidMaterials, 1);
  assert.equal(dysonContribution(p, 'credits', 1).valid, false);
  p.colony.dyson.invested.ore = 500;
  assert.equal(dysonProject(p).fundingPercent, 30);
  assert.equal(dysonProject(p).bonus, 0);
});

test('Dyson view: contributions validate integers, remaining stock and per-request limit', () => {
  const p = prepared(4);
  const before = structuredClone(p);
  for (const amount of ['', 0, -1, 1.5, 'no', Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, 100001]) {
    assert.equal(dysonContribution(p, 'credits', amount).valid, false, String(amount));
  }
  assert.equal(dysonContribution(p, 'food', 1).valid, false);
  assert.equal(dysonContribution(p, 'credits', 100000).valid, true);
  assert.equal(dysonContribution(p, 'credits', 100000).max, 100000);
  assert.deepEqual(p, before);
  p.colony.stock.credits = 35;
  assert.equal(dysonContribution(p, 'credits', 36).valid, false);
  assert.equal(dysonContribution(p, 'credits', 35).afterStock, 0);
  assert.equal(dysonContribution(p, 'credits', 35).max, 35);
  p.colony.dyson.invested.credits = 999990;
  assert.equal(dysonContribution(p, 'credits', 11).valid, false);
  assert.equal(dysonContribution(p, 'credits', 10).max, 10);
  p.colony.stock.credits = 0;
  assert.equal(dysonContribution(p, 'credits', 1).valid, false);
});

test('Dyson view: final contribution previews the authoritative stage transition without mutation', () => {
  const p = prepared();
  for (const k in p.colony.stock) p.colony.stock[k] = 10000;
  p.colony.dyson.invested = { ...DYSON_STAGES[0].cost, data: 199 };
  const before = structuredClone(p);
  const preview = dysonContribution(p, 'data', '1');
  assert.equal(preview.valid, true);
  assert.equal(preview.completesStage, true);
  assert.equal(preview.afterPaid, 200);
  const result = applyEmpire(
    p,
    { op: 'dyson', resource: 'data', amount: 1 },
    {
      user: 'alice',
      now: 1000000,
      sectors: GALAXY.map((s) => ({
        id: s.id,
        owner: null,
        garrison: 0,
        development: 1,
        version: 1,
        shieldUntil: 0,
      })),
    },
  );
  assert.equal(result.profile.colony.dyson.stage, 1);
  assert.equal(result.profile.colony.stock.data, preview.afterStock);
  assert.equal(dysonProject(result.profile).bonus, 50);
  assert.equal(dysonProject(result.profile).fundingPercent, 0);
  assert.deepEqual(p, before);
});

test('Dyson view: all stage benefits replace previous values and completed projects have no funding', () => {
  for (let stage = 0; stage <= 5; stage++) {
    const p = prepared(stage),
      view = dysonProject(p);
    assert.equal(view.power, stage ? DYSON_STAGES[stage - 1].energy : 0);
    assert.equal(view.bonus, stage ? DYSON_STAGES[stage - 1].bonus : 0);
    assert.equal(view.multiplier, 1 + view.bonus / 100);
    assert.equal(view.complete, stage === 5);
    if (stage === 5) {
      assert.deepEqual(view.rows, []);
      assert.equal(view.fundingPercent, 100);
      assert.equal(dysonContribution(p, 'credits', 1).valid, false);
    }
  }
});
