import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { admiraltyFixture, navalCommand } from './helpers/admiraltyFixture.mjs';
import {
  restoreEmpire,
  advanceDueEmpire,
  empireProduction,
  SHIFT_MS,
} from '../../src/lib/colonialGalaxy.ts';
import { advanceAdmiraltyShift, settleAdmiraltyEvents } from '../../src/lib/colonialAdmiralty.ts';
import {
  fundAdmiraltyCycle,
  NAVAL_PROGRAMS,
  NAVAL_RESOURCES,
  validAdmiralty,
} from '../../src/lib/colonialAdmiraltyRules.ts';
import { MEGA_TYPES, MEGA_SKILLS } from '../../src/lib/colonialStateMegasCatalog.ts';
import { freshFleet, SHIPS, shipyardOperational } from '../../src/lib/colonialFleet.ts';
import { freshOperations, emptyManifest } from '../../src/lib/colonialFlotillas.ts';
import { industryColony } from '../../src/lib/colonialIndustry.ts';
import { pirateAt } from '../../src/lib/colonialExploration.ts';
import { nextEvent } from '../../src/lib/colonialGame.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const authorize = (f, cycles = 6) =>
  navalCommand(
    f.p,
    { op: 'admiraltyProgram', sector: f.home, level: 'guard', cycles },
    f.rows,
    f.user,
  );
const seedFunds = (p, home, rows, user) =>
  NAVAL_RESOURCES.reduce(
    (p, resource) =>
      navalCommand(
        p,
        { op: 'admiraltyTransfer', sector: home, resource, amount: 10000, mode: 'deposit' },
        rows,
        user,
      ),
    p,
  );

