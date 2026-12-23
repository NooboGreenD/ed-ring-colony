import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { bundleFile } from './helpers/bundle.mjs';
import { visitFromJournal } from '../../src/lib/visitedSystems.ts';
import { recordVisitedSystems } from '../../src/lib/visitedSystemsStore.ts';
const event = (extra = {}) => ({
  event: 'FSDJump',
  StarSystem: '  Deep   Space  ',
  StarPos: [1, 2, 3],
  timestamp: '2025-01-01T00:00:00Z',
  ...extra,
});
test('visits include uninhabited systems and all three observation event types, reject fabricated/invalid points', () => {
  for (const kind of ['FSDJump', 'CarrierJump', 'Location'])
    assert.equal(visitFromJournal(event({ event: kind })).key, 'deep space');
  for (const extra of [
    { event: 'FSDTarget' },
    { event: 'Scan' },
    { StarPos: [null, 0, 0] },
    { StarPos: ['1', 0, 0] },
    { StarPos: [Infinity, 0, 0] },
    { StarPos: [100001, 0, 0] },
    { timestamp: 'bogus' },
    { timestamp: '2099-01-01' },
    { StarSystem: '' },
  ])
    assert.equal(visitFromJournal(event(extra)), null);
});
test('bounded writes deduplicate systems and never take the owner from payload', async () => {
  const calls = [];
  const svc = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { error: null };
    },
  };
  await recordVisitedSystems(svc, 'OWNER', [
    event({ user_id: 'VICTIM' }),
    event({ timestamp: '2025-02-01' }),
    ...Array.from({ length: 501 }, (_, i) =>
      event({ StarSystem: 'System ' + i }),
    ),
  ]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].args.p_rows.length, 500);
  assert.ok(calls.every((c) => c.args.p_user === 'OWNER'));
  assert.equal(
    calls[0].args.p_rows.find((p) => p.key === 'deep space').lastVisitedAt,
    '2025-02-01T00:00:00.000Z',
  );
});
const userA = '11111111-1111-4111-8111-111111111111',
  userB = '22222222-2222-4222-8222-222222222222';
