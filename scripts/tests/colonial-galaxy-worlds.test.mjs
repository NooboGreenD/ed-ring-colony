import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { bundleFile } from './helpers/bundle.mjs';
import { pgliteClient } from './helpers/pgliteSupabase.mjs';
import {
  GALAXY,
  GALAXY_SIZE,
  GALAXY_ROUTES,
  ARM_CROSSINGS,
  CORE_ID,
  GALAXY_NEIGHBORS,
  STARTER_IDS,
  SPECIAL_POINTS,
  SHIFT_MS,
  freshEmpire,
  restoreEmpire,
  normalizeEmpire,
  applyEmpire,
  advanceDueEmpire,
  sectorError,
  empireShiftBonus,
} from '../../src/lib/colonialGalaxy.ts';
const ids = Array.from(
  { length: 32 },
  (_, i) => `aaaaaaaa-1111-4111-8111-${String(i + 1).padStart(12, '0')}`,
);
const db = new PGlite();
await db.exec(
  `CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);CREATE TABLE public_profiles(id uuid PRIMARY KEY,cmdr_name text);`,
);
for (const id of ids) await db.query('INSERT INTO auth.users VALUES($1)', [id]);
for (const f of [
  '20261202090000_colonial_game.sql',
  '20261203090000_colonial_galaxy.sql',
  '20261204090000_colonial_galaxy_expansion.sql',
  '20261205090000_colonial_galaxy_auto_shifts.sql',
])
  await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'));
const legacy = freshEmpire(417, true);
delete legacy.tech.expansion;
legacy.colony.stock.credits = 12345;
for (let i = 0; i < 17; i++) {
  await db.query('SELECT colonial_game_commit($1,0,$2)', [ids[i], JSON.stringify(legacy)]);
  await db.query(
    "UPDATE colonial_galaxy_sectors SET owner=$1,development=3,garrison=4,version=9,shield_until='2030-01-01' WHERE id=$2",
    [ids[i], i],
  );
}
const before = (
  await db.query('SELECT user_id,document,version,next_shift_at FROM colonial_game_profiles ORDER BY user_id')
).rows;
await db.exec(readFileSync('supabase/migrations/20261206090000_colonial_galaxy_worlds.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261208090000_colonial_dense_galaxy.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261209090000_colonial_world_palette.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261210090000_colonial_administration.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261211090000_colonial_expeditions.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261212090000_colonial_expansion_clock.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261216090000_colonial_fleet_operations.sql', 'utf8'));
const svc = pgliteClient({ db });
const clock = await import(await bundleFile({ entry: 'src/lib/colonialGalaxyClock.ts' }));
test.after(() => db.close());
const rows = () =>
  GALAXY.map((s) => ({ id: s.id, owner: null, development: 1, garrison: 0, version: 1, shieldUntil: 0 }));
function rich() {
  const p = freshEmpire();
  p.colony.stock = { credits: 10000, ore: 10000, alloy: 10000, parts: 10000, supplies: 10000, data: 1000 };
  return p;
}
const ctx = (sectors, now = 1000000) => ({ sectors, now, user: ids[0] });
async function reset() {
  await db.exec(
    'TRUNCATE colonial_worlds RESTART IDENTITY CASCADE;INSERT INTO colonial_worlds DEFAULT VALUES;INSERT INTO colonial_world_sectors(world_id,id) SELECT 1,generate_series(0,26109);',
  );
}
async function join(user, world = 1, p = freshEmpire()) {
  const r = await svc.rpc('colonial_world_join', { p_user: user, p_requested: world, p_document: p });
  assert.equal(r.error, null, JSON.stringify(r.error));
  return r.data;
}

