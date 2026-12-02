import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  applyEmpire,
  restoreEmpire,
  advanceDueEmpire,
  empireProduction,
  TECH,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import { GALAXY } from '../../src/lib/colonialGalaxyMap.ts';
import { EMPIRE_SKILLS } from '../../src/lib/colonialEmpireSkills.ts';
import {
  POLITICAL_NODES,
  POLITICAL_BRANCHES,
  politicalSkillCost,
  politicalNodePosition,
} from '../../src/lib/colonialPoliticsCatalog.ts';
import {
  realmRequirements,
  validIdentity,
  validPolitics,
  FOUNDING_COST,
  politicalYield,
  politicalModifiers,
  politicalUpkeep,
  politicalCapacity,
  politicalCapacityBreakdown,
  advancePolitics,
  lawVotes,
  edictCost,
} from '../../src/lib/colonialPolitics.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
import { buildInfluence } from '../../src/lib/colonialGalaxyInfluence.ts';
const user = 'alice',
  now = 1_000_000;
const identity = {
  name: 'Республика звёзд',
  motto: 'Свободные колонии',
  color: '#3ab5ca',
  crest: {
    shape: 'shield',
    division: 'chevron',
    symbol: 'orbit',
    accent: '#e3b765',
  },
};
const rows = (count = 200) =>
  GALAXY.map((s, i) => ({
    id: s.id,
    owner: i < count ? user : null,
    garrison: 2,
    development: 1,
    shieldUntil: 0,
    version: 1,
  }));
function qualified() {
  const p = freshEmpire();
  p.xp = 100000;
  for (const [k, t] of Object.entries(TECH)) p.tech[k] = t.max;
  p.skills = Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k, s]) => [k, s.max]));
  for (const k in p.colony.stock) p.colony.stock[k] = 3_000_000;
  return p;
}
const found = (p = qualified(), r = rows()) =>
  applyEmpire(
    p,
    { op: 'realmFound', identity, capital: 0, constitution: 'republic' },
    { user, sectors: r, now },
  ).profile;
