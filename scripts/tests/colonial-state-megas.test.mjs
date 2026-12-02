import test from 'node:test';
import { nextEvent } from '../../src/lib/colonialGame.ts';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  advanceDueEmpire,
  empireProduction,
  empireShiftIncome,
  TECH,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import { GALAXY, GALAXY_NEIGHBORS } from '../../src/lib/colonialGalaxyMap.ts';
import { EMPIRE_SKILLS } from '../../src/lib/colonialEmpireSkills.ts';
import { POLITICAL_NODES } from '../../src/lib/colonialPoliticsCatalog.ts';
import {
  MEGA_TYPES,
  MEGA_SKILLS,
  MEGA_AXES,
  MEGA_RESOURCES,
  megaSkillCost,
} from '../../src/lib/colonialStateMegasCatalog.ts';
import {
  advanceStateMegas,
  validStateMegas,
  megaLimits,
  megaUnlock,
  megaResearchQuote,
  megaRank,
  activeMegaSites,
  reconcileStateMegas,
  megaReserveCapacity,
  megaPrincipalCap,
  megaOrderQuote,
  megaRoute,
} from '../../src/lib/colonialStateMegas.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const user = 'alice',
  now = 1_000_000;
const rows = (count = 400) =>
  GALAXY.map((s, i) => ({
    id: s.id,
    owner: i < count ? user : null,
    garrison: 5,
    development: 3,
    shieldUntil: 0,
    version: 1,
  }));
const normal = GALAXY.filter((s) => !s.special).map((s) => s.id);
const siteId = normal[0],
  other = normal[1];
function fixture() {
  const p = freshEmpire();
  p.xp = 100000;
  for (const [k, v] of Object.entries(TECH)) p.tech[k] = v.max;
  p.skills = Object.fromEntries(
    Object.entries(EMPIRE_SKILLS).map(([k, v]) => [k, v.max]),
  );
  for (const k of MEGA_RESOURCES) p.colony.stock[k] = 3_000_000;
  const r = rows();
  let n = applyEmpire(
    p,
    {
      op: 'realmFound',
      capital: siteId,
      constitution: 'republic',
      identity: {
        name: 'Держава теста',
        motto: '',
        color: '#8db8cc',
        crest: { shape: 'shield', division: 'cross', symbol: 'star', accent: '#dec591' },
      },
    },
    { user, sectors: r, now },
  ).profile;
  n.politics.learned = POLITICAL_NODES.map((n) => n.id);
  n.outposts = Object.fromEntries(
    normal
      .slice(0, 400)
      .map((id) => [id, { extraction: 3, logistics: 3, science: 3, bastion: 3 }]),
  );
  return n;
}
const command = (p, c, r = rows()) =>
  applyEmpire(p, c, { user, sectors: r, now, training: true }).profile;