test('Admiralty is the eighth sovereign mega with 50 reachable unique skills and security reform gates', () => {
  assert.equal(Object.keys(MEGA_TYPES).length, 8);
  assert.equal(MEGA_TYPES.admiralty.branch, 'security');
  assert.equal(MEGA_TYPES.admiralty.reforms, 20);
  assert.equal(MEGA_TYPES.admiralty.total, 160);
  const seen = new Set();
  for (const n of MEGA_SKILLS.filter((n) => n.type === 'admiralty')) {
    assert.ok(n.parents.every((id) => seen.has(id)));
    seen.add(n.id);
  }
  assert.equal(seen.size, 50);
  const f = admiraltyFixture();
  assert.ok(restoreEmpire(f.p));
  assert.ok(shipyardOperational(industryColony(f.p)));
});
test('policy is a strict intent, requires majority, mandate and legitimacy and expires without auto-renewal', () => {
  const f = admiraltyFixture(),
    c = { op: 'admiraltyProgram', sector: f.home, level: 'guard', cycles: 6 };
  assert.deepEqual(parseGalaxyCommand({ version: 1, worldVersion: 1, ...c }).command, c);
  for (const raw of [
    { ...c, treasury: 999 },
    { ...c, cycles: 0 },
    { ...c, cycles: 1000 },
    { ...c, level: 'free' },
    { op: 'admiraltyStop', sector: f.home },
    { op: 'admiraltyTransfer', sector: f.home, resource: 'data', amount: 1, mode: 'deposit' },
    { op: 'admiraltyTransfer', sector: f.home, resource: 'credits', amount: -1, mode: 'deposit' },
  ])
    assert.throws(() => parseGalaxyCommand({ version: 1, worldVersion: 1, ...raw }));
  for (const edit of [
    (p) => (p.politics.mandate = 19),
    (p) => (p.politics.legitimacy = 39),
    (p) =>
      (p.politics.seats = {
        citizens: 10,
        academy: 10,
        industry: 20,
        frontier: 20,
        navy: 20,
        commerce: 20,
      }),
  ]) {
    const p = structuredClone(f.p);
    edit(p);
    assert.throws(() => navalCommand(p, c, f.rows), /мандата|коалици/);
  }
  const before = structuredClone(f.p),
    p = authorize(f);
  assert.equal(p.politics.mandate, 80);
  assert.deepEqual(p.admiralty.program, {
    level: 'guard',
    start: p.colony.cycle + 1,
    end: p.colony.cycle + 6,
  });
  assert.deepEqual(f.p, before);
  assert.throws(() => navalCommand(p, c, f.rows), /остановите/);
  p.colony.cycle = p.admiralty.program.end + 1;
  const money = structuredClone(p.admiralty.treasury);
  assert.deepEqual(fundAdmiraltyCycle(p, f.home), {});
  assert.deepEqual(p.admiralty.treasury, money);
});
test('direct finance and withdrawal conserve resources, are not Dyson output and cannot exceed escrow or warehouse', () => {
  const f = admiraltyFixture();
  let p = f.p;
  const before = p.colony.stock.credits;
  p = navalCommand(
    p,
    { op: 'admiraltyTransfer', sector: f.home, resource: 'credits', amount: 1234, mode: 'deposit' },
    f.rows,
  );
  assert.equal(p.colony.stock.credits, before - 1234);
  assert.equal(p.admiralty.treasury.credits, 1234);
  assert.equal(p.admiralty.program, undefined);
  const q = navalCommand(
    p,
    { op: 'admiraltyTransfer', sector: f.home, resource: 'credits', amount: 234, mode: 'withdraw' },
    f.rows,
  );
  assert.equal(q.colony.stock.credits, before - 1000);
  assert.equal(q.admiralty.treasury.credits, 1000);
  assert.throws(
    () =>
      navalCommand(
        q,
        {
          op: 'admiraltyTransfer',
          sector: f.home,
          resource: 'credits',
          amount: 1001,
          mode: 'withdraw',
        },
        f.rows,
      ),
    /Недостаточно/,
  );
  assert.ok(restoreEmpire(q));
});
test('all-or-nothing budget transfers once each shift; insufficient allocations neither create debt nor extend program', () => {
  const f = admiraltyFixture(),
    p = authorize(f);
  p.colony.cycle++;
  const before = structuredClone(p.colony.stock);
  assert.deepEqual(fundAdmiraltyCycle(p, f.home), NAVAL_PROGRAMS.guard.allocation);
  for (const k of NAVAL_RESOURCES) {
    assert.equal(p.admiralty.treasury[k], NAVAL_PROGRAMS.guard.allocation[k]);
    assert.equal(p.colony.stock[k], before[k] - NAVAL_PROGRAMS.guard.allocation[k]);
  }
  assert.deepEqual(fundAdmiraltyCycle(p, f.home), {});
  p.colony.cycle++;
  p.colony.stock.parts = 0;
  const treasury = structuredClone(p.admiralty.treasury),
    stock = structuredClone(p.colony.stock),
    end = p.admiralty.program.end;
  assert.deepEqual(fundAdmiraltyCycle(p, f.home), {});
  assert.deepEqual(p.colony.stock, stock);
  assert.deepEqual(p.admiralty.treasury, treasury);
  assert.equal(p.admiralty.program.end, end);
});
test('automatic dock pays real ship costs, respects technology and active shipyard, never steals reserve ships', () => {
  const f = admiraltyFixture();
  let p = seedFunds(authorize(f), f.home, f.rows, f.user);
  p.tech.shipyard = 1;
  p.fleet = freshFleet();
  p.fleet.ships.titan = 2;
  const before = structuredClone(p.fleet);
  p.colony.cycle++;
  advanceAdmiraltyShift(p, f.rows, f.user, 1000000);
  assert.equal(p.admiralty.dock.ship, 'frigate');
  assert.equal(p.admiralty.dock.eta, SHIPS.frigate.turns);
  assert.equal(p.admiralty.treasury.credits, 10000 - 2 * SHIPS.frigate.cost.credits);
  assert.deepEqual(p.fleet, before);
  const dock = structuredClone(p.admiralty.dock);
  p.colony.enabled[0] = false;
  p.colony.cycle++;
  advanceAdmiraltyShift(p, f.rows, f.user, 1600000);
  assert.deepEqual(p.admiralty.dock, dock);
  p.colony.enabled[0] = true;
  for (let i = 0; i < 2; i++) {
    p.colony.cycle++;
    advanceAdmiraltyShift(p, f.rows, f.user, 2200000 + i * 600000);
  }
  assert.equal(p.operations.flotillas[0].ships.frigate, 2);
  assert.ok(restoreEmpire(p));
});
test('automatic patrol never commandeers eight occupied flotilla slots or starts a PvP voyage', () => {
  const f = admiraltyFixture(),
    p = seedFunds(authorize(f), f.home, f.rows, f.user);
  p.colony.cycle++;
  p.operations = freshOperations();
  p.operations.nextId = 9;
  for (let i = 1; i <= 8; i++)
    p.operations.flotillas.push({
      id: i,
      name: 'Ручная',
      ships: { ...emptyManifest(), frigate: 1 },
      location: f.home,
      formation: 'balanced',
      commander: null,
    });
  const before = structuredClone(p.operations);
  advanceAdmiraltyShift(p, f.rows, f.user, 1000000);
  assert.deepEqual(p.operations, before);
  assert.equal(p.admiralty.dock, undefined);
});
test('arrival precedes a real timed pirate fight; future rounds stay hidden, losses/history/neutral clear persist', () => {
  const f = admiraltyFixture();
  let p = seedFunds(authorize(f), f.home, f.rows, f.user);
  p.colony.cycle++;
  p.operations = freshOperations();
  p.operations.nextId = 2;
  p.operations.flotillas = [
    {
      id: 1,
      name: 'Патруль',
      ships: { ...emptyManifest(), cruiser: 8 },
      location: f.home,
      formation: 'screen',
      commander: null,
    },
  ];
  p.admiralty.flotilla = 1;
  const start = 1000000;
  advanceAdmiraltyShift(p, f.rows, f.user, start);
  const v = p.operations.flotillas[0].voyage;
  assert.ok(v);
  assert.equal(v.route.at(-1), f.camp);
  assert.equal(p.operations.active.length, 0);
  const at = settleAdmiraltyEvents(p, f.rows, f.user, v.arrivesAt);
  p = at.profile;
  assert.equal(p.operations.flotillas[0].location, f.camp);
  assert.ok(p.admiralty.combat);
  assert.equal(p.admiralty.combat.duel.record.frames.length, 0);
  assert.ok(restoreEmpire(p));
  const early = settleAdmiraltyEvents(p, f.rows, f.user, p.admiralty.combat.nextAt - 1);
  assert.deepEqual(early.profile, p);
  const finish = settleAdmiraltyEvents(p, f.rows, f.user, p.admiralty.combat.nextAt + 6 * 2800);
  assert.equal(finish.profile.admiralty.combat, undefined);
  assert.equal(finish.profile.operations.active.length, 0);
  assert.equal(finish.profile.operations.history[0].result, 'victory');
  assert.equal(finish.sectors[0].owner, null);
  assert.equal(finish.sectors[0].version, 2);
  const updated = f.rows.map((r) => finish.sectors.find((x) => x.id === r.id) ?? r);
  assert.equal(pirateAt(f.camp, updated), undefined);
  assert.ok(restoreEmpire(finish.profile));
  const again = settleAdmiraltyEvents(finish.profile, updated, f.user, 99999999);
  assert.deepEqual(again.profile, finish.profile);
  assert.equal(again.sectors.length, 0);
});
test('rival occupation aborts a pirate operation, and stopped/lost headquarters cannot issue new orders', () => {
  const f = admiraltyFixture();
  let p = seedFunds(authorize(f), f.home, f.rows, f.user);
  p.colony.cycle++;
  p.operations = {
    ...freshOperations(),
    nextId: 2,
    flotillas: [
      {
        id: 1,
        name: 'Патруль',
        ships: { ...emptyManifest(), cruiser: 8 },
        location: f.home,
        formation: 'screen',
        commander: null,
      },
    ],
  };
  p.admiralty.flotilla = 1;
  advanceAdmiraltyShift(p, f.rows, f.user, 1000000);
  const arrival = p.operations.flotillas[0].voyage.arrivesAt;
  p = settleAdmiraltyEvents(p, f.rows, f.user, arrival).profile;
  f.rows[f.camp] = { ...f.rows[f.camp], owner: 'rival', version: 2 };
  const done = settleAdmiraltyEvents(p, f.rows, f.user, arrival + 20000);
  assert.equal(done.profile.admiralty.combat, undefined);
  assert.equal(done.sectors.length, 0);
  assert.equal(done.profile.operations.history.length, 0);
  const q = navalCommand(done.profile, { op: 'admiraltyStop' }, f.rows);
  const stock = structuredClone(q.admiralty.treasury);
  q.colony.cycle++;
  advanceAdmiraltyShift(q, f.rows, f.user, 2000000);
  assert.deepEqual(q.admiralty.treasury, stock);
  assert.equal(q.operations.flotillas[0].voyage, undefined);
});
test('strict restore rejects injected naval balance, duration, dock and duel state while legacy saves still load', () => {
  const f = admiraltyFixture(),
    p = authorize(f);
  assert.ok(validAdmiralty(p));
  assert.ok(restoreEmpire(f.p));
  for (const edit of [
    (a) => (a.treasury.credits = -1),
    (a) => (a.treasury.data = 100),
    (a) => (a.program.end += 100),
    (a) => (a.dock = { ship: 'titan', quantity: 99, eta: 1 }),
    (a) => (a.combat = { id: 'fake' }),
    (a) => (a.secret = 1),
  ]) {
    const q = structuredClone(p);
    edit(q.admiralty);
    assert.equal(restoreEmpire(q), null);
  }
});
test('economic forecast includes the exact naval allocation without issuing orders or mutating escrow', () => {
  const f = admiraltyFixture(),
    p = authorize(f);
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  const before = structuredClone(p),
    report = empireProduction(
      p,
      f.rows.filter((r) => r.owner === f.user),
      { rows: f.rows, user: f.user },
    );
  assert.deepEqual(p, before);
  assert.ok(report.megaprojects.cost.alloy >= NAVAL_PROGRAMS.guard.allocation.alloy);
  const result = advanceDueEmpire(p, 1000000, 1000000, { user: f.user, sectors: f.rows });
  for (const k of NAVAL_RESOURCES)
    assert.equal(result.profile.colony.stock[k] - p.colony.stock[k], report.net[k], k);
});
test('offline bounded catch-up equals sequential shifts, and a repeated read cannot replay budgets or production', () => {
  const f = admiraltyFixture();
  let p = seedFunds(authorize(f, 24), f.home, f.rows, f.user);
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  const start = 1000000,
    end = start + 11 * SHIFT_MS;
  const offline = advanceDueEmpire(p, start, end, { user: f.user, sectors: f.rows });
  let manual = p,
    rows = f.rows;
  for (let i = 0; i < 12; i++) {
    const t = advanceDueEmpire(manual, start + i * SHIFT_MS, start + i * SHIFT_MS, {
      user: f.user,
      sectors: rows,
    });
    manual = t.profile;
    rows = rows.map((r) => t.sectors.find((s) => s.id === r.id) ?? r);
  }
  assert.deepEqual(offline.profile, manual);
  assert.ok(restoreEmpire(offline.profile));
  const stable = advanceDueEmpire(offline.profile, offline.nextShiftAt, end, {
    user: f.user,
    sectors: rows,
  });
  assert.deepEqual(stable.profile, offline.profile);
  assert.equal(stable.shifts, 0);
  const part = advanceDueEmpire(p, start, end, { user: f.user, sectors: f.rows }, 2);
  assert.equal(part.shifts, 2);
  const resumed = advanceDueEmpire(part.profile, part.nextShiftAt, end, {
    user: f.user,
    sectors: f.rows.map((r) => part.sectors.find((s) => s.id === r.id) ?? r),
  });
  assert.deepEqual(resumed.profile, offline.profile);
});

