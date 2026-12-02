import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  advanceDueEmpire,
  empireProduction,
  empireShiftIncome,
  TECH,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import { nextEvent, productionReport } from '../../src/lib/colonialGame.ts';
import { GALAXY, GALAXY_NEIGHBORS } from '../../src/lib/colonialGalaxyMap.ts';
import {
  DYSON_REQUIRED,
  DYSON_STAGES,
  dysonProduction,
} from '../../src/lib/colonialMegastructures.ts';
import { EMPIRE_SKILLS } from '../../src/lib/colonialEmpireSkills.ts';
import { POLITICAL_NODES } from '../../src/lib/colonialPoliticsCatalog.ts';
import { advanceStateMegas, megaOrderQuote } from '../../src/lib/colonialStateMegas.ts';
import { MEGA_TYPES } from '../../src/lib/colonialStateMegasCatalog.ts';
const user = 'audit',
  now = 1_000_000;
const zero = () => ({
  credits: 0,
  ore: 0,
  alloy: 0,
  parts: 0,
  supplies: 0,
  data: 0,
});
const rows = (ids = []) =>
  GALAXY.map((s) => ({
    id: s.id,
    owner: ids.includes(s.id) ? user : null,
    development: 3,
    garrison: 5,
    shieldUntil: 0,
    version: 1,
  }));
function home() {
  const p = freshEmpire();
  p.expansionPaused = true;
  for (const k in p.colony.stock) p.colony.stock[k] = 10000;
  DYSON_REQUIRED.forEach((b, i) => {
    p.colony.sites[i] = b;
    p.colony.levels[i] = 5;
  });
  for (const i of [5, 6]) {
    p.colony.sites[i] = 'solar';
    p.colony.levels[i] = 5;
  }
  p.tech.computation = 3;
  p.tech.scienceNexus = 1;
  p.skills = { scientist: 3 };
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  return p;
}
const full = (p) => {
  const n = structuredClone(p);
  n.colony.dyson = { stage: 5, invested: {} };
  return n;
};
const turn = (p, r = rows(), time = now) =>
  applyEmpire(
    p,
    { op: 'action', action: { type: 'advance' } },
    { user, sectors: r, now: time, training: true },
  ).profile;
const ownedIds = Array.from({ length: 400 }, (_, i) => i);
const r = rows(ownedIds),
  owned = r.filter((s) => s.owner === user),
  site = GALAXY.find((s) => !s.special).id;
function mega(type) {
  const p = home();
  p.xp = 100000;
  for (const [k, v] of Object.entries(TECH)) p.tech[k] = v.max;
  p.skills = Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k, v]) => [k, v.max]));
  for (const k in p.colony.stock) p.colony.stock[k] = 3000000;
  let n = applyEmpire(
    p,
    {
      op: 'realmFound',
      capital: site,
      constitution: 'republic',
      identity: {
        name: 'Научный аудит',
        motto: '',
        color: '#8db8cc',
        crest: {
          shape: 'shield',
          division: 'cross',
          symbol: 'star',
          accent: '#dec591',
        },
      },
    },
    { user, sectors: r, now },
  ).profile;
  n.tech.administration = 0;
  n.politics.learned = POLITICAL_NODES.map((n) => n.id);
  n.outposts = {
    [site]: { extraction: 3, logistics: 3, science: 3, bastion: 3 },
  };
  n = applyEmpire(
    n,
    { op: 'megaBuild', sector: site, kind: type },
    { user, sectors: r, now },
  ).profile;
  Object.assign(n.megaprojects.sites[site], {
    ready: true,
    progress: MEGA_TYPES[type].cycles,
    lastStatus: 'operational',
  });
  return n;
}
function tick(p) {
  p.colony.cycle++;
  return advanceStateMegas(p, owned);
}