test('cutover partitions more than 15 legacy profiles without resetting any profile, clock or occupied sector', async () => {
  const worlds = (
    await db.query(
      'SELECT world_id,count(*)::int n FROM colonial_world_profiles GROUP BY world_id ORDER BY world_id',
    )
  ).rows;
  assert.deepEqual(worlds, [
    { world_id: 1, n: 15 },
    { world_id: 2, n: 2 },
  ]);
  const after = (
    await db.query(
      'SELECT user_id,document,version,next_shift_at FROM colonial_world_profiles ORDER BY user_id',
    )
  ).rows;
  assert.deepEqual(after, before);
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM colonial_world_sectors')).rows[0].n,
    2 * GALAXY_SIZE,
  );
  for (let i = 0; i < 17; i++) {
    const occupied = (
      await db.query(
        'SELECT world_id,id,development,garrison,version,shield_until FROM colonial_world_sectors WHERE owner=$1',
        [ids[i]],
      )
    ).rows;
    assert.equal(occupied.length, 1);
    assert.equal(occupied[0].id, i);
    assert.equal(occupied[0].world_id, i < 15 ? 1 : 2);
    assert.equal(occupied[0].version, 9);
    assert.equal(occupied[0].development, 3);
    assert.equal(occupied[0].garrison, 4);
  }
  const restored = normalizeEmpire(after[0].document);
  assert.equal(restored.tech.expansion, 0);
  assert.equal(restored.colony.stock.credits, 12345);
  await db.exec('SET ROLE service_role');
  try {
    await assert.rejects(db.query('UPDATE colonial_game_profiles SET version=99'), /permission denied/);
    await assert.rejects(
      db.query('SELECT colonial_game_commit($1,1,$2)', [ids[0], JSON.stringify(freshEmpire())]),
      /permission denied/,
    );
  } finally {
    await db.exec('RESET ROLE');
  }
});

test('spiral graph has real arm gaps, only 20 outer corridors, a shared core, and distributed protected starts', () => {
  const crossings = GALAXY_ROUTES.filter(([a, b]) => GALAXY[a].arm !== GALAXY[b].arm);
  assert.equal(ARM_CROSSINGS.length, 20);
  assert.equal(crossings.length, 29);
  assert.ok(STARTER_IDS.length >= 15);
  assert.ok(STARTER_IDS.some((id) => Math.hypot(GALAXY[id].x, GALAXY[id].y) < 700));
  assert.ok(GALAXY_NEIGHBORS.every((ns, id) => ns.length <= (id === CORE_ID ? 10 : 6)));
  const p = rich(),
    sectors = rows();
  sectors[0].owner = ids[0];
  assert.match(
    sectorError(p, { op: 'sector', sector: 1, mode: 'claim', strength: 1 }, sectors, ids[0], 1000000),
    /маршрута/,
  );
  const adjacentStarter = STARTER_IDS.find((id) => id !== 0);
  assert.match(
    sectorError(
      p,
      { op: 'sector', sector: adjacentStarter, mode: 'claim', strength: 1 },
      sectors,
      ids[0],
      1000000,
    ),
    /маяк|маршрута/,
  );
});

test('research unlocks at eight holdings, survives losing one, and removes the territory cap', () => {
  const p = rich(),
    sectors = rows();
  for (let i = 0; i < 7; i++) sectors[i].owner = ids[0];
  assert.throws(() => applyEmpire(p, { op: 'research', tech: 'expansion' }, ctx(sectors)), /8 владений/);
  sectors[7].owner = ids[0];
  const unlocked = applyEmpire(p, { op: 'visibility', visible: true }, ctx(sectors)).profile;
  assert.equal(unlocked.expansionUnlocked, true);
  sectors[7].owner = null;
  const researched = applyEmpire(unlocked, { op: 'research', tech: 'expansion' }, ctx(sectors)).profile;
  assert.equal(researched.tech.expansion, 1);
  assert.equal(researched.colony.stock.credits, 9920);
  assert.equal(researched.colony.stock.data, 980);
  sectors[7].owner = ids[0];
  const target = GALAXY_NEIGHBORS[4].find((id) => !sectors[id].owner && !GALAXY[id].gateway);
  assert.equal(
    sectorError(
      researched,
      { op: 'sector', sector: target, mode: 'claim', strength: 1 },
      sectors,
      ids[0],
      1000000,
    ),
    null,
  );
  const legacyProfile = freshEmpire();
  delete legacyProfile.tech.expansion;
  assert.equal(restoreEmpire(legacyProfile).tech.expansion, 0);
  assert.equal(restoreEmpire({ ...p, expansionProgress: 7 }), null);
});

