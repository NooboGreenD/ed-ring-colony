import test from 'node:test';
import assert from 'node:assert/strict';
import { freshEmpire, TECH, applyEmpire, restoreEmpire } from '../../src/lib/colonialGalaxy.ts';
import { GALAXY } from '../../src/lib/colonialGalaxyMap.ts';
import { EMPIRE_SKILLS } from '../../src/lib/colonialEmpireSkills.ts';
import {
  FACTIONS,
  LAW_OPTIONS,
  politicalUpkeep,
  lawVotes,
  edictCost,
} from '../../src/lib/colonialPolitics.ts';
import {
  councilBudget,
  councilCoalition,
  councilLaw,
  councilEdict,
  councilSeats,
  councilMissing,
  COUNCIL_LAW_EFFECTS,
} from '../../src/lib/colonialCouncilView.ts';
const rows = GALAXY.map((s) => ({
  id: s.id,
  owner: s.id < 400 ? 'council' : null,
  garrison: 3,
  development: 2,
  version: 1,
  shieldUntil: 0,
}));
const command = (p, c) => applyEmpire(p, c, { user: 'council', sectors: rows, now: 1000 }).profile;
function realm() {
  const p = freshEmpire();
  p.xp = 100000;
  for (const [k, t] of Object.entries(TECH)) p.tech[k] = t.max;
  p.skills = Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k, s]) => [k, s.max]));
  for (const k in p.colony.stock) p.colony.stock[k] = 3000000;
  const n = command(p, {
    op: 'realmFound',
    capital: 0,
    constitution: 'republic',
    identity: {
      name: 'Совет звёзд',
      motto: '',
      color: '#8dc7b2',
      crest: { shape: 'shield', division: 'chevron', symbol: 'star', accent: '#dec591' },
    },
  });
  n.politics.mandate = 100;
  return n;
}
test('hemicycle has 100 unique finite seats, exactly matches faction counts and highlights only ruling coalition', () => {
  const p = realm(),
    before = structuredClone(p),
    seats = councilSeats(p.politics);
  assert.equal(seats.length, 100);
  assert.equal(new Set(seats.map((s) => `${s.x}/${s.y}`)).size, 100);
  for (const f of FACTIONS)
    assert.equal(seats.filter((s) => s.faction === f.id).length, p.politics.seats[f.id]);
  for (const seat of seats) {
    assert.ok(Number.isFinite(seat.x) && Number.isFinite(seat.y));
    assert.equal(seat.coalition, p.politics.coalition.includes(seat.faction));
  }
  assert.deepEqual(p, before);
});
test('all budget previews share authoritative upkeep including efficiency and active edicts; no state changes', () => {
  const p = realm();
  p.politics.learned = ['treasury-1-1'];
  p.politics.edicts = [
    { id: 'audit', until: 10 },
    { id: 'science', until: 10 },
  ];
  const before = structuredClone(p);
  for (const budget of ['austere', 'standard', 'generous']) {
    const q = councilBudget(p, 400, budget),
      preview = structuredClone(p);
    preview.politics.budget = budget;
    assert.deepEqual(q.preview, politicalUpkeep(preview, 400));
    assert.deepEqual(q.current, politicalUpkeep(p, 400));
  }
  assert.deepEqual(p, before);
});
test('budget multiplies only base credit/supply upkeep, does not multiply edict bills or components/research', () => {
  const p = realm();
  p.politics.edicts = [{ id: 'science', until: 10 }];
  const a = councilBudget(p, 400, 'austere').preview,
    b = councilBudget(p, 400, 'generous').preview;
  assert.equal(a.credits, 1600 + 8000);
  assert.equal(b.credits, 6400 + 8000);
  assert.equal(a.supplies, 200);
  assert.equal(b.supplies, 800);
  assert.equal(a.data, b.data);
  assert.equal(a.parts, b.parts);
});
test('unfunded future upkeep warns but does not invent a restriction on budget switching; switching costs exactly five mandate', () => {
  const p = realm();
  for (const k in p.colony.stock) p.colony.stock[k] = 0;
  const q = councilBudget(p, 400, 'generous');
  assert.ok(q.missing.length);
  assert.equal(q.reasons.length, 0);
  const next = command(p, { op: 'politicalBudget', budget: 'generous' });
  assert.deepEqual(next.colony.stock, p.colony.stock);
  assert.equal(next.politics.mandate, 95);
  assert.ok(councilBudget(next, 400, 'generous').reasons.some((s) => s.includes('уже')));
  next.politics.mandate = 4;
  assert.ok(councilBudget(next, 400, 'standard').reasons.some((s) => s.includes('5')));
});
test('coalition preview deduplicates seats, explains pair penalties and matches server command eligibility', () => {
  const p = realm();
  for (const [pair, penalty] of [
    [['citizens', 'navy'], 12],
    [['industry', 'frontier'], 8],
    [['academy', 'commerce'], 0],
  ]) {
    const q = councilCoalition(p, pair);
    assert.equal(q.penalty, penalty);
    assert.equal(q.seats, p.politics.seats[pair[0]] + p.politics.seats[pair[1]]);
  }
  const duplicate = councilCoalition(p, ['navy', 'navy']);
  assert.equal(duplicate.seats, p.politics.seats.navy);
  assert.ok(duplicate.reasons.length);
  assert.throws(
    () => command(p, { op: 'politicalCoalition', factions: ['navy', 'navy'] }),
    /разные/,
  );
  const same = councilCoalition(p, [...p.politics.coalition].reverse());
  assert.ok(same.reasons.length);
  const n = command(p, { op: 'politicalCoalition', factions: ['industry', 'frontier'] });
  assert.equal(n.politics.mandate, p.politics.mandate - 15);
  assert.equal(n.colony.stock.credits, p.colony.stock.credits - 15000);
  assert.equal(n.politics.legitimacy, p.politics.legitimacy - 5);
});
test('law support chips use the real vote rule for every axis/option, not coalition membership', () => {
  const p = realm();
  p.politics.approval.citizens = 70;
  p.politics.approval.navy = 69;
  const before = structuredClone(p);
  for (const [axis, options] of Object.entries(LAW_OPTIONS))
    for (const value of options) {
      const q = councilLaw(p, 400, axis, value);
      assert.equal(q.votes, lawVotes(p.politics, axis, value));
      assert.equal(
        q.supporters.filter((f) => f.supports).reduce((n, f) => n + p.politics.seats[f.id], 0),
        q.votes,
      );
      assert.ok(COUNCIL_LAW_EFFECTS[value]);
      assert.deepEqual(q.cost, { credits: 60000, data: 10000 });
    }
  assert.deepEqual(p, before);
});
test('law submission can precede sufficient votes/legitimacy, but still requires funds, mandate and a free session', () => {
  const p = realm();
  p.politics.legitimacy = 20;
  for (const k in p.politics.approval) p.politics.approval[k] = 0;
  const q = councilLaw(p, 400, 'rights', 'centralized');
  assert.ok(q.votes < 51);
  assert.equal(q.reasons.length, 0);
  const n = command(p, { op: 'politicalLaw', axis: 'rights', value: 'centralized' });
  assert.equal(n.politics.proposal.progress, 0);
  assert.equal(n.politics.mandate, 80);
  assert.ok(councilLaw(n, 400, 'tax', 'low').reasons.some((s) => s.includes('рассматривает')));
  const poor = realm();
  poor.colony.stock.data = 0;
  assert.ok(councilLaw(poor, 400, 'tax', 'low').reasons.some((s) => s.includes('Не хватает')));
  poor.politics.lawReadyCycle = poor.colony.cycle + 6;
  assert.equal(councilLaw(poor, 400, 'tax', 'low').wait, 6);
});
test('edict quotes add credit launch fees correctly and distinguish per-cycle upkeep from launch cost', () => {
  const p = realm(),
    before = structuredClone(p);
  for (const id of ['relief', 'industry', 'science', 'frontier', 'unity', 'audit'])
    assert.deepEqual(councilEdict(p, 400, id).cost, edictCost(id, 400));
  assert.deepEqual(councilEdict(p, 400, 'science').cost, { credits: 80000 });
  assert.deepEqual(councilEdict(p, 400, 'science').upkeep, { credits: 8000 });
  assert.deepEqual(councilEdict(p, 400, 'relief').upkeep, { supplies: 1200 });
  assert.deepEqual(p, before);
});
test('active edicts remain cancellable with zero mandate/funds and full slots; cancellation neither refunds nor resets recovery', () => {
  let p = realm();
  p = command(p, { op: 'politicalEdict', edict: 'science', enabled: true });
  p.politics.mandate = 0;
  for (const k in p.colony.stock) p.colony.stock[k] = 0;
  p.politics.edicts.push({ id: 'unity', until: 7 }, { id: 'relief', until: 7 });
  assert.deepEqual(councilEdict(p, 400, 'science').reasons, []);
  assert.ok(councilEdict(p, 400, 'audit').reasons.some((s) => s.includes('3 места')));
  const n = command(p, { op: 'politicalEdict', edict: 'science', enabled: false });
  assert.equal(n.politics.edictReady.science, p.politics.edictReady.science);
  assert.deepEqual(n.colony.stock, p.colony.stock);
  assert.equal(n.politics.mandate, 0);
  assert.ok(councilEdict(n, 400, 'science').reasons.some((s) => s.includes('Восстановление')));
  assert.ok(restoreEmpire(n));
});
test('resource shortages use exact missing quantities and equal stock covers the bill without mutation', () => {
  const p = realm(),
    stock = { ...p.colony.stock, credits: 100, data: 10 };
  assert.deepEqual(councilMissing(stock, { credits: 100, data: 10 }), []);
  assert.deepEqual(councilMissing(stock, { credits: 150, data: 11 }), [
    { resource: 'credits', amount: 50 },
    { resource: 'data', amount: 1 },
  ]);
  assert.equal(stock.credits, 100);
});