const cmd = (p, c, r = rows()) => applyEmpire(p, c, { user, sectors: r, now }).profile;
test('420 distinct permanent reforms form twelve reachable acyclic 3D branches with bounded rising six-resource costs', () => {
  assert.equal(POLITICAL_BRANCHES.length, 12);
  assert.equal(POLITICAL_NODES.length, 420);
  assert.equal(new Set(POLITICAL_NODES.map((n) => n.id)).size, 420);
  const visited = new Set(),
    positions = new Set();
  let total = 0;
  for (const n of POLITICAL_NODES) {
    assert.ok(n.parents.every((p) => visited.has(p)));
    visited.add(n.id);
    const pos = politicalNodePosition(n);
    assert.ok(pos.every(Number.isFinite));
    positions.add(pos.join(','));
    const a = politicalSkillCost(n, 0, 200),
      b = politicalSkillCost(n, 419, 2000);
    assert.equal(Object.keys(a).length, 6);
    for (const k in a) {
      assert.ok(a[k] >= 4000);
      assert.ok(b[k] >= a[k] && b[k] <= 3_000_000);
    }
    total += a.credits;
  }
  assert.equal(positions.size, 420);
  assert.ok(total > 30_000_000);
  assert.ok(new Set(POLITICAL_NODES.map((n) => politicalNodePosition(n)[1])).size > 7);
});
test('founding requires CURRENT 200 owned systems plus all base research ranks and coordinator ranks, not navy doctrines', () => {
  const p = qualified(),
    gate = realmRequirements(p, 200, TECH, EMPIRE_SKILLS);
  assert.equal(gate.researchTotal, 54);
  assert.ok(gate.ready);
  assert.ok(restoreEmpire(p));
  assert.throws(() => found(p, rows(199)), /200/);
  const missing = structuredClone(p);
  missing.tech.warehouse--;
  assert.throws(() => found(missing), /технологии/);
  const noSkill = structuredClone(p);
  noSkill.skills.expansionBoom--;
  assert.throws(() => found(noSkill), /навыки/);
  const stranger = rows();
  stranger[0].owner = 'bob';
  stranger[201].owner = user;
  assert.throws(
    () =>
      applyEmpire(
        p,
        { op: 'realmFound', identity, capital: 0, constitution: 'republic' },
        { user, sectors: stranger, now },
      ),
    /Столица/,
  );
  const before = structuredClone(p),
    r = rows(),
    n = found(p, r);
  assert.deepEqual(p, before);
  for (const k in FOUNDING_COST)
    assert.equal(n.colony.stock[k], p.colony.stock[k] - FOUNDING_COST[k]);
  assert.equal(n.politics.learned.length, 0);
  assert.ok(restoreEmpire(n));
  assert.throws(() => found(n), /уже/);
  assert.deepEqual(r, rows());
  const poor = qualified();
  poor.colony.stock.data = 0;
  assert.throws(() => found(poor), /ресурсов/);
  assert.equal(poor.politics, undefined);
});
test('founding costs 300000 supplies and 10000 research with exact affordability boundaries', () => {
  const cost = {
    credits: 500000,
    ore: 100000,
    alloy: 100000,
    parts: 100000,
    supplies: 300000,
    data: 10000,
  };
  assert.deepEqual(FOUNDING_COST, cost);
  const p = qualified();
  Object.assign(p.colony.stock, cost);
  const n = found(p);
  assert.ok(n.politics);
  for (const k in cost) assert.equal(n.colony.stock[k], 0);
  for (const resource of ['supplies', 'data']) {
    const poor = structuredClone(p);
    poor.colony.stock[resource]--;
    const before = structuredClone(poor);
    assert.throws(() => found(poor), /ресурсов/);
    assert.deepEqual(poor, before);
  }
});
test('strict political intents reject injected skill/mandate/identity state, hostile SVG and malformed law/coaltition', () => {
  const base = { version: 1, worldVersion: 1 };
  const intents = [
    { op: 'realmFound', identity, capital: 0, constitution: 'republic' },
    { op: 'realmIdentity', identity },
    { op: 'politicalLearn', node: POLITICAL_NODES[0].id },
    { op: 'politicalLaw', axis: 'tax', value: 'low' },
    { op: 'politicalCoalition', factions: ['navy', 'industry'] },
    { op: 'politicalBudget', budget: 'austere' },
    { op: 'politicalEdict', edict: 'science', enabled: true },
    { op: 'politicalPetition', choice: 'mediate' },
  ];
  for (const c of intents) {
    assert.deepEqual(parseGalaxyCommand({ ...base, ...c }).command, c);
    for (const extra of [
      { mandate: 100 },
      { learned: POLITICAL_NODES.map((n) => n.id) },
      { cost: 0 },
      { user: 'bob' },
    ])
      assert.throws(() => parseGalaxyCommand({ ...base, ...c, ...extra }));
  }
  for (const patch of [
    { name: '<script>' },
    { color: 'url(https://evil.test)' },
    { crest: { ...identity.crest, symbol: '<image href=x>' } },
    { crest: { ...identity.crest, href: 'x' } },
    { motto: '\u0000' },
  ]) {
    assert.equal(validIdentity({ ...identity, ...patch }), false);
    assert.throws(() =>
      parseGalaxyCommand({
        ...base,
        ...intents[0],
        identity: { ...identity, ...patch },
      }),
    );
  }
  for (const c of [
    { op: 'politicalLaw', axis: '__proto__', value: 'x' },
    { op: 'politicalCoalition', factions: ['navy', 'navy'] },
    { op: 'politicalEdict', edict: 'toString', enabled: true },
    { op: 'politicalLearn', node: 'constructor' },
  ])
    assert.throws(() => parseGalaxyCommand({ ...base, ...c }));
});
test('restoration remains backward compatible and rejects malformed politics, duplicate/unknown/unreachable skills and invalid seats', () => {
  assert.ok(restoreEmpire(freshEmpire()));
  const p = found();
  assert.ok(validPolitics(p.politics));
  for (const change of [
    (s) => (s.learned = ['justice-7-5']),
    (s) => (s.learned = ['constitution-1-1', 'constitution-1-1']),
    (s) => (s.mandate = Infinity),
    (s) => (s.seats.navy = 100),
    (s) => (s.approval = null),
    (s) => (s.edicts = [{ id: 'evil', until: 10 }]),
    (s) => (s.coalition = ['navy', 'navy']),
    (s) => (s.identity.crest.symbol = 'svg'),
    (s) =>
      (s.proposal = {
        axis: 'tax',
        value: 'low',
        progress: 3,
        startedCycle: 0,
      }),
  ]) {
    const bad = structuredClone(p);
    change(bad.politics);
    assert.equal(restoreEmpire(bad), null);
    assert.equal(validPolitics(bad.politics), false);
  }
  assert.equal(validPolitics({}), false);
  assert.equal(validPolitics(null), false);
});
test('reform purchase enforces prerequisites, charges current size price once, retains existing holdings and survives loss below gate', () => {
  let p = found();
  const n = POLITICAL_NODES[0],
    price = politicalSkillCost(n, 0, 200),
    before = structuredClone(p);
  p = cmd(p, { op: 'politicalLearn', node: n.id });
  for (const k in price) assert.equal(p.colony.stock[k], before.colony.stock[k] - price[k]);
  assert.equal(p.politics.learned.length, 1);
  assert.throws(() => cmd(p, { op: 'politicalLearn', node: n.id }), /уже/);
  assert.throws(() => cmd(p, { op: 'politicalLearn', node: 'justice-7-5' }), /предыдущие/);
  p = cmd(p, { op: 'politicalLearn', node: 'constitution-1-2' }, rows(1));
  assert.ok(restoreEmpire(p));
  assert.equal(p.politics.learned.length, 2);
  assert.equal(p.politics.identity.name, identity.name);
  const low = structuredClone(p);
  low.politics.legitimacy = 29;
  assert.throws(() => cmd(low, { op: 'politicalLearn', node: 'constitution-1-3' }), /легитимность/);
});
test('budget has real all-resource upkeep and deficits cannot create negative balances; production gains are gross-only and capped', () => {
  const p = found();
  p.politics.learned = POLITICAL_NODES.map((n) => n.id);
  assert.ok(restoreEmpire(p));
  const m = politicalModifiers(p);
  assert.ok(m.efficiency <= 25 && m.approval <= 15 && m.debate <= 1 && m.mandate <= 3);
  for (const k of ['credits', 'ore', 'alloy', 'parts', 'supplies', 'data']) assert.ok(m[k] <= 20);
  const cost = politicalUpkeep(p, 200),
    stock = { ...p.colony.stock };
  advancePolitics(p, 200);
  for (const k in cost) assert.equal(p.colony.stock[k], stock[k] - cost[k]);
  const poor = found();
  poor.colony.stock.data = 0;
  const poorStock = { ...poor.colony.stock };
  advancePolitics(poor, 200);
  assert.deepEqual(poor.colony.stock, poorStock);
  assert.equal(poor.politics.arrears, 1);
  assert.ok(poor.politics.unrest > 10);
  const gross = {
    credits: 1000,
    ore: 1000,
    alloy: 1000,
    parts: 1000,
    supplies: 1000,
    data: 1000,
  };
  poor.politics.unrest = 100;
  const delta = politicalYield(poor, 26000, gross);
  for (const n of Object.values(delta)) assert.ok(n >= -450 && n <= 0);
  assert.ok(politicalCapacity(p) > 240);
  assert.deepEqual(politicalYield(freshEmpire(), 500, gross), {
    credits: 0,
    ore: 0,
    alloy: 0,
    parts: 0,
    supplies: 0,
    data: 0,
  });
});
test('laws need 51 real votes and three authoritative readings; stalled projects expire without refunds or instant law changes', () => {
  let p = found();
  p = cmd(p, { op: 'politicalLaw', axis: 'tax', value: 'low' });
  assert.equal(p.politics.laws.tax, 'balanced');
  assert.equal(lawVotes(p.politics, 'tax', 'low'), 36);
  for (let i = 0; i < 12; i++) {
    p.colony.cycle++;
    advancePolitics(p, 200);
  }
  assert.equal(p.politics.proposal, undefined);
  assert.equal(p.politics.laws.tax, 'balanced');
  assert.ok(p.politics.lawReadyCycle > p.colony.cycle);
  p = found();
  for (const f in p.politics.approval) p.politics.approval[f] = 80;
  p = cmd(p, { op: 'politicalLaw', axis: 'tax', value: 'high' });
  for (let i = 0; i < 2; i++) {
    p.colony.cycle++;
    advancePolitics(p, 200);
    assert.equal(p.politics.laws.tax, 'balanced');
  }
  p.colony.cycle++;
  advancePolitics(p, 200);
  assert.equal(p.politics.laws.tax, 'high');
  assert.equal(p.politics.proposal, undefined);
  assert.ok(restoreEmpire(p));
});
test('edicts charge additive launch plus six ticks upkeep, expire, respect slots and cannot reset their cooldown by toggling', () => {
  let p = found();
  p.politics.mandate = 100;
  const before = p.colony.stock.credits,
    cost = edictCost('science', 200);
  assert.equal(cost.credits, 70000);
  p = cmd(p, { op: 'politicalEdict', edict: 'science', enabled: true });
  assert.equal(p.colony.stock.credits, before - cost.credits);
  assert.equal(p.politics.edicts.length, 1);
  const baseCost = politicalUpkeep(found(), 200).credits;
  for (let i = 0; i < 6; i++) {
    const money = p.colony.stock.credits;
    p.colony.cycle++;
    advancePolitics(p, 200);
    assert.equal(money - p.colony.stock.credits, baseCost + 4000);
  }
  assert.equal(p.politics.edicts.length, 0);
  assert.throws(
    () => cmd(p, { op: 'politicalEdict', edict: 'science', enabled: true }),
    /восстановление/,
  );
  let q = found();
  q = cmd(q, { op: 'politicalEdict', edict: 'unity', enabled: true });
  q = cmd(q, { op: 'politicalEdict', edict: 'unity', enabled: false });
  assert.throws(
    () => cmd(q, { op: 'politicalEdict', edict: 'unity', enabled: true }),
    /восстановление/,
  );
});
test('elections preserve exactly 100 seats; petitions have spending/mandate/refusal consequences and bounded history', () => {
  const p = found();
  for (let i = 0; i < 24; i++) {
    p.colony.cycle++;
    advancePolitics(p, 200);
  }
  assert.equal(
    Object.values(p.politics.seats).reduce((a, b) => a + b, 0),
    100,
  );
  assert.ok(p.politics.log.some((e) => e.text.includes('100 мест')));
  for (let i = 0; i < 6; i++) {
    p.colony.cycle++;
    advancePolitics(p, 200);
  }
  assert.ok(p.politics.petition);
  const a = p.politics.petition.faction,
    unrest = p.politics.unrest,
    stock = p.colony.stock.credits;
  const q = cmd(p, { op: 'politicalPetition', choice: 'invest' });
  assert.equal(q.politics.petition, undefined);
  assert.ok(q.politics.approval[a] > p.politics.approval[a]);
  assert.ok(q.politics.unrest <= unrest);
  assert.equal(q.colony.stock.credits, stock - 40000);
  assert.throws(() => cmd(q, { op: 'politicalPetition', choice: 'invest' }), /Нет/);
  for (let i = 0; i < 150; i++) {
    q.colony.cycle++;
    advancePolitics(q, 200);
  }
  assert.ok(q.politics.log.length <= 36);
  assert.ok(restoreEmpire(q));
});
test('online sequential shifts and bounded offline catchup settle identical political state without replay on reread', () => {
  const r = rows(),
    p = found();
  p.expansionPaused = true;
  p.lastAdvanceAt = now;
  let sequential = p;
  for (let i = 1; i <= 12; i++)
    sequential = applyEmpire(
      sequential,
      { op: 'action', action: { type: 'advance' } },
      { user, sectors: r, now: now + i * SHIFT_MS, automatic: true },
    ).profile;
  const offline = advanceDueEmpire(p, now + SHIFT_MS, now + 12 * SHIFT_MS, {
    user,
    sectors: r,
  });
  assert.equal(offline.shifts, 12);
  assert.deepEqual(offline.profile.politics, sequential.politics);
  assert.deepEqual(offline.profile.colony.stock, sequential.colony.stock);
  const reread = advanceDueEmpire(offline.profile, offline.nextShiftAt, now + 12 * SHIFT_MS, {
    user,
    sectors: r,
  });
  assert.equal(reread.shifts, 0);
  assert.deepEqual(reread.profile.politics, sequential.politics);
});
test('appearance cache updates without merging numeric owners even if they choose exactly the same territory color', () => {
  const sector = (id, color, name) => ({
    id,
    color,
    name,
    relation: 'rival',
    garrison: 1,
    shieldUntil: 0,
    version: 1,
    realm: { slot: color, capital: id, identity },
  });
  const r = [sector(0, 0, 'A'), sector(1, 1, 'B')],
    a = buildInfluence(r);
  assert.equal(a.length, 2);
  assert.equal(a[0].color, 0);
  assert.equal(a[1].color, 1);
  assert.equal(a[0].name, identity.name);
  assert.equal(a[0].realm.identity.color, a[1].realm.identity.color);
  r[0] = {
    ...r[0],
    realm: { ...r[0].realm, identity: { ...identity, color: '#abcdef' } },
  };
  const b = buildInfluence(r);
  assert.notEqual(b[0], a[0]);
  assert.equal(b[0].realm.identity.color, '#abcdef');
  assert.equal(b[1], a[1]);
});