test('automatic expansion claims exactly one paid eligible neighbor every six shifts; no research or pause means no claims', () => {
  const p = rich();
  p.tech.expansion = 1;
  const sectors = rows();
  sectors[0].owner = ids[0];
  sectors[0].garrison = 1;
  const five = advanceDueEmpire(p, 1000000, 1000000 + 4 * SHIFT_MS, ctx(sectors));
  assert.equal(five.sectors.length, 0);
  const six = advanceDueEmpire(five.profile, five.nextShiftAt, five.nextShiftAt, ctx(sectors));
  assert.equal(six.sectors.length, 1);
  const target = six.sectors[0];
  assert.ok(GALAXY_NEIGHBORS[0].includes(target.id));
  assert.ok(!GALAXY[target.id].gateway);
  assert.equal(target.owner, ids[0]);
  assert.equal(six.profile.expansionProgress, 0);
  const baseline = advanceDueEmpire(
    { ...p, expansionPaused: true },
    1000000,
    1000000 + 5 * SHIFT_MS,
    ctx(sectors),
  );
  assert.equal(baseline.sectors.length, 0);
  assert.equal(baseline.profile.colony.stock.credits - six.profile.colony.stock.credits, 120);
  assert.equal(baseline.profile.colony.stock.alloy - six.profile.colony.stock.alloy, 30);
  assert.equal(baseline.profile.colony.stock.parts - six.profile.colony.stock.parts, 12);
  assert.equal(
    advanceDueEmpire(
      { ...p, tech: { ...p.tech, expansion: 0 } },
      1000000,
      1000000 + 5 * SHIFT_MS,
      ctx(sectors),
    ).sectors.length,
    0,
  );
  assert.equal(sectors[target.id].owner, null, 'pure calculation never mutates the snapshot');
});

test('contested neutral neighbors are not auto-claimed but remain available to manual connected conquest', () => {
  const p = rich();
  p.tech.expansion = 1;
  p.expansionProgress = 6;
  const sectors = rows();
  sectors[0].owner = ids[0];
  const candidate = GALAXY_NEIGHBORS[0].find((id) => !GALAXY[id].gateway);
  const rival = GALAXY_NEIGHBORS[candidate].find((id) => id !== 0);
  sectors[rival].owner = ids[1];
  const auto = advanceDueEmpire(p, 1000000, 1000000, ctx(sectors));
  assert.ok(auto.sectors.every((s) => s.id !== candidate));
  if (!auto.sectors.length) assert.equal(auto.profile.expansionProgress, 6);
  assert.equal(
    applyEmpire(p, { op: 'sector', sector: candidate, mode: 'claim', strength: 1 }, ctx(sectors)).sector
      .owner,
    ids[0],
  );
  const poor = rich();
  poor.tech.expansion = 1;
  poor.expansionProgress = 6;
  poor.colony.stock.parts = 0;
  sectors[rival].owner = null;
  assert.equal(advanceDueEmpire(poor, 1000000, 1000000, ctx(sectors)).sectors.length, 0);
});

test('special-site boost belongs only to the current owner and applies to actual income', () => {
  for (const key of Object.keys(SPECIAL_POINTS)) {
    const point = SPECIAL_POINTS[key],
      s = GALAXY.find((s) => s.special === key),
      p = freshEmpire();
    const sectors = rows();
    sectors[s.id].owner = ids[0];
    const bonus = empireShiftBonus(p, [sectors[s.id]]),
      base = empireShiftBonus(p, []);
    assert.equal(
      bonus[point.resource] - base[point.resource],
      point.amount + (s.resource === point.resource ? s.richness : 0),
    );
    const actual = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      { ...ctx(sectors), training: true },
    ).profile;
    sectors[s.id].owner = ids[1];
    const lost = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      { ...ctx(sectors), training: true },
    ).profile;
    assert.equal(
      actual.colony.stock[point.resource] - lost.colony.stock[point.resource],
      bonus[point.resource],
    );
  }
});