test('real PostgreSQL migration: RLS isolates owners, anonymous reads and client writes/RPC are denied; replay monotonic and idempotent', async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; GRANT USAGE ON SCHEMA auth TO authenticated; INSERT INTO auth.users VALUES ('${userA}'),('${userB}');`,
    );
    await db.exec(
      fs.readFileSync(
        'supabase/migrations/20261219090000_pilot_visited_systems.sql',
        'utf8',
      ),
    );
    const write = async (user, rows) =>
      db.query('SELECT pilot_visits_record($1,$2::jsonb)', [
        user,
        JSON.stringify(rows),
      ]);
    const point = visitFromJournal(event());
    await write(userA, [point]);
    await write(userB, [{ ...point, name: 'Different Pilot' }]);
    await write(userA, [point]);
    await write(userA, [
      { ...point, lastVisitedAt: '2024-01-01T00:00:00Z', x: 999 },
    ]);
    assert.equal(
      (await db.query('SELECT * FROM pilot_visited_systems')).rows.length,
      2,
    );
    await db.exec(
      `SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${userA}',false);`,
    );
    let rows = (await db.query('SELECT * FROM pilot_visited_systems')).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].user_id, userA);
    assert.equal(rows[0].x, 1);
    assert.equal(
      (
        await db.query('SELECT * FROM pilot_visited_systems WHERE user_id=$1', [
          userB,
        ])
      ).rows.length,
      0,
    );
    await assert.rejects(write(userB, [point]), /permission denied/);
    await assert.rejects(
      db.query('DELETE FROM pilot_visited_systems'),
      /permission denied/,
    );
    await db.exec('RESET ROLE; SET ROLE anon;');
    await assert.rejects(
      db.query('SELECT * FROM pilot_visited_systems'),
      /permission denied/,
    );
    await db.exec(
      `RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${userB}',false);`,
    );
    rows = (await db.query('SELECT * FROM pilot_visited_systems')).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].system_name, 'Different Pilot');
  } finally {
    await db.close();
  }
});
const bundle = await bundleFile({
  entrySource: `export {GET} from '@/app/api/atlas/visited/route'; export {state} from '@/lib/supabaseServer';`,
  stubs: {
    'next/server': `export const NextResponse={json:(body,init={})=>new Response(JSON.stringify(body),{...init,headers:{'Content-Type':'application/json',...init.headers}})};`,
    '@/lib/supabaseServer': `export const state={user:null,calls:[],rows:[],error:null}; export async function authFromRequest(){return {user:state.user,supabase:{from(table){state.calls.push(['from',table]);let owner,after='';const q={select(v){state.calls.push(['select',v]);return q},eq(k,v){owner=v;state.calls.push(['eq',k,v]);return q},order(){return q},limit(){return q},gt(k,v){after=v;return q},then(resolve){resolve({data:state.rows.filter(r=>r.user_id===owner&&r.system_key>after).slice(0,1000),error:state.error})}};return q}}}};`,
  },
});
const api = await import(bundle);
test('API auth required, no-store for every outcome, rejects owner selectors, pages only own rows beyond 1000', async () => {
  const get = (url) =>
    api.GET(new Request('https://example.test/api/atlas/visited' + url));
  let response = await get('');
  assert.equal(response.status, 401);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(api.state.calls.length, 0);
  api.state.user = { id: userA };
  api.state.rows = Array.from({ length: 1200 }, (_, i) => ({
    user_id: userA,
    system_key: String(i).padStart(4, '0'),
    system_name: 'My ' + i,
    x: 0,
    y: 0,
    z: 0,
    last_visited_at: '2025-01-01',
  }));
  api.state.rows.push({
    user_id: userB,
    system_key: '0000',
    system_name: 'SECRET',
  });
  response = await get('?user_id=' + userB);
  assert.equal(response.status, 400);
  response = await get('');
  let data = await response.json();
  assert.equal(data.systems.length, 1000);
  assert.equal(data.next, '0999');
  assert.ok(!JSON.stringify(data).includes('SECRET'));
  assert.ok(!JSON.stringify(data).includes('user_id'));
  response = await get('?after=' + data.next);
  data = await response.json();
  assert.equal(data.systems.length, 200);
  assert.equal(data.next, null);
  assert.ok(
    api.state.calls.some(
      (c) => c[0] === 'eq' && c[1] === 'user_id' && c[2] === userA,
    ),
  );
  api.state.error = { message: 'SECRET DATABASE INFO' };
  response = await get('');
  assert.equal(response.status, 503);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.ok(!(await response.text()).includes('SECRET'));
});

test('authenticated observation pipeline saves private visits even without factions; public EDDN never records personal history', async () => {
  const module = await import(
    await bundleFile({ entry: 'src/lib/systemObservations.ts' })
  );
  const calls = [];
  const svc = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { error: null, data: [] };
    },
  };
  await module.applySystemObservations(svc, [event()], {
    source: 'web',
    userId: userA,
  });
  await module.applySystemObservations(svc, [event()], {
    source: 'helper',
    userId: userB,
  });
  await module.applySystemObservations(svc, [event()], {
    source: 'eddn',
    userId: userA,
  });
  await module.applySystemObservations(svc, [event()], {
    source: 'web',
    userId: null,
  });
  assert.deepEqual(
    calls
      .filter((c) => c.name === 'pilot_visits_record')
      .map((c) => c.args.p_user),
    [userA, userB],
  );
});

test('visit-write failure remains explicit and retryable without leaking database details or failing public layers',async()=>{
 const module=await import(await bundleFile({entry:'src/lib/systemObservations.ts'}));
 const result=await module.applySystemObservations({rpc:async()=>({error:{message:'SECRET DB DETAILS'}})},[event()],{source:'web',userId:userA});
 assert.equal(result.visits.recorded,0);
 assert.match(result.visits.error,/unavailable/);
 assert.ok(!JSON.stringify(result).includes('SECRET'));
 assert.equal(result.factions.accepted,0);
});