function built(type = 'warehouse', id = siteId) {
  let p = command(fixture(), { op: 'megaBuild', sector: id, kind: type });
  const s = p.megaprojects.sites[id];
  s.progress = MEGA_TYPES[type].cycles;
  s.ready = true;
  s.lastStatus = 'operational';
  return p;
}
function tick(p, r = rows()) {
  p.colony.cycle++;
  return advanceStateMegas(
    p,
    r.filter((s) => s.owner === user),
  );
}
test('seven independently themed 50-node trees have reachable dependencies and rising six-resource prices', () => {
  assert.equal(MEGA_SKILLS.length, 350);
  assert.equal(new Set(MEGA_SKILLS.map((n) => n.id)).size, 350);
  for (const type of Object.keys(MEGA_TYPES)) {
    const seen = new Set();
    for (const n of MEGA_SKILLS.filter((n) => n.type === type)) {
      assert.ok(n.parents.every((p) => seen.has(p)));
      seen.add(n.id);
      const cost = megaSkillCost(n, 0),
        late = megaSkillCost(n, 49);
      for (const k of MEGA_RESOURCES) {
        assert.ok(Number.isSafeInteger(cost[k]) && cost[k] > 0);
        assert.ok(late[k] > cost[k]);
      }
    }
    assert.equal(seen.size, 50);
    for (const axis of MEGA_AXES)
      assert.equal(
        MEGA_SKILLS.filter((n) => n.type === type && n.axis === axis).length,
        10,
      );
  }
});
test('sovereignty, reform branch, full development, ownership, special sites and both quotas gate paid builds atomically', () => {
  const p = fixture(),
    c = { op: 'megaBuild', sector: siteId, kind: 'warehouse' };
  let n = structuredClone(p);
  delete n.politics;
  assert.throws(() => command(n, c), /держав/);
  n = structuredClone(p);
  n.politics.learned = [];
  assert.equal(megaUnlock(n, 'warehouse').ready, false);
  assert.throws(() => command(n, c), /реформ/);
  n = structuredClone(p);
  n.outposts[siteId].science = 2;
  assert.throws(() => command(n, c), /3\/3/);
  for (const [key, value] of [
    ['development', 2],
    ['garrison', 4],
    ['owner', 'bob'],
  ]) {
    const r = rows();
    r[siteId][key] = value;
    assert.throws(() => command(p, c, r));
  }
  assert.throws(() =>
    command(p, { ...c, sector: GALAXY.find((s) => s.special === 'relic').id }),
  );
  assert.throws(() => command(p, c, rows(149)), /Лимит/);
  n = command(p, c);
  assert.throws(() => command(n, c), /уже/);
  assert.throws(() => command(n, { ...c, sector: other }, rows(200)), /Лимит/);
  assert.equal(p.megaprojects, undefined);
  assert.deepEqual(megaLimits(200), { total: 4, perType: 1 });
  assert.deepEqual(megaLimits(450), { total: 9, perType: 3 });
});
test('construction progresses only on fully paid enabled territorial cycles; completion transforms next cycle without double colony income', () => {
  let p = command(fixture(), { op: 'megaBuild', sector: siteId, kind: 'warehouse' });
  const s = p.megaprojects.sites[siteId];
  p.colony.stock.parts = 0;
  tick(p);
  assert.equal(s.progress, 0);
  assert.equal(s.lastStatus, 'shortfall');
  p.colony.stock.parts = 10000;
  s.enabled = false;
  tick(p);
  assert.equal(s.progress, 0);
  s.enabled = true;
  const before = empireShiftIncome(p, [rows()[siteId]]).outposts;
  for (let i = 0; i < MEGA_TYPES.warehouse.cycles; i++) tick(p);
  assert.equal(s.ready, true);
  const after = empireShiftIncome(p, [rows()[siteId]]).outposts;
  assert.ok(Object.values(before).some((x) => x > 0));
  assert.ok(Object.values(after).every((x) => x === 0));
  s.enabled = false;
  assert.deepEqual(empireShiftIncome(p, [rows()[siteId]]).outposts, after);
  assert.equal(tick(p).sites[0].income.supplies, 0);
});
test('all 50 per-object improvements enforce prerequisites, types, ownership and duplicate rejection with no caller mutation', () => {
  let p = built('bank');
  assert.throws(
    () => command(p, { op: 'megaLearn', sector: siteId, node: 'bank-capacity-1' }),
    /Недоступ/,
  );
  assert.throws(
    () => command(p, { op: 'megaLearn', sector: siteId, node: 'warehouse-output-1' }),
    /Недоступ/,
  );
  for (const n of MEGA_SKILLS.filter((n) => n.type === 'bank')) {
    for (const k of MEGA_RESOURCES) p.colony.stock[k] = 3_000_000;
    p = command(p, { op: 'megaLearn', sector: siteId, node: n.id });
  }
  assert.equal(p.megaprojects.sites[siteId].learned.length, 50);
  for (const axis of MEGA_AXES)
    assert.equal(megaRank(p.megaprojects.sites[siteId], axis), 10);
  assert.throws(
    () => command(p, { op: 'megaLearn', sector: siteId, node: 'bank-output-1' }),
    /Недоступ/,
  );
  assert.ok(validStateMegas(p.megaprojects));
  assert.ok(restoreEmpire(p));
});
test('warehouse reserve is separate, bounded, supports lossless withdrawals and paid relief with cooldown', () => {
  let p = built();
  const stock = p.colony.stock.supplies;
  p = command(p, {
    op: 'megaReserve',
    sector: siteId,
    resource: 'supplies',
    amount: 10000,
    mode: 'deposit',
  });
  assert.equal(p.colony.stock.supplies, stock - 10000);
  assert.equal(p.megaprojects.sites[siteId].reserve.supplies, 10000);
  assert.throws(() =>
    command(p, {
      op: 'megaReserve',
      sector: siteId,
      resource: 'ore',
      amount: megaReserveCapacity(p.megaprojects.sites[siteId]) + 1,
      mode: 'deposit',
    }),
  );
  p = command(p, {
    op: 'megaReserve',
    sector: siteId,
    resource: 'supplies',
    amount: 500,
    mode: 'withdraw',
  });
  assert.equal(p.colony.stock.supplies, stock - 9500);
  p.politics.mandate = 20;
  p.politics.unrest = 20;
  p = command(p, { op: 'megaRelief', sector: siteId });
  assert.equal(p.politics.mandate, 25);
  assert.equal(p.politics.unrest, 17);
  assert.throws(
    () => command(p, { op: 'megaRelief', sector: siteId }),
    /восстанавливается/,
  );
});
test('warehouse autocollect conserves resources above 90% of main storage without changing ordinary capacity', () => {
  let p = built();
  p = command(p, { op: 'megaAutoReserve', sector: siteId, enabled: true });
  p.colony.stock.ore = 2_800_000;
  // Explicit surplus: founding supplies now cost 300000, so the fixture is no longer above 90%.
  p.colony.stock.supplies = 2_800_000;
  tick(p);
  assert.equal(p.colony.stock.ore, 2_700_000);
  assert.equal(p.megaprojects.sites[siteId].reserve.ore, 100000);
  assert.ok(p.megaprojects.sites[siteId].reserve.supplies > 0);
});
test('bank locks principal, cannot mint unbacked deposits, pays non-compounding funded interest and keeps withdrawal safe at storage cap', () => {
  let p = built('bank');
  p = command(p, { op: 'megaBank', sector: siteId, amount: 100000, mode: 'deposit' });
  let s = p.megaprojects.sites[siteId];
  assert.equal(s.principal, 100000);
  assert.throws(
    () => command(p, { op: 'megaBank', sector: siteId, amount: 1, mode: 'withdraw' }),
    /заблокирован/,
  );
  assert.throws(
    () =>
      command(p, {
        op: 'megaBank',
        sector: siteId,
        amount: megaPrincipalCap(s),
        mode: 'deposit',
      }),
    /Лимит/,
  );
  tick(p);
  assert.equal(s.interest, 100);
  tick(p);
  assert.equal(s.interest, 200);
  p.colony.stock.parts = 0;
  tick(p);
  assert.equal(s.interest, 200);
  p.colony.cycle = s.lockedUntil;
  p.colony.stock.credits = 3_000_000;
  assert.throws(
    () => command(p, { op: 'megaBank', sector: siteId, amount: 1, mode: 'withdraw' }),
    /нет места/,
  );
  p.colony.stock.credits = 2_000_000;
  p = command(p, { op: 'megaBank', sector: siteId, amount: 100000, mode: 'withdraw' });
  assert.equal(p.megaprojects.sites[siteId].principal, 0);
  assert.equal(p.colony.stock.credits, 2_100_000);
});
test('exchange pays actual inputs, respects batch/session limits, and spread prevents buy/sell arbitrage', () => {
  let p = built('exchange');
  assert.throws(
    () =>
      command(p, {
        op: 'megaOrder',
        sector: siteId,
        resource: 'ore',
        quantity: 101,
        side: 'sell',
      }),
    /объём/,
  );
  p = command(p, {
    op: 'megaOrder',
    sector: siteId,
    resource: 'ore',
    quantity: 100,
    side: 'sell',
  });
  p.colony.stock.credits = 1_000_000;
  const ore = p.colony.stock.ore;
  const report = tick(p);
  assert.equal(p.colony.stock.ore, ore - 100);
  assert.equal(report.income.credits, 1060);
  tick(p);
  assert.equal(p.colony.stock.ore, ore - 100);
  let s = p.megaprojects.sites[siteId];
  const sell = megaOrderQuote(s).gain.credits;
  s.order.side = 'buy';
  const buy = megaOrderQuote(s).cost.credits;
  assert.ok(buy > sell);
  s.learned = MEGA_SKILLS.filter((n) => n.type === 'exchange').map((n) => n.id);
  assert.ok(megaOrderQuote(s).cost.credits > 100 * 4 * (0.65 + 0.1));
});
test('trade contracts use actual owned graph routes, pay once on delivery and lose cargo on route occupation', () => {
  let p = built('tradeHub');
  const neighbor = GALAXY_NEIGHBORS[siteId].find((id) => id < 400);
  assert.notEqual(neighbor, undefined);
  assert.deepEqual(
    megaRoute(
      siteId,
      neighbor,
      rows().filter((s) => s.owner === user),
    ),
    [siteId, neighbor],
  );
  const before = p.colony.stock.alloy;
  p = command(p, {
    op: 'megaContract',
    sector: siteId,
    destination: neighbor,
    batches: 1,
  });
  assert.equal(p.colony.stock.alloy, before - 100);
  assert.throws(
    () =>
      command(p, {
        op: 'megaContract',
        sector: siteId,
        destination: neighbor,
        batches: 1,
      }),
    /недоступен/,
  );
  let s = p.megaprojects.sites[siteId];
  p.colony.cycle = s.shipment.due - 1;
  let report = tick(p);
  assert.equal(report.income.credits, 4000);
  assert.equal(s.shipment, undefined);
  report = tick(p);
  assert.equal(report.income.credits, 1000);
  p = command(p, {
    op: 'megaContract',
    sector: siteId,
    destination: neighbor,
    batches: 1,
  });
  const r = rows();
  r[neighbor].owner = 'bob';
  tick(p, r);
  assert.equal(p.megaprojects.sites[siteId].shipment, undefined);
  assert.match(p.megaprojects.log[0].text, /сорван/);
});
test('tourism responds to real legitimacy/unrest/supplies, paid campaigns and distinct program yields', () => {
  let p = built('tourism');
  p.politics.legitimacy = 100;
  p.politics.unrest = 0;
  p = command(p, { op: 'megaTourism', sector: siteId, mode: 'congress' });
  const report = tick(p),
    s = p.megaprojects.sites[siteId];
  assert.ok(s.visitors >= 10);
  assert.equal(report.income.data, s.visitors * 3);
  assert.throws(
    () => command(p, { op: 'megaTourism', sector: siteId, mode: 'leisure' }),
    /восстанавливается/,
  );
  p.politics.unrest = 100;
  assert.equal(tick(p).income.credits, 0);
  assert.equal(s.visitors, 0);
  p.politics.unrest = 0;
  p.colony.stock.supplies = 20;
  assert.equal(tick(p).income.credits, 0);
  assert.equal(s.lastStatus, 'shortfall');
});
test('foundry recipes consume inputs, obey production cooldowns and never conjure resources on shortage', () => {
  let p = built('foundry'),
    s = p.megaprojects.sites[siteId];
  const ore = p.colony.stock.ore;
  let report = tick(p);
  assert.equal(report.income.alloy, 40);
  assert.equal(p.colony.stock.ore, ore - 200);
  assert.equal(tick(p).income.alloy, 0);
  p.colony.cycle = s.cooldown;
  p.colony.stock.ore = 0;
  assert.equal(tick(p).income.alloy, 0);
  p = command(p, { op: 'megaRecipe', sector: siteId, recipe: 'recycling' });
  report = tick(p);
  assert.equal(report.income.ore, 150);
  assert.equal(report.income.data, 10);
  assert.ok(report.cost.parts >= 30);
});
test('territorial contraction pauses newest excess sites without destroying skills; loss of host destroys private stores', () => {
  let p = built('bank');
  for (const k of MEGA_RESOURCES) p.colony.stock[k] = 3_000_000;
  p = command(p, { op: 'megaBuild', sector: other, kind: 'bank' });
  p.megaprojects.sites[other].started++;
  const r = rows(200).filter((s) => s.owner === user);
  assert.equal(activeMegaSites(p, r).size, 1);
  tick(p, rows(200));
  assert.equal(p.megaprojects.sites[other].lastStatus, 'quota');
  assert.ok(p.megaprojects.sites[other]);
  assert.equal(
    activeMegaSites(
      p,
      rows().filter((s) => s.owner === user),
    ).size,
    2,
  );
  reconcileStateMegas(
    p,
    r.filter((s) => s.id !== siteId),
  );
  assert.equal(p.megaprojects.sites[siteId], undefined);
  assert.ok(p.megaprojects.sites[other]);
});
test('strict parser accepts only typed intents, not injected state/cost, fractions, NaN, coercion or invalid enums', () => {
  const head = { version: 0, worldVersion: 1, sector: siteId };
  const valid = [
    { op: 'megaBuild', kind: 'bank' },
    { op: 'megaLearn', node: 'bank-output-1' },
    { op: 'megaToggle', enabled: false },
    { op: 'megaReserve', resource: 'ore', amount: 10, mode: 'deposit' },
    { op: 'megaAutoReserve', enabled: true },
    { op: 'megaRelief' },
    { op: 'megaBank', mode: 'collect', amount: 1 },
    { op: 'megaOrder', resource: 'ore', quantity: 1, side: 'buy' },
    { op: 'megaContract', destination: other, batches: 1 },
    { op: 'megaTourism', mode: 'ecology' },
    { op: 'megaRecipe', recipe: 'parts' },
  ];
  for (const v of valid) {
    assert.equal(parseGalaxyCommand({ ...head, ...v }).command.op, v.op);
    assert.throws(() => parseGalaxyCommand({ ...head, ...v, cost: 0 }));
    assert.throws(() => parseGalaxyCommand({ ...head, ...v, sector: String(siteId) }));
  }
  for (const amount of [-1, 0, NaN, Infinity, 0.5, '10', 3000001])
    assert.throws(() =>
      parseGalaxyCommand({ ...head, op: 'megaBank', mode: 'deposit', amount }),
    );
  assert.throws(() =>
    parseGalaxyCommand({ ...head, op: 'megaBuild', kind: '__proto__' }),
  );
  assert.throws(() =>
    parseGalaxyCommand({
      ...head,
      op: 'megaOrder',
      side: 'buy',
      resource: 'credits',
      quantity: 10,
    }),
  );
});
test('old saves remain optional and malformed or impossible private trees/finance/cargo are rejected', () => {
  assert.ok(restoreEmpire(freshEmpire()));
  const p = built('bank');
  assert.ok(restoreEmpire(p));
  const mutate = [
    (s) => (s.principal = -1),
    (s) => (s.interest = Infinity),
    (s) => (s.learned = ['bank-output-2']),
    (s) => (s.learned = ['bank-output-1', 'bank-output-1']),
    (s) => (s.reserve.ore = 1),
    (s) => (s.progress = 0),
    (s) => (s.ready = 'yes'),
    (s) => (s.shipment = { route: [siteId, siteId], due: 1, income: {} }),
  ];
  for (const fn of mutate) {
    const n = structuredClone(p);
    fn(n.megaprojects.sites[siteId]);
    assert.equal(restoreEmpire(n), null);
  }
  const legacy = structuredClone(p);
  delete legacy.politics;
  assert.equal(restoreEmpire(legacy), null);
});
test('authoritative economic preview matches next-cycle mega cashflows and manual/offline progression are identical', () => {
  let p = built('bank');
  p = command(p, { op: 'megaBank', sector: siteId, amount: 100000, mode: 'deposit' });
  for (const k of MEGA_RESOURCES) p.colony.stock[k] = 500000;
  p.expansionPaused = true;
  p.tech.administration = 0;
  p.lastAdvanceAt = now - SHIFT_MS;
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  const forecast = empireProduction(
    p,
    rows().filter((s) => s.owner === user),
    { rows: rows(), user },
  );
  const next = command(p, { op: 'action', action: { type: 'advance' } });
  assert.equal(next.megaprojects.sites[siteId].interest, 100);
  for (const k of MEGA_RESOURCES)
    assert.equal(next.colony.stock[k], p.colony.stock[k] + forecast.net[k], k);
  let manual = p;
  for (let i = 0; i < 9; i++)
    manual = applyEmpire(
      manual,
      { op: 'action', action: { type: 'advance' } },
      { user, sectors: rows(), now: now + i * SHIFT_MS, training: true },
    ).profile;
  const offline = advanceDueEmpire(p, now, now + 8 * SHIFT_MS, { user, sectors: rows() });
  assert.equal(offline.shifts, 9);
  assert.deepEqual(offline.profile.megaprojects, manual.megaprojects);
  assert.deepEqual(offline.profile.colony.stock, manual.colony.stock);
  assert.ok(restoreEmpire(offline.profile));
});