test('concurrent joins cap every world at 15, allocate real mirrors, and repeated enrollment is idempotent', async () => {
  await reset();
  const allocated = await Promise.all(ids.map((id) => join(id)));
  assert.deepEqual(allocated.slice(0, 15), Array(15).fill(1));
  assert.deepEqual(allocated.slice(15, 30), Array(15).fill(2));
  assert.deepEqual(allocated.slice(30), [3, 3]);
  for (let w = 1; w <= 3; w++) assert.equal((await clock.galaxySnapshot(svc, w)).sectors.length, GALAXY_SIZE);
  const before = await clock.clockAccount(svc, ids[0], 1);
  assert.equal(await join(ids[0], 1, rich()), 1);
  assert.deepEqual(await clock.clockAccount(svc, ids[0], 1), before);
  assert.equal(await join(ids[0], 3), 3);
  assert.notDeepEqual((await clock.clockAccount(svc, ids[0], 3)).nextShiftAt, before.nextShiftAt);
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM colonial_world_profiles WHERE user_id=$1', [ids[0]])).rows[0]
      .n,
    2,
  );
  assert.equal(await join(ids[0], 0), 3);
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM colonial_worlds')).rows[0].n,
    3,
    'no empty-mirror manufacturing',
  );
});

test('profiles, clocks, owned-sector changes and revision fences are strictly world-scoped', async () => {
  const p = await clock.clockAccount(svc, ids[0], 1),
    other = await clock.clockAccount(svc, ids[0], 3),
    snap = await clock.galaxySnapshot(svc, 1);
  const next = applyEmpire(
    p.profile,
    { op: 'sector', sector: 0, mode: 'claim', strength: 1 },
    { ...ctx(snap.sectors), now: Date.now() },
  );
  const changed = await svc.rpc('colonial_world_commit', {
    p_world_id: 1,
    p_user: ids[0],
    p_expected: p.version,
    p_world: snap.revision,
    p_document: next.profile,
    p_sector: next.sector,
    p_kind: 'claim',
  });
  assert.equal(changed.error, null);
  assert.equal(changed.data, 2);
  assert.equal((await clock.galaxySnapshot(svc, 3)).sectors[0].owner, null);
  assert.deepEqual(await clock.clockAccount(svc, ids[0], 3), other);
  assert.equal((await clock.galaxySnapshot(svc, 1)).sectors[0].owner, ids[0]);
  assert.equal(await clock.clockAccount(svc, ids[1], 3), null);
});

