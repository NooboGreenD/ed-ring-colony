import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { bundleFile } from './helpers/bundle.mjs';
import { pgliteClient } from './helpers/pgliteSupabase.mjs';
import { freshEmpire, restoreEmpire, GALAXY, SHIFT_MS } from '../../src/lib/colonialGalaxy.ts';

const repair = '20261217090000_colonial_world_profile_size.sql';
const user = 'aaaaaaaa-1111-4111-8111-111111111111';
const db = new PGlite();
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
  INSERT INTO auth.users VALUES('${user}');
  CREATE TABLE public.public_profiles(id uuid PRIMARY KEY,cmdr_name text);`);
for (const file of readdirSync('supabase/migrations')
  .filter((f) => /^202612\d+_colonial_/.test(f) && f < repair)
  .sort()) {
  await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
}
const svc = pgliteClient({ db });
globalThis.profileSizeService = svc;
const api = await import(
  await bundleFile({
    entry: 'src/app/api/colonial-galaxy/route.ts',
    stubs: {
      'next/server': `export const NextResponse={json:(body,init={})=>({body,status:init.status??200,headers:init.headers??{}})};`,
      '@/lib/requestUser': `export async function authFromRequest(){return {user:{id:'${user}'}};}`,
      '@/lib/supabaseServer': `export const createServiceClient=()=>globalThis.profileSizeService;`,
      '@/lib/rateLimit': `export const checkRateLimit=()=>true;`,
    },
  })
);
const clock = await import(await bundleFile({ entry: 'src/lib/colonialGalaxyClock.ts' }));
test.after(async () => {
  await db.close();
  delete globalThis.profileSizeService;
});

const state = async () => ({
  profiles: (await db.query('SELECT * FROM colonial_world_profiles ORDER BY world_id,user_id'))
    .rows,
  sectors: (
    await db.query(
      'SELECT * FROM colonial_world_sectors WHERE owner IS NOT NULL ORDER BY world_id,id',
    )
  ).rows,
  worlds: (await db.query('SELECT * FROM colonial_worlds ORDER BY id')).rows,
  events: (await db.query('SELECT * FROM colonial_world_events ORDER BY id')).rows,
});
const bytes = async (profile) =>
  (await db.query('SELECT octet_length($1::jsonb::text) n', [JSON.stringify(profile)])).rows[0].n;
const stored = async () =>
  (
    await db.query(
      'SELECT version,document,next_shift_at FROM colonial_world_profiles WHERE world_id=1 AND user_id=$1',
      [user],
    )
  ).rows[0];
const read = () => api.GET(new Request('https://game.test/api/colonial-galaxy?world=1&compact=1'));

test('legacy 64 KiB world profile CHECK causes clock 23514/GET 503; repair resumes exactly once without resets', async (t) => {
  // Find the real PostgreSQL text boundary using only valid game state, not junk padding.
  const p = freshEmpire();
  p.tech.expansion = 1;
  p.expansionPaused = true;
  p.outposts = {};
  let count = 0;
  const ids = GALAXY.filter((s) => !s.special).map((s) => s.id);
  while (true) {
    const candidate = structuredClone(p);
    candidate.outposts[ids[count]] = { extraction: 3, logistics: 3, science: 3, bastion: 3 };
    if ((await bytes(candidate)) > 65536) break;
    p.outposts = candidate.outposts;
    count++;
  }
  assert.ok(count > 400, `fixture includes ${count} developed colonies`);
  assert.ok(restoreEmpire(p));
  // A legal, bounded journal can push the next ordinary shift beyond the old ceiling.
  // Current row is still below 64 KiB, explaining a profile that loaded before and later froze.
  const due = Date.now() - 1000;
  await db.query(
    'INSERT INTO colonial_world_profiles(world_id,user_id,version,document,next_shift_at) VALUES(1,$1,1,$2,$3)',
    [user, JSON.stringify(p), new Date(due).toISOString()],
  );
  await db.query(
    'UPDATE colonial_world_sectors SET owner=$1,development=3,garrison=1 WHERE world_id=1 AND id=ANY($2)',
    [user, ids.slice(0, count)],
  );
  const before = await state();
  const warning = console.warn,
    warnings = [];
  let failed;
  try {
    console.warn = (...args) => warnings.push(args);
    failed = await read();
  } finally {
    console.warn = warning;
  }
  assert.equal(failed.status, 503);
  assert.deepEqual(warnings[0][1], {
    operation: 'galaxy-read',
    stage: 'clock',
    code: '23514',
    reason: 'PROFILE_DOCUMENT_CHECK',
  });
  assert.deepEqual(await state(), before, 'failed transaction preserves clock, world and profile');
  assert.equal(failed.headers['Retry-After'], '30');

  await db.exec(readFileSync('supabase/migrations/' + repair, 'utf8'));
  assert.deepEqual(await state(), before, 'migration changes only the CHECK, not game state');
  await db.exec(readFileSync('supabase/migrations/' + repair, 'utf8'));
  assert.deepEqual(await state(), before, 'reapplying the repair also preserves all game state');
  const resumed = await read();
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.account.version, 2);
  assert.equal(resumed.body.account.nextShiftAt, due + SHIFT_MS);
  assert.equal(resumed.body.account.profile.colony.cycle, p.colony.cycle + 1);
  assert.deepEqual(resumed.body.account.profile.outposts, p.outposts);
  assert.ok(restoreEmpire(resumed.body.account.profile));
  assert.ok((await bytes(resumed.body.account.profile)) > 65536);
  t.diagnostic(
    `Valid districts: ${count}; profile before shift: ${await bytes(p)} bytes; after shift: ${await bytes(resumed.body.account.profile)} bytes (PostgreSQL JSONB text).`,
  );
  const saved = await stored();
  assert.equal((await read()).status, 200);
  assert.deepEqual(await stored(), saved, 'second GET never awards the same shift twice');
});

test('repaired profile can catch up offline; repeated worker runs do not duplicate shifts', async () => {
  const before = await stored();
  const now = Date.now(),
    due = now - 2 * SHIFT_MS - 1000;
  await db.query(
    'UPDATE colonial_world_profiles SET next_shift_at=$1 WHERE world_id=1 AND user_id=$2',
    [new Date(due).toISOString(), user],
  );
  const first = await clock.runDueGalaxyShifts(svc, now);
  assert.equal(first.failed, 0);
  assert.equal(first.shifts, 3);
  const after = await stored();
  assert.equal(after.document.colony.cycle, before.document.colony.cycle + 3);
  assert.equal(new Date(after.next_shift_at).getTime(), due + 3 * SHIFT_MS);
  assert.deepEqual(after.document.outposts, before.document.outposts);
  assert.equal((await clock.runDueGalaxyShifts(svc, now)).shifts, 0);
  assert.deepEqual(await stored(), after);
});

test('new limit supports full-map districts, keeps a finite SQL byte/object bound and all other CHECKs', async () => {
  const p = freshEmpire();
  p.outposts = Object.fromEntries(
    GALAXY.map((s) => [s.id, { extraction: 3, logistics: 3, science: 3, bastion: 3 }]),
  );
  p.colonizationRewards = GALAXY.map((s) => s.id);
  assert.ok(restoreEmpire(p));
  assert.ok((await bytes(p)) > 1000000);
  assert.ok((await bytes(p)) < 8388608);
  const saved = await svc.rpc('colonial_world_commit', {
    p_world_id: 1,
    p_user: user,
    p_expected: (await stored()).version,
    p_world: (await db.query('SELECT revision FROM colonial_worlds WHERE id=1')).rows[0].revision,
    p_document: p,
    p_sector: null,
    p_kind: null,
  });
  assert.equal(saved.error, null);
  assert.equal(saved.data, 4);
  const snapshot = await stored();
  for (const invalid of [
    [],
    'bad',
    { ...p, xp: -1 },
    { ...p, wins: -1 },
    { ...p, bestScore: -1 },
    { ...p, padding: 'я'.repeat(4194304) },
  ]) {
    await assert.rejects(
      db.query('UPDATE colonial_world_profiles SET document=$1 WHERE world_id=1 AND user_id=$2', [
        JSON.stringify(invalid),
        user,
      ]),
    );
    assert.deepEqual(await stored(), snapshot);
  }
  const defs = (
    await db.query(
      "SELECT conname,pg_get_constraintdef(oid) def FROM pg_constraint WHERE conrelid='public.colonial_world_profiles'::regclass AND contype='c'",
    )
  ).rows;
  assert.ok(
    defs.some(
      (c) => c.conname === 'colonial_world_profiles_document_check' && c.def.includes('8388608'),
    ),
  );
  assert.ok(!defs.some((c) => c.def.includes('65536')));
  const legacy = (
    await db.query(
      "SELECT pg_get_constraintdef(oid) def FROM pg_constraint WHERE conrelid='public.colonial_game_profiles'::regclass AND conname='colonial_game_profiles_document_check'",
    )
  ).rows;
  assert.ok(legacy[0].def.includes('65536'), 'legacy mission table limit is unchanged');
});