test('late partial readings cannot extend a law past its twelve-cycle deadline', () => {
  let p = found();
  p = cmd(p, { op: 'politicalLaw', axis: 'tax', value: 'low' });
  p.colony.cycle = p.politics.proposal.startedCycle + 11;
  for (const f in p.politics.approval) p.politics.approval[f] = 80;
  advancePolitics(p, 200);
  assert.equal(p.politics.proposal.progress, 1);
  p.colony.cycle++;
  advancePolitics(p, 200);
  assert.equal(p.politics.proposal, undefined);
  assert.equal(p.politics.laws.tax, 'balanced');
});
test('production preview matches real political income and upkeep; unaffordable edicts cancel without a refund or cooldown reset', () => {
  const r = rows(),
    p = found();
  p.expansionPaused = true;
  for (const k in p.colony.stock) p.colony.stock[k] = 500000;
  p.politics.learned = ['treasury-1-1'];
  const report = empireProduction(
      p,
      r.filter((s) => s.owner === user),
      { rows: r, user },
    ),
    control = structuredClone(p);
  delete control.politics;
  const a = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      { user, sectors: r, now: now + SHIFT_MS },
    ).profile,
    b = applyEmpire(
      control,
      { op: 'action', action: { type: 'advance' } },
      { user, sectors: r, now: now + SHIFT_MS },
    ).profile;
  for (const k in p.colony.stock)
    assert.equal(
      a.colony.stock[k] - b.colony.stock[k],
      report.policy[k] - report.administration[k],
      k,
    );
  let q = cmd(p, { op: 'politicalEdict', edict: 'science', enabled: true });
  q.colony.stock.data = 0;
  const ready = q.politics.edictReady.science;
  advancePolitics(q, 200);
  assert.equal(q.politics.edicts.length, 0);
  assert.equal(q.politics.edictReady.science, ready);
  assert.ok(q.politics.arrears > 0);
});

