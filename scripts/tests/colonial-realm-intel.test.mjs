import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  TECH,
  applyEmpire,
  restoreEmpire,
  empireProduction,
} from '../../src/lib/colonialGalaxy.ts';
import { EMPIRE_SKILLS } from '../../src/lib/colonialEmpireSkills.ts';
import { GALAXY, GALAXY_NEIGHBORS } from '../../src/lib/colonialGalaxyMap.ts';
import { REALM_SYSTEMS_REQUIRED, REALM_BASE_CAPACITY } from '../../src/lib/colonialRealmRules.ts';
import {
  realmRequirements,
  politicalCapacityBreakdown,
  FOUNDING_COST,
} from '../../src/lib/colonialPolitics.ts';
import { politicalSkillCost, POLITICAL_NODES } from '../../src/lib/colonialPoliticsCatalog.ts';
import { realmIntel } from '../../src/lib/colonialRealmIntel.ts';
const rows = (count = 400) =>
  GALAXY.map((s) => ({
    id: s.id,
    owner: s.id < count ? 'alice' : null,
    garrison: 3,
    development: 2,
    version: 1,
    shieldUntil: 0,
  }));
const publicRows = (r) =>
  r.map((s) => ({
    ...s,
    relation: s.owner === 'alice' ? 'own' : s.owner ? 'rival' : 'neutral',
    name: 'Система',
    color: 0,
  }));