test('offline auto-claim and its debit commit once atomically; broken sector CAS rolls back the entire clock', async () => {
  await reset();
  const p = rich();
  p.tech.expansion = 1;
  p.expansionProgress = 5;
  await join(ids[0], 1, p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0', [ids[0]]);
  const due = Date.now() - 1000;
  await db.query('UPDATE colonial_world_profiles SET next_shift_at=$1', [new Date(due).toISOString()]);
  const account = await clock.clockAccount(svc, ids[0], 1),
    snap = await clock.galaxySnapshot(svc, 1);
  const expected = advanceDueEmpire(account.profile, due, Date.now(), ctx(snap.sectors));
  assert.equal(expected.sectors.length, 1);
  const args = {
    p_world_id: 1,
    p_user: ids[0],
    p_expected: account.version,
    p_world: snap.revision,
    p_document: expected.profile,
    p_expected_tick: new Date(due).toISOString(),
    p_next_tick: new Date(expected.nextShiftAt).toISOString(),
    p_sectors: expected.sectors,
  };
  const broken = await svc.rpc('colonial_world_clock_commit', {
    ...args,
    p_sectors: [{ ...expected.sectors[0], version: 999 }],
  });
  assert.ok(broken.error);
  assert.deepEqual(await clock.clockAccount(svc, ids[0], 1), account);
  const result = await Promise.all([
    clock.settleEmpireClock(svc, ids[0]),
    clock.settleEmpireClock(svc, ids[0]),
  ]);
  assert.equal(
    result.reduce((n, r) => n + r.shifts, 0),
    1,
  );
  assert.deepEqual((await clock.clockAccount(svc, ids[0], 1)).profile, expected.profile);
  assert.equal((await clock.galaxySnapshot(svc, 1)).revision, 2);
  assert.equal((await db.query('SELECT count(*)::int n FROM colonial_world_events')).rows[0].n, 1);
  assert.equal((await svc.rpc('colonial_world_clock_commit', args)).data, null);
});

test('colonies never count as players or consume palette slots: one pilot can own thousands and 14 more still join', async () => {
  await reset();
  await join(ids[0]);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id<2000', [
    ids[0],
  ]);
  const list = async () => (await db.query('SELECT * FROM colonial_world_list(NULL) WHERE id=1')).rows[0];
  assert.equal(Number((await list()).players), 1);
  assert.equal(Number((await list()).occupied), 2000);
  const slot = Number(
    (
      await db.query('SELECT palette_slot FROM colonial_world_profiles WHERE user_id=$1 AND world_id=1', [
        ids[0],
      ])
    ).rows[0].palette_slot,
  );
  for (let i = 1; i < 15; i++) assert.equal(await join(ids[i]), 1);
  assert.equal(Number((await list()).players), 15);
  const colors = (
    await db.query('SELECT palette_slot FROM colonial_world_profiles WHERE world_id=1')
  ).rows.map((r) => r.palette_slot);
  assert.equal(new Set(colors).size, 15);
  assert.equal(await join(ids[15]), 2);
  assert.equal(Number((await list()).occupied), 2000);
  assert.equal(
    Number(
      (
        await db.query('SELECT palette_slot FROM colonial_world_profiles WHERE user_id=$1 AND world_id=1', [
          ids[0],
        ])
      ).rows[0].palette_slot,
    ),
    slot,
  );
  await db.query('UPDATE colonial_world_sectors SET owner=NULL WHERE world_id=1');
  assert.equal(Number((await list()).players), 15);
  assert.equal(Number((await list()).occupied), 0);
});

test('civilian flights, rewards and dispatch capacity are isolated between mirrors of the same player', async () => {
  await reset();
  const at = Date.now();
  const flight = applyEmpire(
    freshEmpire(),
    { op: 'expedition', mission: 'debris' },
    { user: ids[0], sectors: [], now: at - 300001 },
  ).profile;
  assert.equal(await join(ids[0], 1, flight), 1);
  // The second mirror already exists (normally created by world overflow).
  await db.exec(
    'INSERT INTO colonial_worlds DEFAULT VALUES;INSERT INTO colonial_world_sectors(world_id,id) SELECT 2,generate_series(0,26109);',
  );
  assert.equal(await join(ids[0], 2, freshEmpire()), 2);
  const untouched = await clock.clockAccount(svc, ids[0], 2);
  const before = await clock.clockAccount(svc, ids[0], 1);
  const result = await clock.runDueGalaxyShifts(svc, at);
  assert.equal(result.ok, true);
  assert.equal(result.processed, 1);
  const arrived = await clock.clockAccount(svc, ids[0], 1);
  assert.equal(arrived.profile.colony.stock.credits, before.profile.colony.stock.credits + 60);
  assert.equal(arrived.profile.expeditions.active.length, 0);
  assert.deepEqual(await clock.clockAccount(svc, ids[0], 2), untouched);
  assert.equal(untouched.profile.expeditions, undefined);
});