test('all five skill axes have mechanical effects; pause/loss freezes dock and budget but not already paid battles', () => {
  const f = admiraltyFixture();
  let p = seedFunds(authorize(f), f.home, f.rows, f.user);
  p.megaprojects.sites[f.home].learned = MEGA_SKILLS.filter((n) => n.type === 'admiralty').map(
    (n) => n.id,
  );
  p.colony.cycle++;
  advanceAdmiraltyShift(p, f.rows, f.user, Date.now());
  assert.equal(p.admiralty.dock.ship, 'cruiser');
  assert.equal(p.admiralty.dock.quantity, 7);
  assert.equal(p.admiralty.dock.eta, 2);
  const before = structuredClone(p.admiralty.dock),
    treasury = structuredClone(p.admiralty.treasury);
  delete p.megaprojects.sites[f.home];
  p.colony.cycle++;
  advanceAdmiraltyShift(p, f.rows, f.user, Date.now() + SHIFT_MS);
  assert.deepEqual(p.admiralty.dock, before);
  assert.deepEqual(p.admiralty.treasury, treasury);
  assert.ok(restoreEmpire(p));
  const q = navalCommand(
    p,
    { op: 'admiraltyTransfer', sector: f.home, resource: 'credits', amount: 100, mode: 'withdraw' },
    f.rows,
  );
  assert.equal(q.admiralty.treasury.credits, treasury.credits - 100);
});