test('permanent special colonies remain eligible when fully developed; unfinished sites also reserve the global quota', () => {
  const p = fixture(),
    r = rows(),
    id = GALAXY.find((s) => s.special && s.special !== 'relic').id;
  r[id] = { ...r[id], owner: user, garrison: 5, development: 3 };
  p.outposts[id] = { extraction: 3, logistics: 3, science: 3, bastion: 3 };
  assert.equal(
    command(p, { op: 'megaBuild', sector: id, kind: 'bank' }, r).megaprojects.sites[id]
      .type,
    'bank',
  );
  let n = p;
  for (const [i, kind] of ['warehouse', 'bank', 'exchange', 'tradeHub'].entries()) {
    for (const k of MEGA_RESOURCES) n.colony.stock[k] = 3_000_000;
    n = command(n, { op: 'megaBuild', sector: normal[i], kind }, rows(200));
  }
  assert.equal(Object.keys(n.megaprojects.sites).length, 4);
  assert.throws(
    () => command(n, { op: 'megaBuild', sector: normal[4], kind: 'tourism' }, rows(200)),
    /Лимит/,
  );
});
test('warehouse reserved transfers appear in the real next-cycle economic forecast without counting as consumption', () => {
  let p = built();
  p = command(p, { op: 'megaAutoReserve', sector: siteId, enabled: true });
  for (const k of MEGA_RESOURCES) p.colony.stock[k] = 1_000_000;
  p.colony.stock.ore = 2_800_000;
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  const forecast = empireProduction(
      p,
      rows().filter((s) => s.owner === user),
      { rows: rows(), user },
    ),
    next = command(p, { op: 'action', action: { type: 'advance' } });
  assert.ok(forecast.megaprojects.reserved.ore > 0);
  for (const k of MEGA_RESOURCES)
    assert.equal(next.colony.stock[k], p.colony.stock[k] + forecast.net[k], k);
});
test('live combat occupation atomically destroys defender megas, principal and skills without transferring them to the captor', async () => {
  const { freshFleet } = await import('../../src/lib/colonialFleet.ts');
  const { freshOperations, emptyManifest } = await import(
    '../../src/lib/colonialFlotillas.ts'
  );
  const { startCombat, advanceCombat } = await import(
    '../../src/lib/colonialFleetCombat.ts'
  );
  const { LIVE_ROUND_MS } = await import('../../src/lib/colonialLiveDuel.ts');
  let defender = built('bank');
  defender = command(defender, {
    op: 'megaBank',
    sector: siteId,
    amount: 10000,
    mode: 'deposit',
  });
  const attacker = freshEmpire();
  for (const k of MEGA_RESOURCES) attacker.colony.stock[k] = 50000;
  attacker.fleet = freshFleet();
  attacker.operations = freshOperations();
  attacker.operations.nextId = 2;
  attacker.operations.flotillas = [
    {
      id: 1,
      name: 'Захват',
      location: siteId,
      ships: { ...emptyManifest(), titan: 100 },
      formation: 'balanced',
      commander: null,
    },
  ];
  const r = rows();
  r.forEach((s) => {
    if (s.owner) s.owner = 'defender';
  });
  const started = startCombat(
    attacker,
    defender,
    r,
    user,
    1,
    siteId,
    now,
    'mega-capture',
  );
  let result = started;
  for (let i = 1; i <= 20 && !result.state.duel.result; i++)
    result = advanceCombat(
      result.profile,
      result.defender,
      result.state,
      r,
      user,
      now + i * LIVE_ROUND_MS,
    );
  assert.equal(result.state.duel.result, 'victory');
  assert.equal(result.sector.owner, user);
  assert.equal(result.defender.megaprojects.sites[siteId], undefined);
  assert.equal(result.profile.megaprojects, undefined);
  assert.equal(defender.megaprojects.sites[siteId].principal, 10000);
  assert.ok(restoreEmpire(result.defender));
});
test('abandonment destroys the physical mega immediately and malformed extra stored fields never survive restore', () => {
  let p = built('bank');
  p = command(p, { op: 'megaBank', sector: siteId, amount: 10000, mode: 'deposit' });
  const gone = command(p, { op: 'sector', sector: siteId, mode: 'abandon', strength: 1 });
  assert.equal(gone.megaprojects.sites[siteId], undefined);
  const n = structuredClone(p);
  n.megaprojects.sites[siteId].arbitraryCredits = 1000000;
  assert.equal(restoreEmpire(n), null);
  n.megaprojects = structuredClone(p.megaprojects);
  n.megaprojects.untrusted = true;
  assert.equal(restoreEmpire(n), null);
});


