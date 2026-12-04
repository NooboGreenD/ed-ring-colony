import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { bundleFile } from './helpers/bundle.mjs';
import { pgliteClient } from './helpers/pgliteSupabase.mjs';
import { freshEmpire, SHIFT_MS, advanceDueEmpire, applyEmpire } from '../../src/lib/colonialGalaxy.ts';
const alice = 'aaaaaaaa-1111-4111-8111-111111111111',
  bob = 'bbbbbbbb-1111-4111-8111-111111111111';
const db = new PGlite();
await db.exec(
  `CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${alice}'),('${bob}');CREATE TABLE public.public_profiles(id uuid PRIMARY KEY,cmdr_name text);`,
);
for (const migration of [
  '20261202090000_colonial_game.sql',
  '20261203090000_colonial_galaxy.sql',
  '20261204090000_colonial_galaxy_expansion.sql',
])
  await db.exec(readFileSync('supabase/migrations/' + migration, 'utf8'));
const old = freshEmpire();
old.colony.stock.credits = 12345;
old.lastAdvanceAt = 1;
await db.query('SELECT colonial_game_commit($1,0,$2)', [alice, JSON.stringify(old)]);
const migrationAt = Date.now();
await db.exec(readFileSync('supabase/migrations/20261205090000_colonial_galaxy_auto_shifts.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261206090000_colonial_galaxy_worlds.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261208090000_colonial_dense_galaxy.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261209090000_colonial_world_palette.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261210090000_colonial_administration.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261211090000_colonial_expeditions.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261212090000_colonial_expansion_clock.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261213090000_colonial_administration_upgrades.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261214090000_colonial_router_ranks.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261215090000_colonial_exploration_relics.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261216090000_colonial_fleet_operations.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261218090000_colonial_admiralty.sql', 'utf8'));
const svc = pgliteClient({ db });
const clock = await import(await bundleFile({ entry: 'src/lib/colonialGalaxyClock.ts' }));
const now = () => Date.now();
const read = () => clock.clockAccount(svc, alice);
const tickAt = async (user, tick) =>
  db.query('UPDATE colonial_world_profiles SET next_shift_at=$2 WHERE user_id=$1', [
    user,
    new Date(tick).toISOString(),
  ]);
async function reset() {
  await db.exec(
    `TRUNCATE colonial_world_profiles CASCADE;INSERT INTO colonial_world_sectors(world_id,id) SELECT 1,generate_series(0,26109);UPDATE colonial_world_sectors SET owner=NULL,garrison=0,development=1,version=1,shield_until='epoch';UPDATE colonial_worlds SET revision=1;`,
  );
}
async function seed(user, p = freshEmpire()) {
  await db.query('INSERT INTO colonial_world_profiles(world_id,user_id,version,document) VALUES(1,$1,1,$2)', [
    user,
    JSON.stringify(p),
  ]);
}
async function directOrder(user, version, profile, sector = null) {
  return await svc.rpc('colonial_world_commit', {
    p_world_id: 1,
    p_user: user,
    p_expected: version,
    p_world: 1,
    p_document: profile,
    p_sector: sector,
    p_kind: sector ? 'attack' : null,
  });
}
test.after(() => db.close());