test('small diplomacy and parliamentary reforms contribute fractional progress instead of being rounded away', () => {
  let p = found();
  p.politics.mandate = 10;
  p.politics.learned = ['diplomacy-1-1', 'justice-1-1'];
  for (const f in p.politics.approval) p.politics.approval[f] = 80;
  p.politics.proposal = { axis: 'tax', value: 'low', progress: 0, startedCycle: p.colony.cycle };
  p.colony.cycle++;
  advancePolitics(p, 200);
  assert.equal(p.politics.mandate, 14.025);
  assert.ok(p.politics.proposal.progress > 1 && p.politics.proposal.progress < 1.1);
  assert.ok(restoreEmpire(p));
  const full = found();
  full.politics.learned = POLITICAL_NODES.filter((n) => n.branch === 'justice').map((n) => n.id);
  assert.equal(politicalModifiers(full).debate, 1);
  for (const field of ['proposal', 'petition']) {
    const invalid = found();
    invalid.politics[field] = false;
    assert.equal(restoreEmpire(invalid), null);
  }
});

test('sixth edict tick retains non-production effects and malformed state dictionaries fail closed', () => {
  let p = found();
  p.politics.unrest = 0;
  p = cmd(p, { op: 'politicalEdict', edict: 'relief', enabled: true });
  for (let i = 0; i < 6; i++) {
    p.colony.cycle++;
    advancePolitics(p, 200);
    assert.equal(p.politics.unrest, 0);
  }
  assert.equal(p.politics.edicts.length, 0);
  p.colony.cycle++;
  advancePolitics(p, 200);
  assert.equal(p.politics.unrest, 1);
  for (const field of ['approval', 'seats', 'laws', 'edictReady']) {
    const bad = found();
    bad.politics[field] = [];
    assert.equal(restoreEmpire(bad), null);
  }
});