test('audit regression: upgraded lab V gives 35 -> 385 research, and the server actually credits 385 once', () => {
  const base = home(),
    p = full(base),
    before = structuredClone(p);
  assert.equal(empireProduction(base, []).income.data, 35);
  const forecast = empireProduction(p, []),
    next = turn(p);
  assert.equal(forecast.income.data, 385);
  assert.equal(forecast.dyson.home.data, 150);
  assert.equal(forecast.dyson.development.data, 200);
  assert.equal(forecast.dyson.gain.data, 350);
  assert.equal(next.colony.stock.data - p.colony.stock.data, 385);
  assert.equal(forecast.income.credits, empireProduction(base, []).income.credits);
  assert.deepEqual(p, before);
});
test('each Dyson stage boosts all five recurring resources but never credits, balances, input costs or repair', () => {
  const base = {
    credits: 777,
    ore: 7,
    alloy: 11,
    parts: 13,
    supplies: 17,
    data: 19,
  };
  for (let stage = 0; stage <= 5; stage++) {
    const p = home();
    p.colony.dyson = { stage, invested: {} };
    const before = structuredClone(p),
      scaled = dysonProduction(p.colony, base);
    const percent = stage ? DYSON_STAGES[stage - 1].bonus : 0;
    for (const k in base) {
      assert.equal(
        scaled.output[k],
        k === 'credits' ? base[k] : Math.floor((base[k] * (100 + percent)) / 100),
      );
      assert.equal(scaled.gain[k], scaled.output[k] - base[k]);
    }
    assert.deepEqual(p, before);
    assert.deepEqual(productionReport(p.colony).expense, productionReport(home().colony).expense);
  }
});
test('colonies, scientific districts and satellite gains are boosted once; relay fractions and credits are unchanged', () => {
  const p = home(),
    id = GALAXY.find((s) => !s.special).id;
  p.outposts = { [id]: { science: 3 } };
  p.colony.sites[9] = 'relay';
  p.colony.levels[9] = 3;
  const own = [{ id, development: 3 }],
    base = empireShiftIncome(p, own),
    boosted = empireShiftIncome(full(p), own);
  assert.ok(base.bonus.data > 0);
  for (const k in base.bonus) {
    assert.equal(boosted.bonus[k], base.bonus[k] * (k === 'credits' ? 1 : 11));
    assert.equal(boosted.dyson[k], boosted.bonus[k] - base.bonus[k]);
  }
  assert.deepEqual(boosted.relay, base.relay);
  assert.deepEqual(boosted.outposts, base.outposts); // Raw source attribution, not a second award.
  const forecast = empireProduction(full(p), own),
    next = turn(full(p), rows([id]));
  assert.equal(next.colony.stock.data - p.colony.stock.data, forecast.net.data);
});
test('paid scientific series and recurring baseline are boosted, not experiment progress or their input bills', () => {
  const plain = mega('research'),
    boosted = full(plain);
  for (let i = 1; i <= 4; i++) {
    const a = tick(plain),
      b = tick(boosted);
    assert.equal(b.income.data, a.income.data * 11);
    assert.equal(b.dyson.data, a.income.data * 10);
    assert.deepEqual(b.cost, a.cost);
    assert.equal(
      boosted.megaprojects.sites[site].researchProgress,
      plain.megaprojects.sites[site].researchProgress,
    );
  }
  assert.match(boosted.megaprojects.log[0].text, /33000 исследований/);
  assert.equal(boosted.megaprojects.sites[site].researchProgress, 0);
});
test('unfunded or disabled science has no free boosted publication or progress', () => {
  const p = full(mega('research')),
    s = p.megaprojects.sites[site];
  s.researchProgress = 3;
  p.colony.stock.supplies = 0;
  assert.equal(tick(p).income.data, 0);
  assert.equal(s.researchProgress, 3);
  p.colony.stock.supplies = 20;
  const report = tick(p);
  assert.equal(report.income.data, 2750); // Upkeep paid, experiment not paid.
  assert.equal(s.researchProgress, 3);
  s.enabled = false;
  assert.equal(tick(p).income.data, 0);
});
test('exchange purchases and sales are financial transfers, not Dyson-amplified production', () => {
  for (const side of ['buy', 'sell']) {
    const p = full(mega('exchange')),
      s = p.megaprojects.sites[site];
    s.order = { side, resource: 'ore', quantity: 25 };
    const quote = megaOrderQuote(s),
      report = tick(p);
    assert.equal(report.income.ore, quote.gain.ore ?? 0);
    assert.equal(report.dyson.ore, 0);
    assert.equal(report.income.credits, 800 + (quote.gain.credits ?? 0));
    assert.equal(report.income.data, 440); // Only its recurring research output is boosted.
    assert.equal(report.dyson.data, 400);
  }
});
test('trade contract returns and bank principal/interest are not amplified', () => {
  const p = full(mega('tradeHub')),
    s = p.megaprojects.sites[site];
  const neighbor = GALAXY_NEIGHBORS[site].find((id) => id < 400);
  s.shipment = {
    route: [site, neighbor],
    due: p.colony.cycle + 1,
    income: { ...zero(), credits: 4000, data: 50 },
  };
  const report = tick(p);
  assert.equal(report.income.data, 50);
  assert.equal(report.dyson.data, 0);
  assert.equal(report.income.supplies, 1650);
  assert.equal(report.income.credits, 5000);
  const bank = full(mega('bank'));
  bank.megaprojects.sites[site].principal = 100000;
  assert.equal(tick(bank).income.credits, 700);
  assert.equal(bank.megaprojects.sites[site].interest, 100);
  assert.equal(bank.megaprojects.sites[site].principal, 100000);
});
test('research at publication has identical forecast, authoritative turn and offline catch-up; forecasting is pure', () => {
  const p = full(mega('research'));
  for (const k in p.colony.stock) p.colony.stock[k] = 10000;
  p.megaprojects.sites[site].researchProgress = 3;
  p.lastAdvanceAt = now - SHIFT_MS;
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  const before = structuredClone(p),
    forecast = empireProduction(p, owned, { rows: r, user }),
    next = turn(p, r);
  assert.deepEqual(p, before);
  assert.equal(forecast.dyson.megas.data, 32500);
  for (const k in p.colony.stock)
    assert.equal(next.colony.stock[k] - p.colony.stock[k], forecast.net[k], k);
  let manual = p;
  for (let i = 0; i < 5; i++) manual = turn(manual, r, now + i * SHIFT_MS);
  const offline = advanceDueEmpire(p, now, now + 4 * SHIFT_MS, {
    user,
    sectors: r,
  });
  assert.equal(offline.shifts, 5);
  assert.deepEqual(offline.profile.colony.stock, manual.colony.stock);
  assert.deepEqual(offline.profile.megaprojects, manual.megaprojects);
});
test('warehouse cap still limits actual credited research; no retroactive reward on mere reads', () => {
  const p = full(home());
  p.colony.stock.data = 99990;
  const before = structuredClone(p),
    report = empireProduction(p, []);
  assert.equal(report.net.data, 385);
  assert.deepEqual(p, before);
  assert.equal(turn(p).colony.stock.data, 100000);
});

test('warehouse, congress tourism and every foundry recipe boost only recurring outputs, never their inputs', () => {
  for (const [type, recipe] of [
    ['warehouse'],
    ['tourism'],
    ['foundry', 'alloy'],
    ['foundry', 'parts'],
    ['foundry', 'recycling'],
  ]) {
    const p = mega(type),
      s = p.megaprojects.sites[site];
    if (type === 'tourism') {
      s.tourismMode = 'congress';
      s.appeal = 100;
      p.politics.legitimacy = 100;
      p.politics.unrest = 0;
    }
    if (recipe) s.recipe = recipe;
    const boosted = full(p),
      baseReport = tick(p),
      boostedReport = tick(boosted);
    assert.deepEqual(boostedReport.cost, baseReport.cost);
    assert.ok(Object.entries(baseReport.income).some(([k, v]) => k !== 'credits' && v > 0));
    for (const k in baseReport.income) {
      assert.equal(
        boostedReport.income[k],
        baseReport.income[k] * (k === 'credits' ? 1 : 11),
        `${type}/${recipe}/${k}`,
      );
    }
    assert.equal(boosted.megaprojects.sites[site].cooldown, s.cooldown);
  }
});
