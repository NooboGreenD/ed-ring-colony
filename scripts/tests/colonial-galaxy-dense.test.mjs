import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GALAXY,
  GALAXY_SIZE,
  GALAXY_ARMS,
  GALAXY_NEIGHBORS,
  systemName,
} from '../../src/lib/colonialGalaxyMap.ts';
import { ARM_PATHS, flatDetails, DETAIL_LIMIT, localRoutePath } from '../../src/lib/colonialGalaxyRender.ts';
import { expandGalaxyView } from '../../src/lib/colonialGalaxyView.ts';
import { freshEmpire, applyEmpire } from '../../src/lib/colonialGalaxy.ts';
test('ten densely populated curved arms, finite positions and bounded render detail', () => {
  assert.equal(GALAXY_SIZE, 26110);
  assert.equal(GALAXY_ARMS, 10);
  for (let arm = 0; arm < 10; arm++) assert.ok(GALAXY.filter((s) => s.arm === arm).length >= 2600);
  assert.equal(ARM_PATHS.length, 10);
  for (const id of [0, 2610, 26109]) {
    for (const zoom of [1, 4, 16, 64]) {
      const details = flatDetails(id, [], { x: GALAXY[id].x, y: GALAXY[id].y }, zoom);
      assert.ok(details.length <= DETAIL_LIMIT);
      assert.ok(details.includes(id));
      assert.ok(GALAXY_NEIGHBORS[id].every((n) => details.includes(n)));
      assert.ok((localRoutePath(id, details, zoom).match(/M/g) ?? []).length < 2510);
    }
  }
  const localLengths = GALAXY_NEIGHBORS[0].map((id) =>
    Math.hypot(GALAXY[id].x - GALAXY[0].x, GALAXY[id].y - GALAXY[0].y),
  );
  assert.ok(
    localLengths.every((d) => d < 100),
    'starting expansion is visually nearby',
  );
});
test('compact view expansion retains mutations and never fabricates owned sectors', () => {
  const changed = {
    id: 26109,
    relation: 'neutral',
    color: 6,
    garrison: 0,
    development: 0,
    shieldUntil: 0,
    version: 9,
  };
  const view = expandGalaxyView({
    size: 26110,
    sectors: [changed],
    revision: 2,
    serverTime: 0,
    events: [],
    leaderboard: [],
  });
  assert.equal(view.sectors.length, 26110);
  assert.deepEqual(view.sectors[26109], changed);
  assert.ok(view.sectors.every((s) => s.relation === 'neutral'));
  assert.equal(view.sectors[0].version, 1);
  assert.throws(() => expandGalaxyView({ ...view, sectors: [], size: 2611 }));
  assert.equal(systemName(61, { 61: 'Catalog star' }), 'Catalog star');
  assert.equal(systemName(0, {}), 'Сол');
});
test('abandon does not require resources, ignores expedition cooldown, rejects rivals and invalid strengths', () => {
  const p = freshEmpire();
  p.expeditionReadyAt = 999999999;
  p.colony.stock.credits = 0;
  const rows = GALAXY.map((s) => ({
    id: s.id,
    owner: s.id === 0 ? 'alice' : null,
    garrison: 5,
    development: 3,
    shieldUntil: 123,
    version: 7,
  }));
  const command = { op: 'sector', mode: 'abandon', sector: 0, strength: 1 };
  const result = applyEmpire(p, command, { user: 'alice', sectors: rows, now: 1000 });
  assert.equal(result.sector.owner, null);
  assert.equal(result.sector.development, 1);
  assert.equal(result.sector.garrison, 0);
  assert.equal(result.sector.shieldUntil, 0);
  assert.equal(result.sector.version, 8);
  assert.deepEqual(result.profile.colony.stock, p.colony.stock);
  assert.equal(result.profile.expeditionReadyAt, p.expeditionReadyAt);
  assert.equal(result.profile.expansionPaused, true);
  assert.equal(rows[0].owner, 'alice');
  assert.throws(() => applyEmpire(p, command, { user: 'bob', sectors: rows, now: 1000 }), /своего/);
  assert.throws(
    () => applyEmpire(p, { ...command, strength: 2 }, { user: 'alice', sectors: rows, now: 1000 }),
    /равна 1/,
  );
});