test('research complex opens at both scientific thresholds and builds through the unchanged strict protocol', () => {
  const p = fixture();
  const science = POLITICAL_NODES.filter(n => n.branch === 'science').map(n => n.id);
  const others = POLITICAL_NODES.filter(n => n.branch !== 'science').map(n => n.id);
  p.politics.learned = [...science.slice(0, 20), ...others.slice(0, 100)];
  assert.equal(megaUnlock(p, 'research').ready, true);
  const intent = {version:1, worldVersion:1, op:'megaBuild', sector:siteId, kind:'research'};
  assert.deepEqual(parseGalaxyCommand(intent).command, {op:'megaBuild', sector:siteId, kind:'research'});
  for (const injected of [{researchProgress:3}, {income:1000000}, {learned:['research-output-10']}])
    assert.throws(() => parseGalaxyCommand({...intent, ...injected}));
  const n = command(p, {op:'megaBuild', sector:siteId, kind:'research'});
  assert.equal(n.megaprojects.sites[siteId].researchProgress, 0);
  assert.ok(restoreEmpire(n));
  p.politics.learned.pop();
  assert.equal(megaUnlock(p, 'research').ready, false);
  assert.throws(() => command(p, {op:'megaBuild', sector:siteId, kind:'research'}));
  p.politics.learned.push(others[101]);
  p.politics.learned.shift();
  p.politics.learned.push(others[102]);
  assert.equal(megaUnlock(p, 'research').ready, false);
});
test('research series consumes four paid steps then publishes once, never by merely forecasting', () => {
  const p = built('research'), site = p.megaprojects.sites[siteId];
  for (let i = 1; i <= 4; i++) {
    const before = structuredClone(p);
    const report = tick(p);
    assert.equal(report.income.data, i === 4 ? 3250 : 250);
    assert.equal(report.cost.credits, 700);
    assert.equal(report.cost.parts, 50);
    assert.equal(report.cost.supplies, 80);
    assert.equal(site.researchProgress, i % 4);
    assert.equal(p.colony.stock.data - before.colony.stock.data, report.income.data);
    assert.ok(restoreEmpire(p));
  }
  assert.equal(tick(p).income.data, 250);
  const before = structuredClone(p);
  const forecast = empireProduction(p, rows().filter(s => s.owner === user), {rows:rows(), user});
  assert.deepEqual(p, before);
  assert.equal(forecast.megaprojects.income.data, 250);
});
test('unfunded research, disabled sites and territory quotas preserve unfinished experiments without unpaid progress', () => {
  const p = built('research'), site = p.megaprojects.sites[siteId];
  site.researchProgress = 3;
  p.colony.stock.supplies = 0;
  assert.equal(tick(p).income.data, 0); // Without upkeep there is no baseline either.
  assert.equal(site.researchProgress, 3);
  p.colony.stock.supplies = 20;
  assert.equal(tick(p).income.data, 250); // Only the funded base upkeep produces the baseline.
  assert.equal(site.researchProgress, 3);
  assert.equal(site.lastStatus, 'shortfall');
  p.colony.stock.supplies = 10000;
  site.enabled = false;
  assert.equal(tick(p).income.data, 0);
  assert.equal(site.researchProgress, 3);
  site.enabled = true;
  assert.equal(tick(p, rows(149)).income.data, 0);
  assert.equal(site.lastStatus, 'quota');
  assert.equal(site.researchProgress, 3);
  assert.equal(tick(p).income.data, 3250);
  assert.equal(site.researchProgress, 0);
  reconcileStateMegas(p, rows().filter(s => s.owner === user && s.id !== siteId));
  assert.equal(p.megaprojects.sites[siteId], undefined);
});
test('all five research upgrade branches have real bounded effects and no free publication on upgrade', () => {
  const p = built('research'), site = p.megaprojects.sites[siteId];
  const base = megaResearchQuote(site, 6);
  assert.deepEqual(base, {batches:1, cycles:4, input:{credits:500, parts:40, supplies:60}, baseline:250, publication:3000});
  site.researchProgress = 3;
  site.learned = MEGA_SKILLS.filter(n => n.type === 'research').map(n => n.id);
  const max = megaResearchQuote(site, 6);
  assert.equal(max.batches, 4);
  assert.equal(max.cycles, 2);
  assert.deepEqual(max.input, {credits:1600, parts:128, supplies:192});
  assert.equal(max.publication, 89600);
  assert.equal(max.baseline, 700);
  assert.equal(site.researchProgress, 3);
  const report = tick(p);
  const actual = megaResearchQuote(site, GALAXY_NEIGHBORS[siteId].filter(id => rows()[id].owner === user).length);
  assert.equal(report.income.data, actual.publication + actual.baseline);
  assert.equal(site.researchProgress, 0);
  assert.ok(restoreEmpire(p));
});
test('research progress is strict, type-scoped, optional on restore and zero during construction', () => {
  const p = built('research');
  delete p.megaprojects.sites[siteId].researchProgress;
  assert.ok(restoreEmpire(p));
  for (const value of [-1, 1.5, 4, '2', null]) {
    const bad = structuredClone(p);
    bad.megaprojects.sites[siteId].researchProgress = value;
    assert.equal(restoreEmpire(bad), null);
  }
  const bank = built('bank');
  bank.megaprojects.sites[siteId].researchProgress = 0;
  assert.equal(restoreEmpire(bank), null);
  const building = command(fixture(), {op:'megaBuild', sector:siteId, kind:'research'});
  building.megaprojects.sites[siteId].researchProgress = 1;
  assert.equal(restoreEmpire(building), null);
});
test('research preview, manual turns and authoritative offline catch-up produce identical paid series and stocks', () => {
  const p = built('research');
  for (const k of MEGA_RESOURCES) p.colony.stock[k] = 500000;
  p.expansionPaused = true; p.tech.administration = 0; p.lastAdvanceAt = now - SHIFT_MS;
  p.megaprojects.sites[siteId].researchProgress = 3;
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  const before = structuredClone(p);
  const forecast = empireProduction(p, rows().filter(s => s.owner === user), {rows:rows(), user});
  assert.deepEqual(p, before);
  const next = command(p, {op:'action', action:{type:'advance'}});
  assert.equal(next.megaprojects.sites[siteId].researchProgress, 0);
  for (const k of MEGA_RESOURCES) assert.equal(next.colony.stock[k], p.colony.stock[k] + forecast.net[k], k);
  let manual = p;
  for (let i = 0; i < 9; i++) manual = applyEmpire(manual, {op:'action', action:{type:'advance'}},
    {user, sectors:rows(), now:now + i * SHIFT_MS, training:true}).profile;
  const offline = advanceDueEmpire(p, now, now + 8 * SHIFT_MS, {user, sectors:rows()});
  assert.equal(offline.shifts, 9);
  assert.deepEqual(offline.profile.megaprojects, manual.megaprojects);
  assert.deepEqual(offline.profile.colony.stock, manual.colony.stock);
  assert.ok(restoreEmpire(offline.profile));
});