test('migration starts a new ten-minute period without retroactive debit or resetting profile data', async () => {
  const account = await read();
  assert.deepEqual(account.profile, old);
  assert.equal(account.version, 1);
  assert.ok(account.nextShiftAt >= migrationAt + SHIFT_MS);
  assert.ok(account.nextShiftAt < migrationAt + SHIFT_MS + 3000);
  assert.equal((await clock.settleEmpireClock(svc, alice)).shifts, 0);
});
test('reading does not enroll; explicit join creates a persistent database clock', async () => {
  await reset();
  assert.equal(await read(), null);
  const before = now();
  await svc.rpc('colonial_world_join', { p_user: alice, p_requested: 1, p_document: freshEmpire() });
  const account = await read();
  assert.equal(account.version, 1);
  assert.equal(account.profile.colony.cycle, 1);
  assert.ok(account.nextShiftAt >= before + SHIFT_MS);
  assert.equal((await read()).nextShiftAt, account.nextShiftAt);
});
test('offline worker processes income, construction and arrivals without a browser; concurrent runners do not duplicate shifts', async () => {
  await reset();
  const p = freshEmpire();
  p.tech.economy = 2;
  p.tech.logistics = 2;
  p.colony.construction = [{ site: 0, building: 'solar', eta: 1 }];
  p.colony.freight = [{ cargo: 'alloy', quantity: 10, eta: 1 }];
  await seed(alice, p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1,development=3 WHERE id=0', [alice]);
  const due = now() - 1000;
  await tickAt(alice, due);
  const result = await Promise.all([clock.runDueGalaxyShifts(svc), clock.runDueGalaxyShifts(svc)]);
  assert.equal(
    result.reduce((n, r) => n + r.shifts, 0),
    1,
  );
  assert.ok(result.every((r) => r.ok));
  const account = await read();
  assert.equal(account.profile.colony.cycle, 2);
  assert.equal(account.profile.colony.sites[0], 'solar');
  assert.equal(account.profile.colony.freight.length, 0);
  assert.equal(account.profile.colony.stock.alloy, p.colony.stock.alloy + 10);
  assert.equal(account.profile.colony.stock.ore, p.colony.stock.ore + 3);
  assert.equal(account.profile.lastAdvanceAt, due);
  assert.equal(account.nextShiftAt, due + SHIFT_MS);
  const expected = applyEmpire(
    p,
    { op: 'action', action: { type: 'advance' } },
    {
      user: alice,
      sectors: [{ id: 0, owner: alice, development: 3, garrison: 1, version: 1, shieldUntil: 0 }],
      now: due,
      training: true,
    },
  ).profile;
  assert.deepEqual(account.profile, expected);
  assert.equal((await clock.runDueGalaxyShifts(svc)).shifts, 0);
});
test('downtime catch-up is bounded but never drops due shifts or drifts the next deadline', async () => {
  await reset();
  await seed(alice);
  const at = now(),
    due = at - SHIFT_MS * 300;
  await tickAt(alice, due);
  const a = await clock.settleEmpireClock(svc, alice, at);
  assert.equal(a.shifts, 144);
  assert.equal(a.account.nextShiftAt, due + 144 * SHIFT_MS);
  const b = await clock.settleEmpireClock(svc, alice, at);
  assert.equal(b.shifts, 144);
  const c = await clock.settleEmpireClock(svc, alice, at);
  assert.equal(c.shifts, 13);
  assert.equal(c.account.profile.colony.cycle, 302);
  assert.equal(c.account.nextShiftAt, at + SHIFT_MS);
  assert.equal((await clock.settleEmpireClock(svc, alice, at)).shifts, 0);
});
test('world-CAS fences a stale clock calculation, and retries use the winning profile', async () => {
  await reset();
  await seed(alice);
  const due = now() - 1000;
  await tickAt(alice, due);
  const a = await read();
  const snap = await clock.galaxySnapshot(svc);
  const next = advanceDueEmpire(a.profile, due, now(), { user: alice, sectors: snap.sectors });
  await db.exec('UPDATE colonial_worlds SET revision=2');
  const result = await svc.rpc('colonial_world_clock_commit', {
    p_world_id: 1,
    p_user: alice,
    p_expected: a.version,
    p_world: 1,
    p_document: next.profile,
    p_expected_tick: new Date(due).toISOString(),
    p_next_tick: new Date(next.nextShiftAt).toISOString(),
  });
  assert.equal(result.data, null);
  assert.equal((await read()).profile.colony.cycle, 1);
  assert.equal((await clock.settleEmpireClock(svc, alice)).shifts, 1);
});
test('orders cannot change development or ownership before all due owner income is settled', async () => {
  await reset();
  await seed(alice);
  await seed(bob);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=0', [bob]);
  const due = now() - SHIFT_MS - 1000;
  await tickAt(bob, due);
  const a = await read(),
    capture = { id: 0, owner: alice, development: 1, garrison: 2, shieldUntil: 0, version: 2 };
  assert.equal((await directOrder(alice, a.version, a.profile, capture)).data, null);
  const b = await clock.settleEmpireClock(svc, bob);
  assert.equal(b.shifts, 2);
  assert.equal(b.account.profile.colony.stock.ore, 32);
  assert.equal((await directOrder(alice, a.version, a.profile, capture)).data, 2);
  const bobAfter = await clock.clockAccount(svc, bob);
  assert.equal(bobAfter.profile.colony.stock.ore, 32);
  await tickAt(bob, now() - 1000);
  await clock.settleEmpireClock(svc, bob);
  assert.equal((await clock.clockAccount(svc, bob)).profile.colony.stock.ore, 32, 'no post-capture yield');
});
test('due actors are fenced; invalid clock transitions and direct browser access cannot mutate profiles', async () => {
  await reset();
  await seed(alice);
  const due = now() - 1000;
  await tickAt(alice, due);
  const a = await read();
  assert.equal((await directOrder(alice, a.version, a.profile)).data, null);
  for (const next of [due, due + 1, due + SHIFT_MS * 145, now() + SHIFT_MS * 2]) {
    const result = await svc.rpc('colonial_world_clock_commit', {
      p_world_id: 1,
      p_user: alice,
      p_expected: a.version,
      p_world: 1,
      p_document: a.profile,
      p_expected_tick: new Date(due).toISOString(),
      p_next_tick: new Date(next).toISOString(),
    });
    assert.ok(result.error);
    assert.equal((await read()).version, a.version);
  }
  await db.exec('SET ROLE authenticated');
  await assert.rejects(
    db.query('SELECT colonial_world_clock_commit(1,$1,1,1,$2,now(),now())', [
      alice,
      JSON.stringify(a.profile),
    ]),
    /permission denied/,
  );
  await db.exec('RESET ROLE');
});
test('batch job reports failures without leaking profile documents or private IDs', async () => {
  await reset();
  await seed(alice);
  await tickAt(alice, now() - 1000);
  const bad = {
    ...svc,
    rpc(name, args) {
      if (name === 'colonial_world_clock_commit')
        return Promise.resolve({ data: null, error: { message: 'injected failure' } });
      return svc.rpc(name, args);
    },
  };
  const r = await clock.runDueGalaxyShifts(bad);
  assert.equal(r.ok, false);
  assert.equal(r.failed, 1);
  assert.ok(!JSON.stringify(r).includes(alice));
  assert.equal((await read()).profile.colony.cycle, 1);
});

test('cron endpoint requires the shared secret and supports authenticated scheduler POST without a user session', async () => {
  await reset();
  await seed(alice);
  await tickAt(alice, now() - 1000);
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'fixture-clock-cron-secret';
  globalThis.clockCronService = svc;
  try {
    const route = await import(
      await bundleFile({
        entry: 'src/app/api/cron/colonial-galaxy-shifts/route.ts',
        stubs: {
          'next/server': `export const NextResponse={json:(body,init={})=>({body,status:init.status??200,headers:init.headers??{}})};`,
          '@/lib/supabaseServer': `export const createServiceClient=()=>globalThis.clockCronService;`,
        },
      })
    );
    assert.equal(
      (await route.POST(new Request('https://game.test/api/cron/colonial-galaxy-shifts', { method: 'POST' })))
        .status,
      401,
    );
    assert.equal((await read()).profile.colony.cycle, 1);
    const response = await route.POST(
      new Request('https://game.test/api/cron/colonial-galaxy-shifts', {
        method: 'POST',
        headers: { authorization: 'Bearer fixture-clock-cron-secret' },
      }),
    );
    assert.equal(response.status, 200);
    assert.equal(response.body.shifts, 1);
    assert.equal((await read()).profile.colony.cycle, 2);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
    delete globalThis.clockCronService;
  }
});

test('offline scheduler persists automatic repairs and duplicate runs do not consume materials twice', async () => {
  await reset();
  const p = freshEmpire();
  p.colony.integrity = 20;
  p.colony.sites[0] = 'repairDock';
  p.colony.levels[0] = 2;
  p.colony.sites[1] = 'solar';
  await seed(alice, p);
  const due = now() - 1000;
  await tickAt(alice, due);
  const first = await clock.runDueGalaxyShifts(svc);
  assert.equal(first.shifts, 1);
  const result = await read();
  const expected = applyEmpire(
    p,
    { op: 'action', action: { type: 'advance' } },
    { user: alice, sectors: [], now: due, training: true },
  ).profile;
  assert.deepEqual(result.profile, expected);
  assert.equal(result.profile.colony.stock.parts, p.colony.stock.parts - 2);
  assert.match(result.profile.colony.journal[0].text, /Авторемонт/);
  assert.equal((await clock.runDueGalaxyShifts(svc)).shifts, 0);
  assert.deepEqual((await read()).profile, result.profile);
});

test('offline shipyard construction is persisted once and pauses while the yard is mothballed', async () => {
  await reset();
  const p = freshEmpire();
  p.colony.sites[0] = 'factory';
  p.fleet = {
    ships: { frigate: 0, cruiser: 0, carrier: 0, titan: 0 },
    queue: [{ ship: 'frigate', quantity: 2, eta: 2 }],
    commanders: [],
    assigned: null,
    reports: [],
  };
  await seed(alice, p);
  await tickAt(alice, now() - SHIFT_MS - 1000);
  const results = await Promise.all([clock.runDueGalaxyShifts(svc), clock.runDueGalaxyShifts(svc)]);
  assert.equal(
    results.reduce((n, r) => n + r.shifts, 0),
    2,
  );
  assert.equal((await read()).profile.fleet.ships.frigate, 2);
  assert.equal((await read()).profile.fleet.queue.length, 0);
  p.colony.enabled[0] = false;
  await db.query('UPDATE colonial_world_profiles SET document=$1', [JSON.stringify(p)]);
  await tickAt(alice, now() - SHIFT_MS - 1000);
  await clock.runDueGalaxyShifts(svc);
  assert.equal((await read()).profile.fleet.queue[0].eta, 2);
});

function administratorProfile() {
  const p = freshEmpire();
  p.tech.administration = 1;
  p.colony.sites[0] = 'dataCenter';
  p.colony.sites[1] = 'solar';
  p.colony.levels[1] = 2;
  p.colony.sites[2] = 'farm';
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  return p;
}
test('administrator offline infrastructure and debits commit once, including two upgrades to one sector in a batch', async () => {
  await reset();
  const p = administratorProfile();
  await seed(alice, p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0', [alice]);
  const at = now(),
    due = at - 11 * SHIFT_MS - 1000;
  await tickAt(alice, due);
  const old = await read(),
    snap = await clock.galaxySnapshot(svc);
  const expected = advanceDueEmpire(old.profile, due, at, { user: alice, sectors: snap.sectors });
  assert.equal(expected.sectors[0].development, 3);
  assert.equal(expected.sectors[0].version, 3);
  const settled = await Promise.all([
    clock.settleEmpireClock(svc, alice, at),
    clock.settleEmpireClock(svc, alice, at),
  ]);
  assert.equal(
    settled.reduce((n, r) => n + r.shifts, 0),
    12,
  );
  assert.deepEqual((await read()).profile, expected.profile);
  const after = await clock.galaxySnapshot(svc);
  assert.equal(after.sectors[0].development, 3);
  assert.equal(after.sectors[0].version, 3);
  assert.equal(after.revision, 2);
  assert.equal((await read()).version, old.version + 1);
  assert.equal(
    (await db.query("SELECT count(*)::int n FROM colonial_world_events WHERE kind='develop'")).rows[0].n,
    1,
  );
  const saved = await read();
  await clock.settleEmpireClock(svc, alice, at);
  assert.deepEqual(await read(), saved);
});
test('administrator clock rejects rival/duplicate/stale/forged sector transitions and rolls back profile and costs atomically', async () => {
  await reset();
  const p = administratorProfile();
  p.administrationProgress = 5;
  await seed(alice, p);
  await seed(bob);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0', [alice]);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=4', [bob]);
  const at = now(),
    due = at - 1000;
  await tickAt(alice, due);
  const account = await read(),
    snap = await clock.galaxySnapshot(svc);
  const expected = advanceDueEmpire(account.profile, due, at, { user: alice, sectors: snap.sectors });
  const row = expected.sectors[0];
  const args = {
    p_world_id: 1,
    p_user: alice,
    p_expected: account.version,
    p_world: snap.revision,
    p_document: expected.profile,
    p_expected_tick: new Date(due).toISOString(),
    p_next_tick: new Date(expected.nextShiftAt).toISOString(),
  };
  for (const sectors of [
    [{ ...row, id: 4 }],
    [row, row],
    [{ ...row, version: 999 }],
    [{ ...row, garrison: 5 }],
    [{ ...row, development: 1 }],
    [{ ...row, development: 3, version: 3 }],
    [{ ...row, shieldUntil: 1000 }],
  ]) {
    const result = await svc.rpc('colonial_world_clock_commit', { ...args, p_sectors: sectors });
    assert.ok(result.error);
    assert.deepEqual(await read(), account);
    assert.equal((await clock.galaxySnapshot(svc)).sectors[0].development, 1);
  }
  assert.equal((await db.query('SELECT count(*)::int n FROM colonial_world_events')).rows[0].n, 0);
  const ok = await svc.rpc('colonial_world_clock_commit', { ...args, p_sectors: expected.sectors });
  assert.equal(ok.error, null);
  assert.equal((await clock.galaxySnapshot(svc)).sectors[4].owner, bob);
});
test('automatic expansion and administration share one atomic catch-up, including a new claim upgraded later in the batch', async () => {
  await reset();
  const p = administratorProfile();
  p.tech.expansion = 1;
  p.expansionProgress = 5;
  p.administrationProgress = 5;
  await seed(alice, p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0', [alice]);
  const at = now(),
    due = at - 11 * SHIFT_MS - 1000;
  await tickAt(alice, due);
  const snap = await clock.galaxySnapshot(svc),
    account = await read();
  const expected = advanceDueEmpire(account.profile, due, at, { user: alice, sectors: snap.sectors });
  assert.ok(
    expected.sectors.some((s) => snap.sectors[s.id].owner === null && s.development === 2 && s.version === 3),
  );
  await clock.settleEmpireClock(svc, alice, at);
  assert.deepEqual((await read()).profile, expected.profile);
  const after = await clock.galaxySnapshot(svc);
  for (const row of expected.sectors) assert.deepEqual(after.sectors[row.id], row);
});

test('satellite fractional payout is persisted atomically with offline income and never paid twice by concurrent workers', async () => {
  await reset();
  const p = freshEmpire();
  p.colony.sites[0] = 'solar';
  p.colony.sites[1] = 'farm';
  p.colony.sites[9] = 'relay';
  p.colony.stock.supplies = 100;
  p.relayRemainder = { ore: 95 };
  await seed(alice, p);
  await seed(bob);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0', [alice]);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=4', [bob]);
  const at = now(),
    due = at - 1000;
  await tickAt(alice, due);
  const outcomes = await Promise.all([
    clock.settleEmpireClock(svc, alice, at),
    clock.settleEmpireClock(svc, alice, at),
  ]);
  assert.equal(
    outcomes.reduce((n, r) => n + r.shifts, 0),
    1,
  );
  const saved = await read();
  assert.equal(saved.profile.colony.stock.ore, p.colony.stock.ore + 2);
  assert.equal(saved.profile.relayRemainder.ore, 0);
  assert.equal(saved.version, 2);
  await clock.settleEmpireClock(svc, alice, at);
  assert.deepEqual(await read(), saved);
});

test('advanced production and coordinator skills settle offline atomically once across concurrent clock workers', async () => {
  await reset();
  const p = freshEmpire(1000);
  p.tech.extraction = 2;
  p.skills = { quartermaster: 1 };
  p.colony.sites[0] = 'solar';
  p.colony.sites[1] = 'mine';
  p.colony.levels[1] = 2;
  p.colony.stock.supplies = 100;
  await seed(alice, p);
  const at = now(),
    due = at - 3 * SHIFT_MS - 1000;
  await tickAt(alice, due);
  const snap = await clock.galaxySnapshot(svc),
    account = await read();
  const expected = advanceDueEmpire(account.profile, due, at, { user: alice, sectors: snap.sectors });
  const outcomes = await Promise.all([
    clock.settleEmpireClock(svc, alice, at),
    clock.settleEmpireClock(svc, alice, at),
  ]);
  assert.equal(
    outcomes.reduce((n, r) => n + r.shifts, 0),
    expected.shifts,
  );
  const saved = await read();
  assert.deepEqual(saved.profile, expected.profile);
  assert.equal(saved.version, 2);
  assert.deepEqual(saved.profile.skills, p.skills);
  await clock.settleEmpireClock(svc, alice, at);
  assert.deepEqual(await read(), saved);
});

test('civilian returns settle before the next economic tick exactly once across competing workers', async () => {
  await reset();
  const at = now(),
    sent = at - 300001;
  const p = applyEmpire(
    freshEmpire(),
    { op: 'expedition', mission: 'debris' },
    { user: alice, sectors: [], now: sent },
  ).profile;
  await seed(alice, p);
  const before = await read();
  const index = (
    await db.query('SELECT expedition_due_at FROM colonial_world_profiles WHERE user_id=$1', [alice])
  ).rows[0];
  assert.equal(index.expedition_due_at, sent + 300000);
  const [a, b] = await Promise.all([
    clock.settleEmpireClock(svc, alice, at),
    clock.settleEmpireClock(svc, alice, at),
  ]);
  assert.equal(a.shifts + b.shifts, 0);
  const saved = await read();
  assert.equal(saved.version, before.version + 1);
  assert.equal(saved.nextShiftAt, before.nextShiftAt);
  assert.equal(saved.profile.colony.cycle, p.colony.cycle);
  assert.equal(saved.profile.lastAdvanceAt, p.lastAdvanceAt);
  assert.equal(saved.profile.expeditions.active.length, 0);
  assert.equal(saved.profile.expeditions.reports.length, 1);
  assert.equal(saved.profile.colony.stock.credits, p.colony.stock.credits + 60);
  assert.equal(saved.profile.xp, p.xp + 5);
  assert.equal(
    (await db.query('SELECT expedition_due_at FROM colonial_world_profiles WHERE user_id=$1', [alice]))
      .rows[0].expedition_due_at,
    null,
  );
  await clock.runDueGalaxyShifts(svc, at);
  assert.deepEqual(await read(), saved);
});
test('scheduler discovers offline flight returns without a due shift, retries atomic errors and exposes no private result data', async () => {
  await reset();
  const at = now();
  const p = applyEmpire(
    freshEmpire(),
    { op: 'expedition', mission: 'debris' },
    { user: alice, sectors: [], now: at - 300001 },
  ).profile;
  await seed(alice, p);
  const before = await read();
  const bad = {
    ...svc,
    rpc(name, args) {
      return name === 'colonial_world_commit'
        ? Promise.resolve({ data: null, error: { message: 'injected arrival failure' } })
        : svc.rpc(name, args);
    },
  };
  const fail = await clock.runDueGalaxyShifts(bad, at);
  assert.equal(fail.failed, 1);
  assert.equal(fail.ok, false);
  assert.deepEqual(await read(), before);
  const good = await clock.runDueGalaxyShifts(svc, at);
  assert.equal(good.ok, true);
  assert.equal(good.processed, 1);
  assert.equal(good.shifts, 0);
  assert.ok(!JSON.stringify(good).includes(alice));
  assert.equal((await read()).profile.xp, p.xp + 5);
  const grants = (
    await db.query(
      "SELECT has_function_privilege('anon','public.colonial_world_due_profiles(timestamptz)','execute') anon,has_function_privilege('authenticated','public.colonial_world_due_profiles(timestamptz)','execute') member,has_function_privilege('service_role','public.colonial_world_due_profiles(timestamptz)','execute') service",
    )
  ).rows[0];
  assert.deepEqual(grants, { anon: false, member: false, service: true });
});
test('offline resource flights and economic catch-up commit together in timestamp order under CAS', async () => {
  await reset();
  const at = now();
  const p = applyEmpire(
    freshEmpire(),
    { op: 'expedition', mission: 'debris' },
    { user: alice, sectors: [], now: at - 4 * SHIFT_MS },
  ).profile;
  await seed(alice, p);
  const due = at - 3 * SHIFT_MS;
  await tickAt(alice, due);
  const snapshot = await clock.galaxySnapshot(svc),
    expected = advanceDueEmpire(p, due, at, { user: alice, sectors: snapshot.sectors });
  const results = await Promise.all([
    clock.settleEmpireClock(svc, alice, at),
    clock.settleEmpireClock(svc, alice, at),
  ]);
  assert.equal(
    results.reduce((n, r) => n + r.shifts, 0),
    expected.shifts,
  );
  assert.deepEqual((await read()).profile, expected.profile);
  assert.equal((await read()).version, 2);
});


test('researched founding infrastructure and cadence persist across full offline batches and concurrent runners', async () => {
  for (const [drive, fabrication] of [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 1],
    [5, 2],
  ]) {
    await reset();
    const p = administratorProfile();
    Object.assign(p.tech, {
      expansion: 1,
      expansionDrive: drive,
      colonyFabrication: fabrication,
      colonyLogistics: 3,
    });
    p.expansionProgress = 6;
    p.administrationProgress = 5;
    p.colony.stock = {
      credits: 100000,
      ore: 100000,
      alloy: 100000,
      parts: 100000,
      supplies: 100000,
      data: 100000,
    };
    await seed(alice, p);
    await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id<$2', [
      alice,
      drive === 3 ? 24 : 1,
    ]);
    const at = now(),
      due = at - 143 * SHIFT_MS - 1000;
    await tickAt(alice, due);
    const before = await read(),
      snap = await clock.galaxySnapshot(svc);
    const expected = advanceDueEmpire(before.profile, due, at, { user: alice, sectors: snap.sectors });
    assert.equal(expected.shifts, 144);
    if (drive === 3) assert.ok(expected.sectors.length > 48 && expected.sectors.length <= 72);
    await Promise.all([clock.settleEmpireClock(svc, alice, at), clock.settleEmpireClock(svc, alice, at)]);
    const after = await read();
    assert.deepEqual(after.profile, expected.profile);
    assert.equal(after.nextShiftAt, expected.nextShiftAt);
    const world = await clock.galaxySnapshot(svc);
    for (const changed of expected.sectors) assert.deepEqual(world.sectors[changed.id], changed);
    assert.equal((await clock.settleEmpireClock(svc, alice, at)).shifts, 0);
    assert.deepEqual(await read(), after);
  }
});
test('upgraded clock still refuses free development, forged research, version jumps and excessive claims atomically', async () => {
  await reset();
  const p = freshEmpire();
  Object.assign(p.tech, { expansion: 1, expansionDrive: 3, colonyFabrication: 1 });
  p.expansionProgress = 2;
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  await seed(alice, p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0', [alice]);
  const at = now(),
    due = at - 1000;
  await tickAt(alice, due);
  const before = await read(),
    snap = await clock.galaxySnapshot(svc);
  const next = advanceDueEmpire(before.profile, due, at, { user: alice, sectors: snap.sectors });
  const row = next.sectors[0];
  assert.equal(row.development, 2);
  const args = {
    p_world_id: 1,
    p_user: alice,
    p_expected: before.version,
    p_world: snap.revision,
    p_document: next.profile,
    p_expected_tick: new Date(due).toISOString(),
    p_next_tick: new Date(next.nextShiftAt).toISOString(),
    p_sectors: next.sectors,
  };
  for (const bad of [
    { p_sectors: [{ ...row, development: 3, version: row.version + 1 }] },
    { p_sectors: [{ ...row, version: row.version + 1 }] },
    { p_sectors: [row, row] },
    { p_sectors: [{ ...row, development: 1 }] },
    { p_document: { ...next.profile, tech: { ...next.profile.tech, colonyFabrication: 2 } } },
    { p_document: { ...next.profile, tech: { ...next.profile.tech, expansionDrive: 0 } } },
  ]) {
    const result = await svc.rpc('colonial_world_clock_commit', { ...args, ...bad });
    assert.ok(result.error);
    assert.deepEqual(await read(), before);
    assert.deepEqual(await clock.galaxySnapshot(svc), snap);
  }
  const noBudget = { ...args, p_expected_tick: new Date(due).toISOString() };
  await db.query(
    "UPDATE colonial_world_profiles SET document=jsonb_set(document,'{expansionProgress}','0') WHERE user_id=$1",
    [alice],
  );
  assert.ok((await svc.rpc('colonial_world_clock_commit', noBudget)).error);
});

test('districts and researched sector income commit through the existing SQL clock once under concurrent offline workers', async () => {
  await reset();
  const { GALACTIC_REGIONS, influenceIncome }=await import('../../src/lib/colonialSectors.ts');
  const { FRONTIER_RESEARCH, FRONTIER_SKILLS }=await import('../../src/lib/colonialFrontier.ts');
  const region=GALACTIC_REGIONS.find((s)=>s.systems.length>=10);
  const ids=region.systems.slice(0,Math.ceil(region.systems.length*.8));
  const p=freshEmpire(40000);
  p.colony.stock={credits:10000,ore:10000,alloy:10000,parts:10000,supplies:10000,data:10000};
  Object.keys(FRONTIER_RESEARCH).forEach((id)=>p.tech[id]=3);
  p.skills=Object.fromEntries(Object.keys(FRONTIER_SKILLS).map((id)=>[id,2]));
  p.outposts={[ids[0]]:{extraction:3,logistics:2,science:3,bastion:1}};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1,development=3 WHERE world_id=1 AND id=ANY($2::integer[])',[alice,ids]);
  const at=now(),due=at-143*SHIFT_MS-1000;
  await tickAt(alice,due);
  const snap=await clock.galaxySnapshot(svc),account=await read();
  assert.ok(influenceIncome(snap.sectors,alice).regions.includes(region.id));
  const expected=advanceDueEmpire(account.profile,due,at,{user:alice,sectors:snap.sectors});
  const results=await Promise.all([clock.settleEmpireClock(svc,alice,at),clock.settleEmpireClock(svc,alice,at)]);
  assert.equal(results.reduce((n,r)=>n+r.shifts,0),144);
  const after=await read();
  assert.deepEqual(after.profile,expected.profile);
  assert.equal(after.nextShiftAt,expected.nextShiftAt);
  assert.deepEqual((await clock.settleEmpireClock(svc,alice,at)).account,after);
  assert.deepEqual((await clock.galaxySnapshot(svc)).sectors,snap.sectors);
});

test('accelerated administrator atomically settles infrastructure, districts and home levels through SQL, once under races', async () => {
  await reset();
  const p=freshEmpire();
  Object.assign(p.tech,{administration:1,administrationSpeed:5,administrationBuilding:3});
  p.colony.sites[0]='dataCenter';p.colony.sites[1]='solar';p.colony.levels[1]=3;
  p.colony.sites[2]='farm';p.colony.levels[2]=3;
  p.colony.stock={credits:10000,ore:10000,alloy:10000,parts:10000,supplies:10000,data:10000};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0',[alice]);
  const at=now(),due=at-23*SHIFT_MS-1000;
  await tickAt(alice,due);
  const snap=await clock.galaxySnapshot(svc),account=await read();
  const expected=advanceDueEmpire(account.profile,due,at,{user:alice,sectors:snap.sectors});
  assert.ok(expected.profile.outposts[0]);
  assert.ok(expected.profile.colony.levels[1]>3);
  const results=await Promise.all([clock.settleEmpireClock(svc,alice,at),clock.settleEmpireClock(svc,alice,at)]);
  assert.equal(results.reduce((sum,r)=>sum+r.shifts,0),24);
  const after=await read();
  assert.deepEqual(after.profile,expected.profile);
  assert.deepEqual((await clock.settleEmpireClock(svc,alice,at)).account,after);
  assert.equal((await clock.galaxySnapshot(svc)).sectors[0].development,3);
});

test('administration SQL rejects research forgery, rival district work and a second rank in one shift atomically', async () => {
  await reset();
  const p=freshEmpire();Object.assign(p.tech,{administration:1,administrationSpeed:5,administrationBuilding:3});
  p.colony.sites[0]='dataCenter';p.colony.sites[1]='solar';p.colony.levels[1]=3;
  p.colony.stock={credits:10000,ore:1000,alloy:1000,parts:1000,supplies:1000,data:1000};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1,development=3 WHERE world_id=1 AND id=0',[alice]);
  const at=now(),due=at-1000;await tickAt(alice,due);
  const snap=await clock.galaxySnapshot(svc),account=await read();
  const expected=advanceDueEmpire(account.profile,due,at,{user:alice,sectors:snap.sectors});
  const args={p_world_id:1,p_user:alice,p_expected:account.version,p_world:snap.revision,p_document:expected.profile,
    p_expected_tick:new Date(due).toISOString(),p_next_tick:new Date(expected.nextShiftAt).toISOString(),p_sectors:expected.sectors};
  for (const mutate of [
    d=>d.tech.administrationSpeed=4,
    d=>d.tech.administrationBuilding=2,
    d=>d.outposts[0]={science:1,logistics:1},
    d=>d.outposts[1]={science:1},
    d=>d.colony.levels[1]=4,
  ]) {
    const document=structuredClone(expected.profile);mutate(document);
    assert.ok((await svc.rpc('colonial_world_clock_commit',{...args,p_document:document})).error);
    assert.deepEqual(await read(),account);
    assert.deepEqual(await clock.galaxySnapshot(svc),snap);
  }
  assert.equal((await svc.rpc('colonial_world_clock_commit',args)).error,null);
});

test('one-per-shift administration commits more than the old 72-row ceiling in a 144-shift catch-up', async () => {
  await reset();
  const p=freshEmpire();Object.assign(p.tech,{administration:1,administrationSpeed:5});
  p.colony.sites[0]='dataCenter';p.colony.sites[1]='solar';p.colony.levels[1]=3;
  p.colony.sites[2]='farm';p.colony.levels[2]=3;
  p.colony.stock={credits:90000,ore:10000,alloy:10000,parts:10000,supplies:10000,data:10000};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1,development=2 WHERE world_id=1 AND id<144',[alice]);
  const at=now(),due=at-143*SHIFT_MS-1000;await tickAt(alice,due);
  const snap=await clock.galaxySnapshot(svc),account=await read();
  const expected=advanceDueEmpire(account.profile,due,at,{user:alice,sectors:snap.sectors});
  assert.ok(expected.sectors.length>72 && expected.sectors.length<=144);
  const result=await clock.settleEmpireClock(svc,alice,at);
  assert.equal(result.shifts,144);
  assert.deepEqual(result.account.profile,expected.profile);
  const after=await clock.galaxySnapshot(svc);
  assert.equal(after.sectors.slice(0,144).filter(s=>s.development===3).length,expected.sectors.length);
  assert.equal((await clock.settleEmpireClock(svc,alice,at)).shifts,0);
});

test('router V and administrator V commit a combined 288-system catch-up, with one claim per shift and no replay', async () => {
  await reset();
  const p=freshEmpire(40000);
  Object.assign(p.tech,{expansion:1,expansionDrive:5,colonyFabrication:2,colonyLogistics:3,administration:1,administrationSpeed:5});
  p.skills={governor:3};
  p.colony.sites[0]='dataCenter';p.colony.sites[1]='solar';p.colony.levels[1]=5;
  p.colony.sites[3]='repairDock';p.colony.levels[3]=3;
  p.colony.sites[2]='farm';p.colony.levels[2]=3;
  p.colony.stock={credits:10000,ore:10000,alloy:10000,parts:10000,supplies:10000,data:10000};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1,development=2 WHERE world_id=1 AND id<144',[alice]);
  const at=now(),due=at-143*SHIFT_MS-1000;await tickAt(alice,due);
  const snap=await clock.galaxySnapshot(svc),account=await read();
  const expected=advanceDueEmpire(account.profile,due,at,{user:alice,sectors:snap.sectors});
  const claims=expected.sectors.filter(s=>snap.sectors[s.id].owner===null);
  assert.equal(claims.length,144);
  assert.equal(expected.sectors.length,288);
  const results=await Promise.all([clock.settleEmpireClock(svc,alice,at),clock.settleEmpireClock(svc,alice,at)]);
  assert.equal(results.reduce((n,r)=>n+r.shifts,0),144);
  const after=await read();assert.deepEqual(after.profile,expected.profile);
  const world=await clock.galaxySnapshot(svc);
  for (const row of expected.sectors) assert.deepEqual(world.sectors[row.id],row);
  assert.equal((await clock.settleEmpireClock(svc,alice,at)).shifts,0);
  assert.deepEqual(await read(),after);
});

test('router V SQL still rejects two automatic claims in one shift and clock-time rank forgery', async () => {
  await reset();
  const p=freshEmpire();Object.assign(p.tech,{expansion:1,expansionDrive:5});
  p.colony.stock={credits:10000,ore:1000,alloy:1000,parts:1000,supplies:1000,data:1000};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0',[alice]);
  const at=now(),due=at-1000;await tickAt(alice,due);
  const account=await read(),snap=await clock.galaxySnapshot(svc);
  const expected=advanceDueEmpire(account.profile,due,at,{user:alice,sectors:snap.sectors});
  assert.equal(expected.sectors.length,1);
  const first=expected.sectors[0];
  const id=snap.sectors.find(s=>s.id>10 && s.owner===null && s.id!==first.id).id;
  const second={...first,id,version:snap.sectors[id].version+1};
  const args={p_world_id:1,p_user:alice,p_expected:account.version,p_world:snap.revision,p_document:expected.profile,
    p_expected_tick:new Date(due).toISOString(),p_next_tick:new Date(expected.nextShiftAt).toISOString(),p_sectors:expected.sectors};
  for (const bad of [
    {p_sectors:[first,second]},
    {p_document:{...expected.profile,tech:{...expected.profile.tech,expansionDrive:6}}},
    {p_document:{...expected.profile,tech:{...expected.profile.tech,expansionDrive:4}}},
  ]) {
    assert.ok((await svc.rpc('colonial_world_clock_commit',{...args,...bad})).error);
    assert.deepEqual(await read(),account);
    assert.deepEqual(await clock.galaxySnapshot(svc),snap);
  }
  assert.equal((await svc.rpc('colonial_world_clock_commit',args)).error,null);
});

test('relic expiry commits neutral cooldown atomically, preserves legacy holdings and CAS prevents a double release', async()=>{
  await reset();
  const {freshExploration,RELIC_IDS}=await import('../../src/lib/colonialExploration.ts');
  const id=RELIC_IDS[0],legacy=RELIC_IDS[1],p=freshEmpire(),at=now(),due=at-1000;
  p.exploration=freshExploration();p.exploration.relicLeases=[{id,expiresAt:due}];
  await seed(alice,p);await tickAt(alice,due);
  await db.query("UPDATE colonial_world_sectors SET owner=$1,garrison=1,shield_until=to_timestamp($2::double precision/1000),version=2 WHERE world_id=1 AND id=$3",[alice,due,id]);
  await db.query("UPDATE colonial_world_sectors SET owner=$1,garrison=1,version=2 WHERE world_id=1 AND id=$2",[alice,legacy]);
  const results=await Promise.all([clock.settleEmpireClock(svc,alice,at),clock.settleEmpireClock(svc,alice,at)]);
  assert.equal(results.reduce((n,r)=>n+r.shifts,0),1);
  const snap=await clock.galaxySnapshot(svc),account=await read();
  assert.equal(snap.sectors[id].owner,null);assert.equal(snap.sectors[id].shieldUntil,due+144*SHIFT_MS);assert.equal(snap.sectors[id].version,3);
  assert.equal(snap.sectors[legacy].owner,alice);assert.equal(account.profile.exploration.relicLeases.length,0);
  assert.equal((await clock.settleEmpireClock(svc,alice,at)).shifts,0);assert.deepEqual(await clock.galaxySnapshot(svc),snap);
});

test('relic SQL rejects early expiry, forged cooldown, rival release and arbitrary ownership release',async()=>{
  await reset();
  const {freshExploration,RELIC_IDS}=await import('../../src/lib/colonialExploration.ts');
  const id=RELIC_IDS[0],p=freshEmpire(),at=now(),due=at-1000;
  p.exploration=freshExploration();p.exploration.relicLeases=[{id,expiresAt:due}];await seed(alice,p);await tickAt(alice,due);
  await db.query("UPDATE colonial_world_sectors SET owner=$1,garrison=1,shield_until=to_timestamp($2::double precision/1000),version=2 WHERE world_id=1 AND id=$3",[alice,due,id]);
  const account=await read(),snap=await clock.galaxySnapshot(svc),next=advanceDueEmpire(account.profile,due,at,{user:alice,sectors:snap.sectors});
  const args={p_world_id:1,p_user:alice,p_expected:account.version,p_world:snap.revision,p_document:next.profile,p_expected_tick:new Date(due).toISOString(),p_next_tick:new Date(next.nextShiftAt).toISOString(),p_sectors:next.sectors};
  for(const row of [{...next.sectors[0],shieldUntil:due},{...next.sectors[0],id:0},{...next.sectors[0],owner:bob}]){
    assert.ok((await svc.rpc('colonial_world_clock_commit',{...args,p_sectors:[row]})).error);assert.deepEqual(await read(),account);
  }
  await db.query("UPDATE colonial_world_sectors SET shield_until=shield_until+interval '10 minutes' WHERE world_id=1 AND id=$1",[id]);
  assert.ok((await svc.rpc('colonial_world_clock_commit',args)).error);
});

test('expansion wave SQL accepts researched fifteen-system burst once and rejects forged rank/work budget',async()=>{
 await reset();const p=freshEmpire();p.xp=10000;p.tech.expansion=1;p.skills={expansionBoom:5};p.expansionBoomProgress=5;for(const k in p.colony.stock)p.colony.stock[k]=50000;
 await seed(alice,p);await db.query('UPDATE colonial_world_sectors SET owner=$1 WHERE world_id=1 AND id>=4 AND id<3000 AND mod(id-4,50)=0',[alice]);const due=now()-100;await tickAt(alice,due);
 const account=await read(),snap=await clock.galaxySnapshot(svc),next=advanceDueEmpire(account.profile,due,now(),{user:alice,sectors:snap.sectors});assert.equal(next.sectors.length,15);
 const args={p_world_id:1,p_user:alice,p_expected:account.version,p_world:snap.revision,p_document:next.profile,p_expected_tick:new Date(due).toISOString(),p_next_tick:new Date(next.nextShiftAt).toISOString(),p_sectors:next.sectors};
 const forged=structuredClone(next.profile);forged.skills.expansionBoom=4;assert.ok((await svc.rpc('colonial_world_clock_commit',{...args,p_document:forged})).error);
 const result=await svc.rpc('colonial_world_clock_commit',args);assert.equal(result.error,null);assert.equal(result.data,2);assert.equal((await svc.rpc('colonial_world_clock_commit',args)).data,null);assert.equal((await read()).profile.expansionBoomProgress,0);
});

test('Admiralty clock: a paid offline patrol arrives, advances real rounds between shifts and clears only neutral pirates atomically', async () => {
  const {admiraltyFixture,navalCommand}=await import('./helpers/admiraltyFixture.mjs');
  const {freshOperations,emptyManifest}=await import('../../src/lib/colonialFlotillas.ts');
  const {restoreEmpire}=await import('../../src/lib/colonialGalaxy.ts');
  const {nextEvent}=await import('../../src/lib/colonialGame.ts');
  await reset();
  const f=admiraltyFixture(alice), start=Date.now()-300000;
  let p=navalCommand(f.p,{op:'admiraltyProgram',sector:f.home,level:'guard',cycles:6},f.rows,alice,start-1000);
  for(const resource of ['credits','alloy','parts','supplies'])p=navalCommand(p,{op:'admiraltyTransfer',sector:f.home,resource,amount:10000,mode:'deposit'},f.rows,alice,start-1000);
  p.operations={...freshOperations(),nextId:2,flotillas:[{id:1,name:'Патруль',ships:{...emptyManifest(),cruiser:8},location:f.home,formation:'screen',commander:null}]};
  p.admiralty.flotilla=1;
  while(nextEvent(p.colony).title!=='Спокойный сектор')p.colony.seed++;
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=5,development=3 WHERE world_id=1 AND id=ANY($2::integer[])',[alice,f.rows.filter(r=>r.owner===alice).map(r=>r.id)]);
  await tickAt(alice,start);
  let r=await clock.settleEmpireClock(svc,alice,start,1);
  assert.equal(r.shifts,1);assert.ok(r.account.profile.operations.flotillas[0].voyage);
  const arrival=r.account.profile.operations.flotillas[0].voyage.arrivesAt;
  const beforeCycle=r.account.profile.colony.cycle, beforeBudget=structuredClone(r.account.profile.admiralty.treasury);
  const due=await db.query('SELECT * FROM colonial_world_due_profiles($1)',[new Date(arrival).toISOString()]);
  assert.ok(due.rows.some(x=>x.user_id===alice));
  r=await clock.settleEmpireClock(svc,alice,arrival,1);
  assert.equal(r.shifts,0);assert.equal(r.account.profile.colony.cycle,beforeCycle);assert.equal(r.account.profile.operations.active.length,1);
  assert.equal(r.account.profile.admiralty.combat.duel.record.frames.length,0);assert.ok(restoreEmpire(r.account.profile));
  const nextRound=r.account.profile.admiralty.combat.nextAt;
  r=await clock.settleEmpireClock(svc,alice,nextRound,1);
  assert.equal(r.shifts,0);assert.ok(restoreEmpire(r.account.profile));
  r=await clock.settleEmpireClock(svc,alice,arrival+20000,1);
  assert.equal(r.shifts,0);assert.equal(r.account.profile.operations.active.length,0);assert.equal(r.account.profile.operations.history[0].result,'victory');
  assert.equal(r.account.profile.admiralty.treasury.alloy,beforeBudget.alloy);assert.equal(r.account.profile.admiralty.treasury.parts,beforeBudget.parts);
  assert.ok(r.account.profile.admiralty.treasury.credits<beforeBudget.credits);
  const target=(await db.query('SELECT owner,version,garrison FROM colonial_world_sectors WHERE world_id=1 AND id=$1',[f.camp])).rows[0];
  assert.equal(target.owner,null);assert.equal(target.version,2);assert.equal(target.garrison,0);
  const version=r.account.version, treasury=structuredClone(r.account.profile.admiralty.treasury);
  const repeat=await clock.settleEmpireClock(svc,alice,arrival+20000,1);
  assert.equal(repeat.account.version,version);assert.deepEqual(repeat.account.profile.admiralty.treasury,treasury);
  assert.ok(restoreEmpire(repeat.account.profile));
});

test('Admiralty SQL rejects a forged neutral clear and zero-shift production with no due naval event', async () => {
  await reset();const p=freshEmpire();await seed(alice,p);const a=await read();
  const snap=await clock.galaxySnapshot(svc,1);
  const result=await svc.rpc('colonial_world_clock_commit',{p_world_id:1,p_user:alice,p_expected:a.version,p_world:snap.revision,p_document:a.profile,p_expected_tick:new Date(a.nextShiftAt).toISOString(),p_next_tick:new Date(a.nextShiftAt).toISOString(),p_sectors:[]});
  assert.ok(result.error);
  const forged=structuredClone(a.profile);forged.lastAdvanceAt=a.nextShiftAt;
  const invalid=await svc.rpc('colonial_world_clock_commit',{p_world_id:1,p_user:alice,p_expected:a.version,p_world:snap.revision,p_document:forged,p_expected_tick:new Date(a.nextShiftAt).toISOString(),p_next_tick:new Date(a.nextShiftAt+SHIFT_MS).toISOString(),p_sectors:[{id:10,owner:null,garrison:0,development:1,shieldUntil:0,version:2}]});
  assert.ok(invalid.error);
  assert.equal((await read()).version,a.version);
});