test('administrative capacity preserves fixed effects and scales only purchased government/frontier reforms over 200 current systems', () => {
  const p = found();
  assert.equal(politicalCapacity(p, 1000), 240);
  p.politics.learned = ['constitution-1-1'];
  assert.equal(politicalCapacity(p, 199), 243);
  assert.equal(politicalCapacity(p, 200), 243);
  assert.equal(politicalCapacity(p, 250), 244);
  assert.equal(politicalCapacity(p, 500), 249);
  p.politics.learned.push('frontier-1-1');
  assert.equal(politicalCapacity(p, 1000), 263);
  p.politics.learned.push('science-1-1');
  assert.equal(politicalCapacity(p, 1000), 263);
  const before = structuredClone(p);
  const b = politicalCapacityBreakdown(p, 500);
  assert.deepEqual(b, {base:240, institutions:3, rights:0, basisPoints:250, expansionSystems:300, expansion:7, total:250});
  assert.deepEqual(p, before);
  assert.equal(politicalCapacity(freshEmpire(), 1000), 0);
});
test('maximum capacity coverage is 87.5%, territorial contraction recomputes it, old saves and storage stay intact', () => {
  const p = found();
  p.politics.learned = POLITICAL_NODES.map(n => n.id);
  const stock = structuredClone(p.colony.stock);
  const a = politicalCapacityBreakdown(p, 2000), b = politicalCapacityBreakdown(p, 400);
  assert.equal(a.basisPoints, 8750);
  assert.equal(a.expansion, 1575);
  assert.equal(a.total, 1990);
  assert.equal(b.expansion, 175);
  assert.equal(b.total, 590);
  assert.deepEqual(p.colony.stock, stock);
  assert.equal(p.politics.learned.length, 420);
  assert.ok(restoreEmpire(p));
  p.politics.constitution = 'federation'; p.politics.laws.rights = 'autonomy';
  assert.equal(politicalCapacity(p, 2000), 2150);
  assert.equal(politicalCapacity(p, Number.NaN), politicalCapacity(p, 200));
});
test('reform-based territorial capacity actually reduces authoritative production pressure and unrest', () => {
  const p = found();
  const baseline = structuredClone(p);
  p.politics.learned = POLITICAL_NODES.filter(n => n.branch === 'constitution' || n.branch === 'frontier').map(n => n.id);
  const gross = {credits:10000, ore:10000, alloy:10000, parts:10000, supplies:10000, data:10000};
  assert.ok(politicalYield(p, 500, gross).credits > politicalYield(baseline, 500, gross).credits);
  advancePolitics(p, 500); advancePolitics(baseline, 500);
  assert.ok(p.politics.unrest < baseline.politics.unrest);
  const grown = structuredClone(p); // Expansion remains costly beyond the proportional coverage.
  assert.ok(politicalCapacity(grown, 26000) < 26000);
});