test('forward migration preserves every old sector/profile/clock, seeds new IDs and freezes catalogue names', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { readFileSync } = await import('node:fs');
  const db = new PGlite();
  try {
    await db.exec(
      `CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);CREATE TABLE public_profiles(id uuid PRIMARY KEY,cmdr_name text);INSERT INTO auth.users VALUES('aaaaaaaa-1111-4111-8111-111111111111');CREATE TABLE galaxy_systems(id bigint PRIMARY KEY,name text);INSERT INTO galaxy_systems VALUES(8,'Catalog A'),(9,'Catalog B');`,
    );
    for (const f of [
      '20261202090000_colonial_game',
      '20261203090000_colonial_galaxy',
      '20261204090000_colonial_galaxy_expansion',
      '20261205090000_colonial_galaxy_auto_shifts',
      '20261206090000_colonial_galaxy_worlds',
      '20261207090000_colonial_fleet_battles',
    ])
      await db.exec(readFileSync(`supabase/migrations/${f}.sql`, 'utf8'));
    await db.query('SELECT colonial_world_join($1,1,$2)', [
      'aaaaaaaa-1111-4111-8111-111111111111',
      JSON.stringify(freshEmpire()),
    ]);
    await db.exec(
      "UPDATE colonial_world_sectors SET owner='aaaaaaaa-1111-4111-8111-111111111111',garrison=4,development=3,version=10,shield_until='2030-01-01' WHERE id=2610",
    );
    const before = (await db.query('SELECT * FROM colonial_world_sectors ORDER BY id')).rows;
    const profiles = (await db.query('SELECT * FROM colonial_world_profiles')).rows;
    const revision = (await db.query('SELECT revision FROM colonial_worlds WHERE id=1')).rows[0].revision;
    await db.exec(readFileSync('supabase/migrations/20261208090000_colonial_dense_galaxy.sql', 'utf8'));
    assert.deepEqual(
      (await db.query('SELECT * FROM colonial_world_sectors WHERE id<2611 ORDER BY id')).rows,
      before,
    );
    assert.deepEqual((await db.query('SELECT * FROM colonial_world_profiles')).rows, profiles);
    assert.equal((await db.query('SELECT count(*)::int n FROM colonial_world_sectors')).rows[0].n, 26110);
    assert.equal(
      Number((await db.query('SELECT revision FROM colonial_worlds WHERE id=1')).rows[0].revision),
      Number(revision) + 1,
    );
    assert.deepEqual((await db.query('SELECT colonial_system_name_snapshot() names')).rows[0].names, {
      61: 'Catalog A',
      62: 'Catalog B',
    });
    await db.exec("UPDATE galaxy_systems SET name='Renamed';SELECT colonial_refresh_system_names()");
    assert.equal(
      (await db.query('SELECT colonial_system_name_snapshot() names')).rows[0].names['61'],
      'Catalog A',
    );
    await db.exec('SET ROLE anon');
    await assert.rejects(db.query('SELECT * FROM colonial_system_names'), /permission/);
    await assert.rejects(db.query('SELECT colonial_refresh_system_names()'), /permission/);
    await db.exec('RESET ROLE');
  } finally {
    await db.close();
  }
});

test('public name endpoint exposes only the names RPC and degrades to retryable 503', async () => {
  const { bundleFile } = await import('./helpers/bundle.mjs');
  const calls = [];
  globalThis.denseNamesService = {
    rpc: async (name) => {
      calls.push(name);
      return { data: { 61: 'Catalogue' }, error: null };
    },
  };
  const api = await import(
    await bundleFile({
      entry: 'src/app/api/colonial-galaxy/names/route.ts',
      stubs: {
        'next/server': `export const NextResponse={json:(body,init={})=>({body,status:init.status??200,headers:init.headers??{}})};`,
        '@/lib/supabaseServer': `export const createServiceClient=()=>globalThis.denseNamesService;`,
      },
    })
  );
  try {
    const response = await api.GET();
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { names: { 61: 'Catalogue' } });
    assert.deepEqual(calls, ['colonial_system_name_snapshot']);
    assert.match(response.headers['Cache-Control'], /public/);
    globalThis.denseNamesService = { rpc: async () => ({ data: null, error: Error('missing migration') }) };
    const failed = await api.GET();
    assert.equal(failed.status, 503);
    assert.deepEqual(failed.body.names, {});
    assert.equal(failed.headers['Cache-Control'], 'no-store');
  } finally {
    delete globalThis.denseNamesService;
  }
});