function qualified() {
  const p = freshEmpire();
  p.xp = 100000;
  for (const [k, v] of Object.entries(TECH)) p.tech[k] = v.max;
  p.skills = Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k, v]) => [k, v.max]));
  for (const k in p.colony.stock) p.colony.stock[k] = 3000000;
  return p;
}
function found(constitution = 'republic') {
  return applyEmpire(
    qualified(),
    {
      op: 'realmFound',
      capital: 0,
      constitution,
      identity: {
        name: 'Держава статистики',
        motto: '',
        color: '#8db8cc',
        crest: { shape: 'shield', division: 'cross', symbol: 'star', accent: '#dec591' },
      },
    },
    { user: 'alice', sectors: rows(), now: 1000 },
  ).profile;
}
test('one 400-system baseline gates founding on both preview and authoritative command; prices stay intact', () => {
  const p = qualified(),
    before = structuredClone(p);
  assert.equal(REALM_SYSTEMS_REQUIRED, 400);
  for (const n of [0, 200, 399]) {
    assert.equal(realmRequirements(p, n, TECH, EMPIRE_SKILLS).ready, false);
    assert.throws(
      () =>
        applyEmpire(
          p,
          {
            op: 'realmFound',
            capital: 0,
            constitution: 'republic',
            identity: found().politics.identity,
          },
          { user: 'alice', sectors: rows(n), now: 1000 },
        ),
      /400/,
    );
  }
  assert.equal(realmRequirements(p, 400, TECH, EMPIRE_SKILLS).ready, true);
  const n = found();
  for (const k in FOUNDING_COST)
    assert.equal(n.colony.stock[k], p.colony.stock[k] - FOUNDING_COST[k]);
  assert.deepEqual(p, before);
});
test('constitutions cover the new starting territory and territorial coverage starts only over 400', () => {
  for (const [kind, base] of Object.entries(REALM_BASE_CAPACITY)) {
    const p = found(kind);
    assert.equal(politicalCapacityBreakdown(p, 400).base, base);
    assert.ok(base >= 400);
    p.politics.learned = ['constitution-1-1'];
    assert.equal(politicalCapacityBreakdown(p, 399).expansion, 0);
    assert.equal(politicalCapacityBreakdown(p, 400).expansion, 0);
    assert.equal(politicalCapacityBreakdown(p, 450).expansion, 10);
  }
});
test('reform territorial price scale also starts at 400 and remains bounded', () => {
  const n = POLITICAL_NODES[0],
    base = politicalSkillCost(n, 0, 400);
  assert.deepEqual(politicalSkillCost(n, 0, 200), base);
  assert.deepEqual(politicalSkillCost(n, 0, 399), base);
  assert.ok(politicalSkillCost(n, 0, 401).credits > base.credits);
  assert.deepEqual(politicalSkillCost(n, 0, 2200), politicalSkillCost(n, 0, 100000));
});
test('legacy realms below new founding threshold retain identity, reforms and command eligibility', () => {
  const p = found();
  p.politics.learned = ['constitution-1-1'];
  const before = structuredClone(p),
    r = rows(120);
  assert.ok(restoreEmpire(p));
  const n = applyEmpire(
    p,
    { op: 'politicalBudget', budget: 'generous' },
    { user: 'alice', sectors: r, now: 1000 },
  ).profile;
  assert.equal(n.politics.budget, 'generous');
  assert.deepEqual(n.politics.learned, p.politics.learned);
  assert.deepEqual(n.politics.identity, p.politics.identity);
  assert.deepEqual(p, before);
});
test('SBS counts only current own infrastructure, garrisons and districts, never rivals or orphaned state', () => {
  const p = found(),
    r = publicRows(rows(3));
  r[0].development = 1;
  r[1].development = 2;
  r[2].development = 3;
  r[3].relation = 'rival';
  r[0].garrison = 1;
  r[1].garrison = 3;
  r[2].garrison = 5;
  p.outposts = {
    0: { science: 3 },
    1: { science: 1, bastion: 2 },
    3: { science: 3 },
    999: { science: 3 },
  };
  const before = structuredClone({ p, r }),
    s = realmIntel(p, r);
  assert.equal(s.own.length, 3);
  assert.deepEqual(s.infrastructure, [1, 1, 1]);
  assert.equal(s.fortified, 2);
  assert.equal(s.garrisons, 9);
  assert.equal(s.districts.find((d) => d.key === 'science').count, 2);
  assert.equal(s.districts.find((d) => d.key === 'science').ranks, 4);
  assert.deepEqual({ p, r }, before);
});
test('SBS distinguishes border weaknesses from known rival contacts and never invents hidden contact data', () => {
  const p = found(),
    id = 0,
    neighbor = GALAXY_NEIGHBORS[id][0];
  const r = publicRows(rows(0));
  r[id].relation = 'own';
  r[id].garrison = 1;
  const before = realmIntel(p, r);
  assert.equal(before.border, 1);
  assert.equal(before.watch.length, 1);
  assert.equal(before.contacts, 0);
  r[neighbor].relation = 'rival';
  assert.equal(realmIntel(p, r).contacts, 1);
  r[neighbor].relation = 'neutral';
  r[neighbor].pirate = true;
  assert.equal(realmIntel(p, r).contacts, 1);
  r[neighbor].pirate = false;
  assert.equal(realmIntel(p, [r[id]]).contacts, 0);
  assert.match(before.notices.find((n) => n.id === 'border').detail, /не обнаруженная атака/);
});
test('SBS does not warn about a weak interior garrison as a border weakness', () => {
  const p = found(),
    r = publicRows(rows(0));
  for (const id of [0, ...GALAXY_NEIGHBORS[0]]) {
    r[id].relation = 'own';
    r[id].garrison = id === 0 ? 1 : 5;
  }
  assert.ok(!realmIntel(p, r).watch.some((s) => s.id === 0));
});
test('SBS prioritizes actual crises, capital loss, arrears and petition deadlines without changing state', () => {
  const p = found(),
    r = publicRows(rows(500));
  r[0].relation = 'rival';
  Object.assign(p.politics, {
    unrest: 60,
    legitimacy: 20,
    arrears: 2,
    petition: { faction: 'citizens', due: p.colony.cycle + 2, resource: 'supplies' },
  });
  const before = structuredClone({ p, r }),
    s = realmIntel(p, r);
  for (const id of ['capital', 'arrears', 'legitimacy', 'unrest', 'capacity', 'petition'])
    assert.ok(
      s.notices.some((n) => n.id === id),
      id,
    );
  assert.equal(s.notices[0].level, 'critical');
  assert.deepEqual({ p, r }, before);
});
test('SBS uses shared economy snapshot and handles absent forecasts and empty territory explicitly', () => {
  const p = found(),
    r = publicRows(rows(400)),
    own = rows().filter((s) => s.owner === 'alice');
  const economy = empireProduction(p, own),
    before = structuredClone(economy);
  const expected = Object.values(economy.net).some((n) => n < 0);
  assert.equal(
    realmIntel(p, r, economy).notices.some((n) => n.id === 'deficit'),
    expected,
  );
  assert.deepEqual(economy, before);
  assert.equal(
    realmIntel(p, r).notices.some((n) => n.id === 'deficit'),
    false,
  );
  const empty = realmIntel(p, []);
  assert.equal(empty.own.length, 0);
  assert.equal(empty.border, 0);
  assert.equal(empty.garrisons, 0);
  assert.deepEqual(empty.infrastructure, [0, 0, 0]);
});