test('manual control cannot compete with an active automatic flotilla; stopping releases it without refunding paid orders', () => {
  const f = admiraltyFixture();
  let p = seedFunds(authorize(f), f.home, f.rows, f.user);
  p.colony.cycle++;
  advanceAdmiraltyShift(p, f.rows, f.user, 1000000);
  const id = p.admiralty.flotilla,
    dock = structuredClone(p.admiralty.dock),
    balance = structuredClone(p.admiralty.treasury);
  assert.throws(() => navalCommand(p, { op: 'flotillaDisband', id }, f.rows), /остановите/);
  p = navalCommand(p, { op: 'admiraltyStop' }, f.rows);
  assert.deepEqual(p.admiralty.dock, dock);
  assert.deepEqual(p.admiralty.treasury, balance);
  p = navalCommand(p, { op: 'flotillaDisband', id }, f.rows);
  assert.equal(p.operations.flotillas.length, 0);
  assert.ok(restoreEmpire(p));
});

test('automatic planning does not cross rival territory, reveal hidden pirates or mint a patrol when policy has not started', () => {
  const f = admiraltyFixture();
  let p = seedFunds(authorize(f), f.home, f.rows, f.user);
  advanceAdmiraltyShift(p, f.rows, f.user, 1000000);
  assert.equal(p.operations?.flotillas.length ?? 0, 0);
  p.colony.cycle++;
  p.operations = {
    ...freshOperations(),
    nextId: 2,
    flotillas: [
      {
        id: 1,
        name: 'Патруль',
        ships: { ...emptyManifest(), cruiser: 8 },
        location: f.home,
        formation: 'screen',
        commander: null,
      },
    ],
  };
  p.admiralty.flotilla = 1;
  f.rows[f.camp].owner = 'rival';
  f.rows[f.camp].version = 2;
  advanceAdmiraltyShift(p, f.rows, f.user, 1600000);
  const voyage = p.operations.flotillas[0].voyage;
  if (voyage)
    assert.ok(voyage.route.every((id) => !f.rows[id].owner || f.rows[id].owner === f.user));
  assert.equal(p.admiralty.combat, undefined);
});
