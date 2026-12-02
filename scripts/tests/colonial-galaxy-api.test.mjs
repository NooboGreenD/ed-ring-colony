import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { bundleFile } from './helpers/bundle.mjs';
import { pgliteClient } from './helpers/pgliteSupabase.mjs';
import { freshEmpire, GALAXY, technologyCost, empireProduction } from '../../src/lib/colonialGalaxy.ts';
import { EXPEDITION_MISSIONS } from '../../src/lib/colonialExpeditions.ts';
import { nextEvent } from '../../src/lib/colonialGame.ts';
import { researchDependencies } from '../../src/lib/colonialResearchRules.ts';
const alice = 'aaaaaaaa-1111-4111-8111-111111111111',
  bob = 'bbbbbbbb-1111-4111-8111-111111111111';
const db = new PGlite();
await db.exec(
  `CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${alice}'),('${bob}');CREATE TABLE public.public_profiles(id uuid PRIMARY KEY,cmdr_name text,email text);INSERT INTO public_profiles VALUES('${alice}','Alice','private-a@test'),('${bob}','Bob','private-b@test');`,
);
await db.exec(readFileSync('supabase/migrations/20261202090000_colonial_game.sql', 'utf8'));
await db.query('SELECT colonial_game_commit($1,0,$2)', [
  alice,
  JSON.stringify({
    schema: 1,
    rules: 1,
    xp: 800,
    wins: 2,
    bestScore: 9999,
    visible: true,
    badges: ['builder'],
    run: { id: 'old-mission' },
  }),
]);
await db.exec(readFileSync('supabase/migrations/20261203090000_colonial_galaxy.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261204090000_colonial_galaxy_expansion.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261205090000_colonial_galaxy_auto_shifts.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261206090000_colonial_galaxy_worlds.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261207090000_colonial_fleet_battles.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261208090000_colonial_dense_galaxy.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261209090000_colonial_world_palette.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261210090000_colonial_administration.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261211090000_colonial_expeditions.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261212090000_colonial_expansion_clock.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261213090000_colonial_administration_upgrades.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261214090000_colonial_router_ranks.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261215090000_colonial_exploration_relics.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261216090000_colonial_fleet_operations.sql', 'utf8'));
const state = { db, userId: alice, log: [] };
globalThis.cgService = pgliteClient(state);
globalThis.cgUser = alice;
globalThis.cgRate = true;
const api = await import(
  await bundleFile({
    entry: 'src/app/api/colonial-galaxy/route.ts',
    stubs: {
      'next/server': `export const NextResponse={json:(body,init={})=>({body,status:init.status??200,headers:init.headers??{}})};`,
      '@/lib/requestUser': `export async function authFromRequest(){return {user:globalThis.cgUser?{id:globalThis.cgUser}:null};}`,
      '@/lib/supabaseServer': `export const createServiceClient=()=>globalThis.cgService;`,
      '@/lib/rateLimit': `export const checkRateLimit=()=>globalThis.cgRate;`,
    },
  })
);
test.after(async () => {
  await db.close();
  delete globalThis.cgService;
  delete globalThis.cgUser;
  delete globalThis.cgRate;
});
const req = (payload, headers = {}) =>
  new Request(
    'https://game.test/api/colonial-galaxy',
    payload
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify(payload),
        }
      : undefined,
  );
// Explicit test-fixture enrollment; production GET never enrolls.
const read = async () => {
  if (globalThis.cgUser) {
    const found = await db.query('SELECT 1 FROM colonial_world_profiles WHERE world_id=1 AND user_id=$1', [
      globalThis.cgUser,
    ]);
    if (!found.rows.length) await seed(globalThis.cgUser);
  }
  return api.GET(req());
};
const post = (account, world, command) =>
  api.POST(req({ worldId: 1, version: account.version, worldVersion: world.revision, ...command }));
const claim = { op: 'sector', mode: 'claim', sector: 0, strength: 1 };
async function reset() {
  await db.exec(
    `TRUNCATE colonial_world_combats;TRUNCATE colonial_world_profiles CASCADE;INSERT INTO colonial_world_sectors(world_id,id) SELECT 1,generate_series(0,26109);UPDATE colonial_world_sectors SET owner=NULL,garrison=0,development=1,shield_until='epoch',version=1;UPDATE colonial_worlds SET revision=1;TRUNCATE colonial_world_events;`,
  );
  globalThis.cgUser = alice;
  globalThis.cgRate = true;
}
async function seed(user, profile = freshEmpire()) {
  await db.query('INSERT INTO colonial_world_profiles(world_id,user_id,version,document) VALUES(1,$1,1,$2)', [
    user,
    JSON.stringify(profile),
  ]);
}

test('v3 migration clears old mission/score without deleting account XP or publication preference', async () => {
  const row = (await db.query('SELECT document,version FROM colonial_world_profiles')).rows[0];
  assert.equal(row.document.rules, 3);
  assert.equal(row.document.xp, 800);
  assert.equal(row.document.bestScore, 0);
  assert.equal(row.document.visible, true);
  assert.ok(!row.document.run);
  assert.equal(row.version, 2);
  const result = await read();
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.account.profile.xp, 800);
  assert.equal(result.body.account.profile.colony.endless, true);
  assert.equal(result.body.world.sectors.length, 26110);
});
test('API requires real auth and preserves private no-store semantics; no database fallback', async () => {
  await reset();
  globalThis.cgUser = null;
  assert.equal((await read()).status, 200);
  assert.equal((await api.POST(req({ worldId: 1, version: 0, worldVersion: 1, ...claim }))).status, 401);
  assert.match((await read()).headers['Cache-Control'], /private, no-store/);
});
test('neutral claims atomically persist cost, shield, ownership and world revision', async () => {
  await reset();
  const initial = (await read()).body;
  const response = await post(initial.account, initial.world, claim);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.account.profile.colony.stock.credits, 260);
  const now = (await read()).body;
  assert.equal(now.world.revision, 2);
  assert.equal(now.world.sectors[0].relation, 'own');
  assert.equal(now.world.sectors[0].garrison, 1);
  assert.ok(now.world.sectors[0].shieldUntil > Date.now());
  assert.equal(now.world.events[0].sector, 0);
  assert.equal((await post(initial.account, initial.world, claim)).status, 409);
  assert.equal((await read()).body.account.profile.colony.stock.credits, 260);
});
test('two different players racing for one neutral system produce one winner and no partial cost to loser', async () => {
  await reset();
  const beforeAlice = (await read()).body;
  globalThis.cgUser = bob;
  const beforeBob = (await read()).body;
  // The request auth stub captures the identity synchronously before its await.
  globalThis.cgUser = alice;
  const first = post(beforeAlice.account, beforeAlice.world, claim);
  globalThis.cgUser = bob;
  const second = post(beforeBob.account, beforeBob.world, claim);
  const responses = await Promise.all([first, second]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await db.query('SELECT count(*)::int n FROM colonial_world_profiles')).rows[0].n, 2);
  const rows = (await db.query('SELECT owner FROM colonial_world_sectors WHERE id=0')).rows;
  assert.ok([alice, bob].includes(rows[0].owner));
});
test('concurrent same-account purchases commit only once; malformed/forged intent fails before writes', async () => {
  await reset();
  const initial = (await read()).body;
  const command = { op: 'action', action: { type: 'build', site: 0, building: 'solar' } };
  const results = await Promise.all([
    post(initial.account, initial.world, command),
    post(initial.account, initial.world, command),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await read()).body.account.profile.colony.stock.credits, 345);
  for (const patch of [
    { owner: bob },
    { xp: 99999 },
    { score: 9999 },
    { state: { credits: 9999 } },
    { sector: 26110 },
    { strength: 7 },
  ])
    assert.equal(
      (await api.POST(req({ worldId: 1, version: 0, worldVersion: 1, ...claim, ...patch }))).status,
      400,
    );
});
test('legacy remote sector attack is rejected without cost or ownership change',async()=>{
 await reset();const a=freshEmpire();a.tech.fleet=5;await seed(alice,a);await seed(bob);
 await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=4',[alice]);await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=2 WHERE id=0',[bob]);
 const before=(await read()).body;const result=await post(before.account,before.world,{...claim,mode:'attack',strength:4});assert.equal(result.status,400);assert.match(result.body.error,/флотили/);
 const after=(await read()).body;assert.deepEqual(after.account,before.account);assert.equal(after.world.sectors[0].relation,'rival');
});
test('shield/cooldowns and economic pacing are server-enforced even for direct HTTP callers', async () => {
  await reset();
  await seed(bob);
  await db.query(
    `UPDATE colonial_world_sectors SET owner=$1,garrison=1,shield_until=now()+interval '1 hour' WHERE id=0`,
    [bob],
  );
  const initial = (await read()).body;
  assert.equal((await post(initial.account, initial.world, { ...claim, mode: 'attack' })).status, 400);
  const version = initial.account.version;
  const first = await post(initial.account, initial.world, { op: 'action', action: { type: 'advance' } });
  assert.equal(first.status, 400);
  assert.equal((await read()).body.account.version, version);
  assert.equal((await read()).body.account.profile.colony.cycle, 1);
});
test('privacy opt-out hides names/ranking but retains honest anonymous territory ownership', async () => {
  await reset();
  await seed(bob);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=0', [bob]);
  const data = (await read()).body;
  assert.match(data.world.sectors[0].name, /^Закрытый пилот \d+$/);
  assert.equal(data.world.sectors[0].relation, 'rival');
  assert.equal(data.world.leaderboard.length, 0);
  assert.ok(!JSON.stringify(data).includes('Bob'));
});
test('RPC failures roll back profile cost AND sector ownership together', async () => {
  await reset();
  await seed(alice);
  const changed = freshEmpire();
  changed.colony.stock.credits = 1;
  await assert.rejects(
    db.query('SELECT colonial_world_commit(1,$1,1,1,$2,$3,$4)', [
      alice,
      JSON.stringify(changed),
      JSON.stringify({ id: 0, owner: alice, garrison: 1, shieldUntil: 0, version: 99 }),
      'claim',
    ]),
  );
  assert.equal((await db.query('SELECT version,document FROM colonial_world_profiles')).rows[0].version, 1);
  assert.equal((await db.query('SELECT owner FROM colonial_world_sectors WHERE id=0')).rows[0].owner, null);
});
test('browser SQL roles cannot read world owner IDs, modify sectors, commit or read private rank functions', async () => {
  await reset();
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`SET ROLE ${role}`);
    for (const q of [
      'SELECT * FROM colonial_world_sectors',
      'SELECT colonial_world_snapshot(1)',
      `SELECT colonial_world_ranking(1,'${alice}')`,
      `UPDATE colonial_worlds SET revision=99`,
      `SELECT colonial_world_commit(1,'${alice}',0,1,'{}',NULL,NULL)`,
    ])
      await assert.rejects(db.query(q), /permission denied/);
    await db.exec('RESET ROLE');
  }
});
test('Origin/content-type/size/rate limits reject invalid requests; missing migration returns 503', async () => {
  await reset();
  assert.equal(
    (
      await api.POST(
        req({ worldId: 1, version: 0, worldVersion: 1, ...claim }, { origin: 'https://evil.test' }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await api.POST(
        req({ worldId: 1, version: 0, worldVersion: 1, ...claim }, { 'content-type': 'text/plain' }),
      )
    ).status,
    415,
  );
  assert.equal(
    (await api.POST(req({ worldId: 1, version: 0, worldVersion: 1, ...claim, padding: 'x'.repeat(9000) })))
      .status,
    400,
  );
  globalThis.cgRate = false;
  const limitedRead = await read();
  assert.equal(limitedRead.status, 429);
  assert.equal(limitedRead.headers['Retry-After'], '60');
  const limitedWrite = await api.POST(req({ worldId: 1, version: 0, worldVersion: 1, ...claim }));
  assert.equal(limitedWrite.status, 429);
  assert.equal(limitedWrite.headers['Retry-After'], '60');
  globalThis.cgRate = true;
  const original = globalThis.cgService;
  globalThis.cgService = {
    from() {
      throw Error('missing migration');
    },
  };
  try {
    assert.equal((await read()).status, 503);
  } finally {
    globalThis.cgService = original;
  }
});

test('territory infrastructure updates atomically and raises CURRENT influence without inflating historical XP', async () => {
  await reset();
  const p = freshEmpire();
  p.visible = true;
  await seed(alice, p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=0', [alice]);
  const before = (await read()).body;
  assert.equal(before.world.leaderboard[0].score, 120);
  const result = await post(before.account, before.world, { ...claim, mode: 'develop' });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.account.profile.colony.stock.credits, 280);
  assert.equal(result.body.account.profile.xp, 0);
  const after = (await read()).body;
  assert.equal(after.world.sectors[0].development, 2);
  assert.equal(after.world.leaderboard[0].score, 170);
  assert.equal(after.world.revision, 2);
});
test('production service role can snapshot, commit a territory operation and calculate rankings', async () => {
  await reset();
  await seed(alice);
  await db.exec('GRANT SELECT ON public_profiles TO service_role;SET ROLE service_role');
  try {
    const snap = (await db.query('SELECT colonial_world_snapshot(1) AS s')).rows[0].s;
    assert.equal(snap.sectors.length, 26110);
    const sector = { id: 0, owner: alice, garrison: 1, development: 1, shieldUntil: 0, version: 2 };
    const result = await db.query('SELECT colonial_world_commit(1,$1,1,1,$2,$3,$4) AS v', [
      alice,
      JSON.stringify(freshEmpire()),
      JSON.stringify(sector),
      'claim',
    ]);
    assert.equal(result.rows[0].v, 2);
    await db.query('SELECT * FROM colonial_world_ranking(1,$1)', [alice]);
  } finally {
    await db.exec('RESET ROLE');
  }
});
test('deleting an account removes its private profile and returns occupied systems to neutral', async () => {
  await reset();
  await seed(bob);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=3 WHERE id=0', [bob]);
  await db.query('DELETE FROM auth.users WHERE id=$1', [bob]);
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM colonial_world_profiles WHERE user_id=$1', [bob])).rows[0].n,
    0,
  );
  await db.query('INSERT INTO auth.users VALUES($1)', [bob]);
  const state = (await read()).body.world.sectors[0];
  assert.equal(state.relation, 'neutral');
  assert.equal(state.garrison, 0);
});

test('world owner lookups preserve publication privacy within the 15-player capacity', async () => {
  await reset();
  globalThis.cgUser = null;
  const ids = Array.from({ length: 15 }, (_, i) => `cccccccc-1111-4111-8111-${String(i).padStart(12, '0')}`);
  for (const [i, id] of ids.entries()) {
    await db.query('INSERT INTO auth.users VALUES($1)', [id]);
    await db.query('INSERT INTO public_profiles(id,cmdr_name,email) VALUES($1,$2,$3)', [
      id,
      `Pilot ${i}`,
      `private-${i}@test`,
    ]);
    await seed(id, freshEmpire(0, i % 2 === 0));
    await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=$2', [id, i]);
  }
  const batches = [];
  const original = globalThis.cgService;
  globalThis.cgService = {
    ...original,
    from(table) {
      const query = original.from(table);
      const originalIn = query.in;
      query.in = function (col, values) {
        if (table === 'colonial_world_profiles' || table === 'public_profiles') {
          batches.push({ table, n: values.length });
          assert.ok(values.length <= 80);
        }
        return originalIn.call(this, col, values);
      };
      return query;
    },
  };
  try {
    const result = await read();
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.world.sectors[14].name, 'Pilot 14');
    assert.match(result.body.world.sectors[13].name, /^Закрытый пилот \d+$/);
    assert.ok(batches.filter((b) => b.table === 'colonial_world_profiles').length >= 1);
    const text = JSON.stringify(result.body);
    assert.ok(!ids.some((id) => text.includes(id)));
    assert.ok(!text.includes('private-'));
  } finally {
    globalThis.cgService = original;
    await reset();
    await db.query('DELETE FROM auth.users WHERE id = ANY($1)', [ids]);
    await db.query('DELETE FROM public_profiles WHERE id = ANY($1)', [ids]);
  }
});

test('reading settles offline shifts before showing a profile; stale orders cannot spend from pre-shift state', async () => {
  await reset();
  const initial = (await read()).body;
  await db.query('UPDATE colonial_world_profiles SET next_shift_at=$2 WHERE user_id=$1', [
    alice,
    new Date(Date.now() - 600001).toISOString(),
  ]);
  const stale = await post(initial.account, initial.world, {
    op: 'action',
    action: { type: 'build', site: 0, building: 'solar' },
  });
  assert.equal(stale.status, 409);
  const refreshed = (await read()).body;
  assert.equal(refreshed.account.profile.colony.cycle, 3);
  assert.ok(refreshed.account.nextShiftAt > Date.now());
  assert.equal(refreshed.account.profile.colony.construction.length, 0);
  const version = refreshed.account.version;
  assert.equal(
    (await post(refreshed.account, refreshed.world, { op: 'action', action: { type: 'advance' } })).status,
    400,
  );
  assert.equal(
    (
      await api.POST(
        req({
          version,
          worldVersion: 1,
          op: 'action',
          action: { type: 'advance' },
          now: Date.now() + 600000,
        }),
      )
    ).status,
    400,
  );
  assert.equal((await read()).body.account.version, version);
});

test('authenticated dock build is priced and persisted by the server, without accepting a forged repair amount', async () => {
  await reset();
  const before = (await read()).body;
  const cmd = { op: 'action', action: { type: 'build', site: 0, building: 'repairDock' } };
  const built = await post(before.account, before.world, cmd);
  assert.equal(built.status, 200, JSON.stringify(built.body));
  assert.equal(built.body.account.profile.colony.stock.credits, 300);
  assert.equal(built.body.account.profile.colony.stock.alloy, 50);
  assert.equal(built.body.account.profile.colony.stock.parts, 27);
  assert.equal(built.body.account.profile.colony.construction[0].building, 'repairDock');
  const restored = (await read()).body;
  assert.equal(restored.account.profile.colony.construction[0].eta, 3);
  assert.equal(
    (
      await post(restored.account, restored.world, {
        ...cmd,
        action: { ...cmd.action, site: 1, repair: 100 },
      })
    ).status,
    400,
  );
  assert.equal((await read()).body.account.version, restored.account.version);
});

test('public and authenticated spectator reads do not create memberships, reserve slots or settle someone else', async () => {
  await reset();
  await seed(bob);
  await db.query('UPDATE colonial_world_profiles SET next_shift_at=$1', [
    new Date(Date.now() - 600001).toISOString(),
  ]);
  const before = (await db.query('SELECT * FROM colonial_world_profiles')).rows;
  for (const user of [null, alice]) {
    globalThis.cgUser = user;
    const result = await api.GET(req());
    assert.equal(result.status, 200);
    assert.equal(result.body.account, null);
    assert.equal(result.body.worlds[0].players, 1);
    assert.equal(result.body.worlds[0].joined, false);
    assert.ok(!JSON.stringify(result.body).includes(bob));
    assert.ok(!JSON.stringify(result.body).includes('stock'));
  }
  assert.deepEqual((await db.query('SELECT * FROM colonial_world_profiles')).rows, before);
  assert.equal((await api.POST(req({ worldId: 1, version: 1, worldVersion: 1, ...claim }))).status, 403);
});
test('enrollment is explicit and strict, and neither unknown worlds nor forged membership commands can write', async () => {
  await reset();
  const response = await api.POST(req({ worldId: 1, op: 'join' }));
  assert.equal(response.status, 200);
  assert.equal(response.body.worldId, 1);
  const initial = await api.GET(req());
  assert.equal(initial.body.account.version, 1);
  for (const payload of [
    { op: 'join', worldId: 1, document: freshEmpire() },
    { op: 'join', worldId: 1, user_id: bob },
    { op: 'join', worldId: 99999 },
    { ...claim, version: 1, worldVersion: 1 },
    { ...claim, worldId: -1, version: 1, worldVersion: 1 },
  ])
    assert.equal((await api.POST(req(payload))).status, 400);
  assert.equal((await api.GET(new Request('https://game.test/api/colonial-galaxy?world=99999'))).status, 404);
  assert.equal((await api.GET(new Request('https://game.test/api/colonial-galaxy?world=1.5'))).status, 400);
  assert.equal((await api.GET(req())).body.account.version, 1);
});

test('fleet battle atomically commits attacker and defender casualties; concurrent replay cannot award XP twice', async () => {
  await reset();
  const { freshFleet } = await import('../../src/lib/colonialFleet.ts');
  const a = freshEmpire(),
    b = freshEmpire();
  a.fleet = freshFleet();
  b.fleet = freshFleet();
  a.operations={nextId:2,flotillas:[{id:1,name:'Ударная',location:0,ships:{frigate:0,cruiser:8,carrier:0,titan:0},formation:'balanced',commander:null}],active:[],history:[]};
  b.fleet.ships.frigate = 15;
  for (const p of [a, b]) for (const k in p.colony.stock) p.colony.stock[k] = 10000;
  b.fleet.commanders = [{ id: 1, specialty: 'warden', xp: 0 }];
  b.fleet.assigned = 1;
  await seed(alice, a);
  await seed(bob, b);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=3 WHERE id=0', [bob]);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=4', [alice]);
  const before = (await read()).body;
  const results = await Promise.all([
    post(before.account, before.world, { op: 'battle', sector: 0 }),
    post(before.account, before.world, { op: 'battle', sector: 0 }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const live=(await read()).body;
  assert.equal(live.account.profile.operations.active[0].record.frames.length,0);
  assert.equal(live.account.profile.operations.history.length,0);
  assert.equal(live.account.profile.operations.flotillas[0].ships.cruiser,8);
  // Move only the authoritative test clock into the past; the GET worker must execute
  // and atomically commit each due round, not receive a client result.
  await db.exec(`UPDATE colonial_world_combats SET next_at=clock_timestamp()-interval '20 seconds',state=jsonb_set(jsonb_set(state,'{startedAt}',to_jsonb(floor(extract(epoch FROM clock_timestamp())*1000-22800)::bigint)),'{nextAt}',to_jsonb(floor(extract(epoch FROM clock_timestamp())*1000-20000)::bigint))`);
  const after=(await read()).body;
  assert.equal(after.account.profile.operations.active.length,0);
  assert.equal(after.account.profile.operations.history.length,1);
  const defender = (
    await db.query('SELECT document,version FROM colonial_world_profiles WHERE world_id=1 AND user_id=$1', [
      bob,
    ])
  ).rows[0];
  assert.ok(defender.version>=3);
  assert.ok(defender.document.fleet.ships.frigate < 15);
  assert.equal(defender.document.fleet.commanders[0].xp, 20);
  assert.equal(after.world.sectors[0].relation, 'own');
  assert.ok(after.account.profile.operations.flotillas[0].ships.cruiser < 8);
  assert.equal(after.account.profile.colony.stock.credits, 9920);
  assert.equal(after.account.profile.operations.history[0].result,'victory');
  assert.equal((await read()).body.account.profile.operations.history.length,1);
});
test('battle RPC rolls back both fleets when sector CAS fails and refuses stale defender versions', async () => {
  await reset();
  const a = freshEmpire(),
    b = freshEmpire();
  await seed(alice, a);
  await seed(bob, b);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=0', [bob]);
  const args = {
    p_world_id: 1,
    p_user: alice,
    p_expected: 1,
    p_world: 1,
    p_document: { ...a, xp: 999 },
    p_sector: { id: 0, owner: alice, development: 1, garrison: 1, version: 999, shieldUntil: 0 },
    p_kind: 'attack',
    p_defender: bob,
    p_defender_expected: 1,
    p_defender_document: { ...b, xp: 999 },
  };
  const result = await globalThis.cgService.rpc('colonial_world_battle_commit', args);
  assert.ok(result.error);
  const invalidDefender = await globalThis.cgService.rpc('colonial_world_battle_commit', {
    ...args,
    p_sector: { ...args.p_sector, version: 2 },
    p_defender_document: { ...b, xp: -1 },
  });
  assert.ok(invalidDefender.error);

  const profiles = (await db.query('SELECT document,version FROM colonial_world_profiles ORDER BY user_id'))
    .rows;
  assert.deepEqual(profiles, [
    { document: a, version: 1 },
    { document: b, version: 1 },
  ]);
  assert.equal(
    (await globalThis.cgService.rpc('colonial_world_battle_commit', { ...args, p_defender_expected: 2 }))
      .data,
    null,
  );
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`SET ROLE ${role}`);
    try {
      await assert.rejects(
        db.query('SELECT colonial_world_battle_commit(1,$1,1,1,$2,$3,$4,$5,1,$6)', [
          alice,
          JSON.stringify(a),
          JSON.stringify(args.p_sector),
          'attack',
          bob,
          JSON.stringify(b),
        ]),
        /permission denied/,
      );
    } finally {
      await db.exec('RESET ROLE');
    }
  }
});
test('parallel Dyson funding saves one contribution and one debit, never a client-supplied stage', async () => {
  await reset();
  const p = freshEmpire();
  const kinds = ['mine', 'refinery', 'factory', 'farm', 'lab'];
  kinds.forEach((b, i) => {
    p.colony.sites[i] = b;
    p.colony.levels[i] = 5;
  });
  p.tech.dyson = 1;
  p.colony.stock.credits = 1000;
  await seed(alice, p);
  const initial = (await read()).body;
  const results = await Promise.all([
    post(initial.account, initial.world, { op: 'dyson', resource: 'credits', amount: 100 }),
    post(initial.account, initial.world, { op: 'dyson', resource: 'credits', amount: 100 }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const after = (await read()).body.account;
  assert.equal(after.profile.colony.stock.credits, 900);
  assert.equal(after.profile.colony.dyson.invested.credits, 100);
  assert.equal(
    (await post(after, initial.world, { op: 'dyson', resource: 'credits', amount: 100, stage: 5 })).status,
    400,
  );
});

test('abandon is owner-only, atomic and version-fenced; last outpost leaves the home and fleet intact', async () => {
  await reset();
  const { body: first } = await read();
  const claimed = await post(first.account, first.world, claim);
  assert.equal(claimed.status, 200);
  const { body: before } = await read();
  const cmd = { op: 'sector', mode: 'abandon', sector: 0, strength: 1 };
  const done = await post(before.account, before.world, cmd);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const { body: after } = await read();
  assert.equal(after.world.sectors[0].relation, 'neutral');
  assert.equal(after.world.sectors[0].garrison, 0);
  assert.equal(after.account.profile.expansionPaused, true);
  assert.deepEqual(after.account.profile.colony.stock, before.account.profile.colony.stock);
  assert.deepEqual(after.account.profile.fleet, before.account.profile.fleet);
  assert.equal(after.account.profile.colony.id, before.account.profile.colony.id);
  assert.equal(after.world.events[0].kind, 'abandon');
  assert.equal((await post(before.account, before.world, cmd)).status, 409);
  assert.equal((await post(after.account, after.world, cmd)).status, 400);
  const reclaim = await post(after.account, after.world, { ...claim, sector: 1 });
  // Abandon does not bypass the existing expedition timer.
  assert.equal(reclaim.status, 400);
});

test('compact public snapshots preserve touched neutral sectors and redact private owners', async () => {
  await reset();
  globalThis.cgUser = null;
  await db.exec('UPDATE colonial_world_sectors SET version=3 WHERE world_id=1 AND id=26109');
  const result = await api.GET(new Request('https://game.test/api/colonial-galaxy?world=1&compact=1'));
  assert.equal(result.status, 200);
  assert.equal(result.body.world.size, 26110);
  assert.equal(result.body.world.sectors.length, 1);
  assert.equal(result.body.world.sectors[0].id, 26109);
  assert.equal(result.body.world.sectors[0].version, 3);
  assert.equal(result.body.account, null);
  assert.ok(!JSON.stringify(result.body).includes(alice));
});

test('public colors are unique per member, stable for guest/owner views and match published ranking', async () => {
  await reset();
  await seed(alice, freshEmpire(0, false));
  await seed(bob, freshEmpire(0, true));
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=0', [alice]);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE id=1', [bob]);
  globalThis.cgUser = null;
  const guest = (await read()).body;
  const colors = guest.world.sectors.slice(0, 2).map((s) => s.color);
  assert.notEqual(colors[0], colors[1]);
  assert.equal(guest.world.leaderboard[0].color, colors[1]);
  globalThis.cgUser = bob;
  const owner = (await read()).body;
  assert.deepEqual(
    owner.world.sectors.slice(0, 2).map((s) => s.color),
    colors,
  );
  assert.equal(owner.world.sectors[1].relation, 'own');
  assert.notEqual(owner.world.sectors[1].color, 0);
  assert.ok(!JSON.stringify(guest.world).includes(alice));
  assert.ok(!JSON.stringify(guest.world).includes(bob));
  assert.match(guest.world.sectors[0].name, /^Закрытый пилот \d+$/);
});

test('coordinator skills are authenticated CAS purchases: concurrent/replayed orders never spend a point twice or leak skills', async () => {
  await reset();
  await seed(alice, freshEmpire(400));
  const initial = (await read()).body;
  const results = await Promise.all([
    post(initial.account, initial.world, { op: 'skill', skill: 'quartermaster' }),
    post(initial.account, initial.world, { op: 'skill', skill: 'quartermaster' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const saved = (await read()).body;
  assert.equal(saved.account.profile.skills.quartermaster, 1);
  assert.equal(saved.account.profile.xp, 400);
  assert.equal(saved.account.version, initial.account.version + 1);
  assert.equal(
    (await post(initial.account, initial.world, { op: 'skill', skill: 'quartermaster' })).status,
    409,
  );
  const learned = await post(saved.account, saved.world, { op: 'skill', skill: 'scientist' });
  assert.equal(learned.status, 200, JSON.stringify(learned.body));
  const after = (await read()).body;
  assert.equal((await post(after.account, after.world, { op: 'skill', skill: 'quartermaster' })).status, 400);
  assert.deepEqual((await read()).body.account, after.account);
  globalThis.cgUser = null;
  const guest = await read();
  assert.equal(guest.body.account, null);
  assert.ok(!JSON.stringify(guest.body).includes('quartermaster'));
});

test('advanced research rejects unmet rank dependencies without debit and permits the exact next rank once unlocked', async () => {
  await reset();
  const p = freshEmpire();
  p.colony.stock.data = 500;
  p.colony.stock.credits = 500;
  await seed(alice, p);
  const initial = (await read()).body;
  const denied = await post(initial.account, initial.world, { op: 'research', tech: 'extraction' });
  assert.equal(denied.status, 400);
  assert.match(denied.body.error, /Экономика.*2/);
  assert.deepEqual((await read()).body.account, initial.account);
  for (let i = 0; i < 2; i++) {
    const current = (await read()).body;
    assert.equal(
      (await post(current.account, current.world, { op: 'research', tech: 'economy' })).status,
      200,
    );
  }
  const unlocked = (await read()).body;
  const result = await post(unlocked.account, unlocked.world, { op: 'research', tech: 'extraction' });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.account.profile.tech.extraction, 1);
  assert.equal(
    result.body.account.profile.colony.stock.data,
    unlocked.account.profile.colony.stock.data - 40,
  );
  assert.equal(
    result.body.account.profile.colony.stock.credits,
    unlocked.account.profile.colony.stock.credits - 160,
  );
});

test('resource flight POST is strict, server-priced and CAS protected without touching world ownership', async () => {
  await reset();
  const initial = (await read()).body;
  const command = { op: 'expedition', mission: 'debris' };
  for (const forged of [{ rewards: { credits: 99999 } }, { returnsAt: 1 }, { supplies: 0 }])
    assert.equal((await post(initial.account, initial.world, { ...command, ...forged })).status, 400);
  const responses = await Promise.all([
    post(initial.account, initial.world, command),
    post(initial.account, initial.world, command),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  const saved = (await read()).body;
  assert.equal(saved.world.revision, initial.world.revision);
  assert.equal(saved.account.profile.expeditions.active.length, 1);
  assert.equal(
    saved.account.profile.colony.stock.supplies,
    initial.account.profile.colony.stock.supplies - 12,
  );
  assert.equal(saved.account.profile.colony.stock.credits, initial.account.profile.colony.stock.credits);
  assert.equal((await post(saved.account, saved.world, command)).status, 400);
});
test('GET credits returned cargo once without advancing economic cursor; old command versions are rejected after arrival', async () => {
  await reset();
  const at = Date.now();
  const p = freshEmpire();
  p.expeditions = {
    nextId: 2,
    active: [
      {
        id: 1,
        mission: 'debris',
        sentAt: at - 300001,
        returnsAt: at - 1,
        supplies: 12,
        rewards: { credits: 60, ore: 20, data: 3 },
        xp: 5,
      },
    ],
    reports: [],
  };
  p.colony.stock.supplies -= 12;
  await seed(alice, p);
  const before = (
    await db.query(
      'SELECT version,extract(epoch FROM next_shift_at)*1000 AS next_ms FROM colonial_world_profiles WHERE user_id=$1',
      [alice],
    )
  ).rows[0];
  const response = await read();
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const saved = response.body.account;
  assert.equal(saved.profile.expeditions.active.length, 0);
  assert.equal(saved.profile.colony.stock.credits, p.colony.stock.credits + 60);
  assert.equal(saved.profile.xp, p.xp + 5);
  assert.equal(saved.version, before.version + 1);
  assert.equal(saved.nextShiftAt, Number(before.next_ms));
  assert.deepEqual((await read()).body.account, saved);
  assert.equal(
    (
      await post({ ...saved, version: before.version }, response.body.world, {
        op: 'expedition',
        mission: 'debris',
      })
    ).status,
    409,
  );
});

test('achievement counters and ranks commit atomically once under racing commands; GET and forged intents cannot award XP or progress', async () => {
  await reset();
  const p = freshEmpire(300);
  p.badges = ['pioneer'];
  p.achievementProgress = { pioneer: 9 };
  await seed(alice, p);
  const initial = (await read()).body;
  for (const forged of [
    { ...claim, achievementProgress: { pioneer: 50 } },
    { op: 'achievement', id: 'pioneer', rank: 3 },
  ])
    assert.equal((await post(initial.account, initial.world, forged)).status, 400);
  const responses = await Promise.all([
    post(initial.account, initial.world, claim),
    post(initial.account, initial.world, claim),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  const saved = (await read()).body.account;
  assert.equal(saved.profile.achievementProgress.pioneer, 10);
  assert.equal(saved.profile.xp, 350);
  assert.deepEqual((await read()).body.account, saved);
  assert.equal(saved.profile.badges.filter((b) => b === 'pioneer').length, 1);
});

test('all five efficiency technologies use strict priced CAS research and persist only authoritative ranks', async () => {
  for (const tech of ['photovoltaics', 'superconductors', 'hydroponics', 'recycling', 'maintenance']) {
    await reset();
    const p = freshEmpire();
    p.colony.stock.credits = 10000;
    p.colony.stock.data = 10000;
    await seed(alice, p);
    const initial = (await read()).body;
    assert.equal(
      (await post(initial.account, initial.world, { op: 'research', tech, efficiency: 99 })).status,
      400,
    );
    assert.equal((await post(initial.account, initial.world, { op: 'research', tech })).status, 400);
    assert.deepEqual((await read()).body.account, initial.account);
    for (const dep of researchDependencies(tech, 1)) p.tech[dep.tech] = dep.rank;
    await db.query('UPDATE colonial_world_profiles SET document=$1 WHERE user_id=$2', [
      JSON.stringify(p),
      alice,
    ]);
    const unlocked = (await read()).body,
      cost = technologyCost(tech, 0);
    const responses = await Promise.all([
      post(unlocked.account, unlocked.world, { op: 'research', tech }),
      post(unlocked.account, unlocked.world, { op: 'research', tech }),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const after = (await read()).body;
    assert.equal(after.account.profile.tech[tech], 1);
    assert.equal(after.account.profile.colony.stock.data, p.colony.stock.data - cost.data);
    assert.equal(after.account.profile.colony.stock.credits, p.colony.stock.credits - cost.credits);
    assert.equal(after.account.profile.colony.efficiency, undefined);
    assert.equal(after.world.revision, initial.world.revision);
    const stored = (await db.query('SELECT document FROM colonial_world_profiles WHERE user_id=$1', [alice]))
      .rows[0].document;
    assert.equal(stored.tech[tech], 1);
    assert.equal(stored.colony.efficiency, undefined);
  }
});

test('financial coordinator skill is a strict CAS purchase with persistent income but no immediate credit grant', async () => {
  await reset();
  const p = freshEmpire(800);
  p.skills = { quartermaster: 1 };
  await seed(alice, p);
  const initial = (await read()).body;
  for (const extra of [{ rank: 3 }, { credits: 99999 }])
    assert.equal(
      (await post(initial.account, initial.world, { op: 'skill', skill: 'financier', ...extra })).status,
      400,
    );
  assert.deepEqual((await read()).body.account, initial.account);
  const results = await Promise.all([
    post(initial.account, initial.world, { op: 'skill', skill: 'financier' }),
    post(initial.account, initial.world, { op: 'skill', skill: 'financier' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  let saved = (await read()).body;
  assert.equal(saved.account.profile.skills.financier, 1);
  assert.equal(saved.account.profile.colony.stock.credits, p.colony.stock.credits);
  assert.equal(saved.account.profile.xp, p.xp);
  assert.equal(saved.world.revision, initial.world.revision);
  for (let rank = 2; rank <= 3; rank++) {
    assert.equal((await post(saved.account, saved.world, { op: 'skill', skill: 'financier' })).status, 200);
    saved = (await read()).body;
    assert.equal(saved.account.profile.skills.financier, rank);
  }
  assert.equal((await post(saved.account, saved.world, { op: 'skill', skill: 'financier' })).status, 400);
  const stored = (await db.query('SELECT document FROM colonial_world_profiles WHERE user_id=$1', [alice]))
    .rows[0].document;
  assert.equal(stored.skills.financier, 3);
  globalThis.cgUser = null;
  const guest = await read();
  assert.equal(guest.body.account, null);
  assert.ok(!JSON.stringify(guest.body).includes('financier'));
});

test('governor skill uses CAS and authoritative ownership for automatic colony credit income', async () => {
  await reset();
  const p = freshEmpire(1000);
  p.skills = { quartermaster: 1, financier: 1 };
  p.colony.stock.supplies = 1000;
  while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
  await seed(alice, p);
  await seed(bob);
  await db.query('UPDATE colonial_world_sectors SET owner=$1 WHERE world_id=1 AND id IN (0,3)', [alice]);
  await db.query('UPDATE colonial_world_sectors SET owner=$1 WHERE world_id=1 AND id=1', [bob]);
  const initial = (await read()).body;
  for (const extra of [{ rank: 3 }, { owned: [0, 1, 2, 3] }, { credits: 9999 }])
    assert.equal(
      (await post(initial.account, initial.world, { op: 'skill', skill: 'governor', ...extra })).status,
      400,
    );
  assert.deepEqual((await read()).body.account, initial.account);
  const results = await Promise.all([
    post(initial.account, initial.world, { op: 'skill', skill: 'governor' }),
    post(initial.account, initial.world, { op: 'skill', skill: 'governor' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const saved = (await read()).body;
  assert.equal(saved.account.profile.skills.governor, 1);
  assert.equal(saved.account.profile.colony.stock.credits, p.colony.stock.credits);
  assert.equal(saved.world.revision, initial.world.revision);
  const forecast = empireProduction(saved.account.profile, [
    { id: 0, development: 1 },
    { id: 3, development: 1 },
  ]);
  assert.equal(forecast.colonialRevenue.credits, 20);
  await db.query('UPDATE colonial_world_profiles SET next_shift_at=$1 WHERE user_id=$2', [
    new Date(Date.now() - 1000).toISOString(),
    alice,
  ]);
  const advanced = (await read()).body;
  assert.equal(advanced.account.profile.colony.cycle, saved.account.profile.colony.cycle + 1);
  assert.equal(advanced.account.profile.colony.stock.credits, p.colony.stock.credits + forecast.net.credits);
  assert.deepEqual((await read()).body.account, advanced.account);
  const stored = (await db.query('SELECT document FROM colonial_world_profiles WHERE user_id=$1', [alice]))
    .rows[0].document;
  assert.equal(stored.skills.governor, 1);
  assert.equal(stored.colony.stock.credits, advanced.account.profile.colony.stock.credits);
});

test('new-colony XP commits once with ownership, unlocks earned skill points and cannot be replayed or farmed by abandonment', async () => {
  await reset();
  const p = freshEmpire(150);
  p.badges = ['pioneer'];
  p.colony.stock.credits = 5000;
  p.colony.stock.alloy = p.colony.stock.parts = 1000;
  await seed(alice, p);
  const initial = (await read()).body;
  for (const extra of [{ xp: 9999 }, { colonizationRewards: [] }, { reward: 9999 }])
    assert.equal((await post(initial.account, initial.world, { ...claim, ...extra })).status, 400);
  const results = await Promise.all([
    post(initial.account, initial.world, claim),
    post(initial.account, initial.world, claim),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const won = results.find((r) => r.status === 200);
  assert.match(won.body.message, /\+50 XP/);
  let saved = (await read()).body;
  assert.equal(saved.account.profile.xp, 200);
  assert.deepEqual(saved.account.profile.colonizationRewards, [0]);
  assert.deepEqual((await read()).body.account, saved.account);
  const bought = await post(saved.account, saved.world, { op: 'skill', skill: 'quartermaster' });
  assert.equal(bought.status, 200, JSON.stringify(bought.body));
  assert.equal(bought.body.account.profile.skills.quartermaster, 1);
  saved = (await read()).body;
  assert.equal((await post(saved.account, saved.world, { ...claim, mode: 'abandon' })).status, 200);
  // Advance only the test fixture's expedition clock, not the production clock or profile reward data.
  await db.query(
    "UPDATE colonial_world_profiles SET document=jsonb_set(document,'{expeditionReadyAt}','0'::jsonb) WHERE world_id=1 AND user_id=$1",
    [alice],
  );
  const abandoned = (await read()).body;
  const reclaimed = await post(abandoned.account, abandoned.world, claim);
  assert.equal(reclaimed.status, 200, JSON.stringify(reclaimed.body));
  assert.equal(reclaimed.body.account.profile.xp, 200);
  assert.ok(!reclaimed.body.message.includes('Бонус новой колонии'));
  const stored = (
    await db.query('SELECT document FROM colonial_world_profiles WHERE world_id=1 AND user_id=$1', [alice])
  ).rows[0].document;
  assert.deepEqual(stored.colonizationRewards, [0]);
  globalThis.cgUser = null;
  const guest = await read();
  assert.equal(guest.body.account, null);
  assert.ok(!JSON.stringify(guest.body).includes('colonizationRewards'));
});


test('old SQL reproduces recurring GET 503 on upgraded auto-expansion; replacement commits once without resetting progress', async () => {
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);
  try {
    for (const config of [
      { expansionDrive: 3, colonyFabrication: 0 },
      { expansionDrive: 4, colonyFabrication: 0 },
      { expansionDrive: 5, colonyFabrication: 2 },
      { expansionDrive: 0, colonyFabrication: 2 },
    ]) {
      await reset();
      const p = freshEmpire(800);
      Object.assign(p.tech, { expansion: 1, ...config });
      p.expansionProgress = config.expansionDrive ? 2 : 5;
      p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
      p.badges = ['pioneer'];
      await seed(alice, p);
      await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0', [
        alice,
      ]);
      const due = new Date(Date.now() - 1000).toISOString();
      await db.query('UPDATE colonial_world_profiles SET next_shift_at=$1 WHERE user_id=$2', [due, alice]);
      const previous = (
        await db.query(
          'SELECT document,version,next_shift_at FROM colonial_world_profiles WHERE user_id=$1',
          [alice],
        )
      ).rows[0];
      await db.exec(readFileSync('supabase/migrations/20261210090000_colonial_administration.sql', 'utf8'));
      const failed = await api.GET(req());
      assert.equal(failed.status, 503);
      assert.equal(failed.headers['Retry-After'], '30');
      assert.deepEqual(warnings.at(-1), [
        '[colonial-galaxy]',
        { operation: 'galaxy-read', stage: 'clock', code: 'P0001' },
      ]);
      assert.ok(!JSON.stringify(failed.body).includes(alice));
      assert.deepEqual(
        (
          await db.query(
            'SELECT document,version,next_shift_at FROM colonial_world_profiles WHERE user_id=$1',
            [alice],
          )
        ).rows[0],
        previous,
      );
      assert.equal(
        (await db.query('SELECT count(*)::int n FROM colonial_world_sectors WHERE owner=$1', [alice])).rows[0]
          .n,
        1,
      );
      await db.exec(readFileSync('supabase/migrations/20261212090000_colonial_expansion_clock.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261213090000_colonial_administration_upgrades.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261214090000_colonial_router_ranks.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261215090000_colonial_exploration_relics.sql', 'utf8'));
      const recovered = await api.GET(req());
      assert.equal(recovered.status, 200, JSON.stringify(recovered.body));
      assert.equal(recovered.body.account.profile.colony.cycle, p.colony.cycle + 1);
      const claims = recovered.body.world.sectors.filter((s) => s.relation === 'own' && s.id !== 0);
      assert.equal(claims.length, 1);
      assert.equal(claims[0].development, 1 + config.colonyFabrication);
      assert.equal(claims[0].version, 2);
      const replay = await api.GET(req());
      assert.equal(replay.status, 200);
      assert.deepEqual(replay.body.account, recovered.body.account);
    }
  } finally {
    console.warn = originalWarn;
    await db.exec(readFileSync('supabase/migrations/20261212090000_colonial_expansion_clock.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261213090000_colonial_administration_upgrades.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261214090000_colonial_router_ranks.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20261215090000_colonial_exploration_relics.sql', 'utf8'));
  }
});

test('colony district intents are strict, owner-only, profile-CAS protected and not exposed in public snapshots', async () => {
  await reset();
  const p=freshEmpire();p.colony.stock={credits:10000,ore:1000,alloy:1000,parts:1000,supplies:1000,data:1000};
  await seed(alice,p);await seed(bob);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0',[alice]);
  const initial=(await read()).body;
  assert.equal((await post(initial.account,initial.world,{op:'outpost',sector:0,module:'science',rank:3})).status,400);
  const responses=await Promise.all([post(initial.account,initial.world,{op:'outpost',sector:0,module:'science'}),post(initial.account,initial.world,{op:'outpost',sector:0,module:'science'})]);
  assert.deepEqual(responses.map((r)=>r.status).sort(),[200,409]);
  const next=(await read()).body;
  assert.equal(next.account.profile.outposts[0].science,1);
  assert.equal(next.account.profile.colony.stock.credits,9880);
  assert.equal(next.world.revision,initial.world.revision);
  assert.equal(next.world.sectors[0].development,1);
  globalThis.cgUser=bob;
  const other=(await read()).body;
  assert.equal(other.world.sectors[0].outposts,undefined);
  assert.equal((await post(other.account,other.world,{op:'outpost',sector:0,module:'science'})).status,400);
  assert.equal((await read()).body.account.profile.outposts,undefined);
});
test('fleet plan API saves only a server-validated owned manifest and rejects duplicate intents by CAS',async()=>{
  await reset();const p=freshEmpire();p.fleet={ships:{frigate:8,cruiser:1,carrier:0,titan:0},queue:[],commanders:[],assigned:null,reports:[]};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0',[alice]);
  const before=(await read()).body;
  const plan={ships:{frigate:3,cruiser:1,carrier:0,titan:0},formation:'screen',home:0};
  assert.equal((await post(before.account,before.world,{op:'fleetPlan',plan:{...plan,ships:{...plan.ships,frigate:9}}})).status,400);
  assert.equal((await post(before.account,before.world,{op:'fleetPlan',plan:{...plan,home:4}})).status,400);
  assert.equal((await post(before.account,before.world,{op:'fleetPlan',plan})).status,200);
  assert.equal((await post(before.account,before.world,{op:'fleetPlan',plan})).status,409);
  const after=(await read()).body;
  assert.deepEqual(after.account.profile.fleet.plan,plan);
  assert.deepEqual(after.account.profile.fleet.ships,p.fleet.ships);
  assert.deepEqual(after.account.profile.colony.stock,p.colony.stock);
});

test('administration modernization uses paid CAS intents; the following authoritative shift applies exactly one improvement', async () => {
  await reset();
  const p=freshEmpire();Object.assign(p.tech,{administration:1,administrationSpeed:4,administrationBuilding:1});
  p.colony.sites[0]='dataCenter';p.colony.sites[1]='solar';p.colony.levels[1]=3;
  p.colony.stock={credits:10000,ore:1000,alloy:1000,parts:1000,supplies:1000,data:1000};
  await seed(alice,p);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1,development=3 WHERE world_id=1 AND id=0',[alice]);
  const initial=(await read()).body;
  assert.equal((await post(initial.account,initial.world,{op:'research',tech:'administrationSpeed',interval:1})).status,400);
  const result=await Promise.all([post(initial.account,initial.world,{op:'research',tech:'administrationSpeed'}),post(initial.account,initial.world,{op:'research',tech:'administrationSpeed'})]);
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  const upgraded=(await read()).body;
  assert.equal(upgraded.account.profile.tech.administrationSpeed,5);
  assert.equal(upgraded.account.profile.colony.stock.data,600);
  await db.query("UPDATE colonial_world_profiles SET next_shift_at=now()-interval '1 second' WHERE world_id=1 AND user_id=$1",[alice]);
  const settled=await read();
  assert.equal(settled.status,200);
  assert.equal(Object.values(settled.body.account.profile.outposts[0]).reduce((a,b)=>a+b,0),1);
  assert.deepEqual((await read()).body.account,settled.body.account);
});

test('all fifteen new civilian contracts persist through the real API and SQL CAS without world mutations', async () => {
  const legacy = new Set(['debris', 'mining', 'salvage', 'survey', 'trade']);
  for (const [mission, definition] of Object.entries(EXPEDITION_MISSIONS)) {
    if (legacy.has(mission)) continue;
    await reset();
    const p = freshEmpire();
    p.colony.stock.supplies = 1000;
    p.tech.logistics = 3;
    p.tech.shipyard = 3;
    p.tech.economy = 4;
    await seed(alice, p);
    const initial = (await read()).body;
    const responses = await Promise.all([
      post(initial.account, initial.world, { op: 'expedition', mission }),
      post(initial.account, initial.world, { op: 'expedition', mission }),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409], mission);
    const saved = (await read()).body;
    const flight = saved.account.profile.expeditions.active[0];
    assert.equal(flight.mission, mission);
    assert.equal(flight.returnsAt - flight.sentAt, definition.minutes * 60000);
    assert.deepEqual(flight.rewards, definition.rewards);
    assert.equal(saved.account.profile.colony.stock.supplies, 1000 - definition.supplies);
    assert.equal(saved.world.revision, initial.world.revision);
    assert.deepEqual(saved.world.sectors, initial.world.sectors);
    assert.equal((await post(initial.account, initial.world, { op: 'expedition', mission })).status, 409);
  }
});

test('flotilla reserve transfer is CAS fenced, rejects forged manifests and never duplicates ships',async()=>{
 await reset();const {freshFleet}=await import('../../src/lib/colonialFleet.ts');const p=freshEmpire();p.fleet=freshFleet();p.fleet.ships.frigate=10;p.fleet.location=4;await seed(alice,p);await db.query('UPDATE colonial_world_sectors SET owner=$1 WHERE world_id=1 AND id=4',[alice]);
 const initial=(await read()).body,command={op:'flotillaCreate',name:'Альфа',sector:4,ships:{frigate:6,cruiser:0,carrier:0,titan:0},formation:'balanced',commander:null};
 const results=await Promise.all([post(initial.account,initial.world,command),post(initial.account,initial.world,command)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const current=(await read()).body;assert.equal(current.account.profile.fleet.ships.frigate,4);assert.equal(current.account.profile.operations.flotillas.length,1);assert.equal(current.account.profile.operations.flotillas[0].ships.frigate,6);
 assert.equal((await post(current.account,current.world,command)).status,400);assert.equal((await post(current.account,current.world,{...command,arrivesAt:0})).status,400);
});
test('storage research purchases all six caps through strict CAS and restores inventory above the old limit',async()=>{
 await reset();const p=freshEmpire();p.tech.logistics=1;p.colony.stock.credits=50000;p.colony.stock.data=50000;await seed(alice,p);
 for(let rank=1;rank<=6;rank++){const before=(await read()).body;const result=await post(before.account,before.world,{op:'research',tech:'warehouse'});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.account.profile.tech.warehouse,rank);}
 await db.query("UPDATE colonial_world_profiles SET document=jsonb_set(document,'{colony,stock,credits}','2500000') WHERE world_id=1 AND user_id=$1",[alice]);const result=await read();assert.equal(result.status,200);assert.equal(result.body.account.profile.colony.stock.credits,2500000);assert.equal(result.body.account.profile.tech.warehouse,6);
});

test('live-round SQL rejects early/skipped rounds and stale participant CAS; browser roles cannot access controller state',async()=>{
 await reset();const {freshFleet}=await import('../../src/lib/colonialFleet.ts'),{advanceCombat}=await import('../../src/lib/colonialFleetCombat.ts');
 const p=freshEmpire(),d=freshEmpire();p.fleet=freshFleet();for(const k in p.colony.stock)p.colony.stock[k]=10000;
 p.operations={nextId:2,flotillas:[{id:1,name:'Штурм',location:0,ships:{frigate:0,cruiser:0,carrier:0,titan:10},formation:'balanced',commander:null}],active:[],history:[]};
 await seed(alice,p);await seed(bob,d);await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=1 WHERE world_id=1 AND id=0',[bob]);await db.query('UPDATE colonial_world_sectors SET owner=$1 WHERE world_id=1 AND id=4',[alice]);
 const before=(await read()).body;assert.equal((await post(before.account,before.world,{op:'flotillaBattle',id:1,sector:0})).status,200);
 const current=(await read()).body,battle=(await db.query('SELECT * FROM colonial_world_combats')).rows[0],defender=(await db.query('SELECT document,version FROM colonial_world_profiles WHERE world_id=1 AND user_id=$1',[bob])).rows[0],snap=(await globalThis.cgService.rpc('colonial_world_snapshot',{p_world_id:1})).data;
 assert.deepEqual(current.world.battles,[0]);assert.ok(!JSON.stringify(current.world).includes(battle.id));
 const step=advanceCombat(current.account.profile,defender.document,battle.state,snap.sectors,alice,battle.state.nextAt);
 const args={p_world:1,p_id:battle.id,p_version:battle.version,p_user:alice,p_expected:current.account.version,p_defender:bob,p_defender_expected:defender.version,p_world_version:snap.revision,p_document:step.profile,p_defender_document:step.defender,p_state:step.state,p_sector:step.sector,p_start:false};
 assert.ok((await globalThis.cgService.rpc('colonial_combat_commit',args)).error);
 assert.equal((await globalThis.cgService.rpc('colonial_combat_commit',{...args,p_expected:0})).data,null);assert.equal((await globalThis.cgService.rpc('colonial_combat_commit',{...args,p_defender_expected:0})).data,null);
 const skipped=structuredClone(step.state);skipped.duel.record.frames.push({...skipped.duel.record.frames[0],round:2});assert.ok((await globalThis.cgService.rpc('colonial_combat_commit',{...args,p_state:skipped})).error);
 const saved=(await db.query('SELECT document,version FROM colonial_world_profiles WHERE world_id=1 AND user_id=$1',[alice])).rows[0];assert.equal(saved.version,current.account.version);assert.equal(saved.document.operations.history.length,0);
 const signature='colonial_combat_commit(integer,uuid,integer,uuid,integer,uuid,integer,bigint,jsonb,jsonb,jsonb,jsonb,boolean)';
 assert.equal((await db.query("SELECT has_function_privilege('authenticated',$1,'EXECUTE') allowed",[signature])).rows[0].allowed,false);
 assert.equal((await db.query("SELECT has_table_privilege('anon','colonial_world_combats','SELECT') allowed")).rows[0].allowed,false);
});

test('sovereign founding is server-gated, CAS-atomic, persisted and publicly projects only visible identity, never political state', async () => {
  await reset();
  const { TECH, restoreEmpire } = await import('../../src/lib/colonialGalaxy.ts');
  const { EMPIRE_SKILLS } = await import('../../src/lib/colonialEmpireSkills.ts');
  const p = freshEmpire();
  p.xp = 100000;
  for (const [k, t] of Object.entries(TECH)) p.tech[k] = t.max;
  p.skills = Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k, t]) => [k, t.max]));
  for (const k in p.colony.stock) p.colony.stock[k] = 3000000;
  await seed(alice, p);
  await db.query(
    'UPDATE colonial_world_sectors SET owner=$1,garrison=2 WHERE world_id=1 AND id<400',
    [alice],
  );
  const identity = {
    name: 'Республика Веги',
    motto: 'Ad astra',
    color: '#abc123',
    crest: { shape: 'hex', division: 'split', symbol: 'sun', accent: '#345abc' },
  };
  const start = (await read()).body,
    command = { op: 'realmFound', identity, capital: 0, constitution: 'federation' };
  const results = await Promise.all([
    post(start.account, start.world, command),
    post(start.account, start.world, command),
  ]);
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.ok(results.some((r) => r.status === 409));
  const saved = (await read()).body;
  assert.equal(saved.account.profile.politics.identity.name, identity.name);
  assert.ok(restoreEmpire(saved.account.profile));
  assert.equal(saved.account.profile.colony.stock.credits, 2500000);
  assert.equal(saved.world.sectors[0].realm.identity.color, identity.color);
  assert.equal(saved.world.sectors[0].color, 0);
  const worldBefore = saved.world;
  const learned = await post(saved.account, saved.world, {
    op: 'politicalLearn',
    node: 'constitution-1-1',
  });
  assert.equal(learned.status, 200, JSON.stringify(learned.body));
  const after = (await read()).body;
  assert.deepEqual(after.account.profile.politics.learned, ['constitution-1-1']);
  assert.equal(after.world.sectors.filter((s) => s.relation === 'own').length, 400);
  assert.equal(after.world.sectors[0].version, worldBefore.sectors[0].version);
  globalThis.cgUser = null;
  let guest = (await read()).body;
  assert.equal(guest.account, null);
  assert.equal(guest.world.sectors[0].realm, undefined);
  assert.ok(!JSON.stringify(guest).includes(identity.name));
  globalThis.cgUser = alice;
  const privateAccount = (await read()).body;
  assert.equal(
    (await post(privateAccount.account, privateAccount.world, { op: 'visibility', visible: true }))
      .status,
    200,
  );
  globalThis.cgUser = null;
  guest = (await read()).body;
  assert.deepEqual(guest.world.sectors[0].realm, { slot: 0, identity, capital: 0 });
  for (const key of [
    'learned',
    'mandate',
    'approval',
    'coalition',
    'edictReady',
    'stock',
    'user_id',
    alice,
  ])
    assert.ok(!JSON.stringify(guest.world.sectors[0]).includes(key));
});


test('sovereign megaconstructions: authoritative max-colony gate, single-charge CAS, persistence, forged-state rejection and owner-only privacy', async () => {
  await reset();
  const { TECH, applyEmpire, restoreEmpire } = await import('../../src/lib/colonialGalaxy.ts');
  const { EMPIRE_SKILLS } = await import('../../src/lib/colonialEmpireSkills.ts');
  const { POLITICAL_NODES } = await import('../../src/lib/colonialPoliticsCatalog.ts');
  const { MEGA_PRICES } = await import('../../src/lib/colonialStateMegasCatalog.ts');
  const p = freshEmpire();
  p.xp = 100000;
  for (const [k,t] of Object.entries(TECH)) p.tech[k]=t.max;
  p.skills=Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k,t])=>[k,t.max]));
  for (const k in p.colony.stock) p.colony.stock[k]=3000000;
  const id=GALAXY.find(s=>!s.special).id;
  const rows=GALAXY.map((s,i)=>({id:s.id,owner:i<400?alice:null,garrison:5,development:3,shieldUntil:0,version:1}));
  const founded=applyEmpire(p,{op:'realmFound',capital:id,constitution:'republic',identity:{name:'Держава мегапроектов',motto:'',color:'#8db8cc',crest:{shape:'shield',division:'cross',symbol:'star',accent:'#dec591'}}},{user:alice,sectors:rows,now:Date.now()}).profile;
  founded.politics.learned=POLITICAL_NODES.map(n=>n.id);
  founded.outposts={[id]:{extraction:3,logistics:3,science:3,bastion:3}};
  founded.visible=true;
  await seed(alice,founded);
  await db.query('UPDATE colonial_world_sectors SET owner=$1,garrison=4,development=3 WHERE world_id=1 AND id<400',[alice]);
  let start=(await read()).body;
  const intent={op:'megaBuild',sector:id,kind:'bank'};
  assert.equal((await post(start.account,start.world,intent)).status,400);
  assert.equal((await read()).body.account.profile.megaprojects,undefined);
  await db.query('UPDATE colonial_world_sectors SET garrison=5 WHERE world_id=1 AND id=$1',[id]);
  start=(await read()).body;
  assert.equal((await post(start.account,start.world,{...intent,principal:999999})).status,400);
  const result=await Promise.all([post(start.account,start.world,intent),post(start.account,start.world,intent)]);
  assert.equal(result.filter(r=>r.status===200).length,1,JSON.stringify(result));
  assert.equal(result.filter(r=>r.status===409).length,1);
  const saved=(await read()).body;
  assert.ok(restoreEmpire(saved.account.profile));
  assert.equal(saved.account.profile.megaprojects.sites[id].type,'bank');
  assert.equal(saved.account.profile.megaprojects.sites[id].progress,0);
  for (const k in MEGA_PRICES.bank) assert.equal(saved.account.profile.colony.stock[k],start.account.profile.colony.stock[k]-MEGA_PRICES.bank[k]);
  assert.ok(!JSON.stringify(saved.world).includes('megaprojects'));
  assert.ok(!JSON.stringify(saved.world).includes('principal'));
  globalThis.cgUser=bob;
  const rival=(await read()).body;
  assert.ok(!JSON.stringify(rival).includes('megaprojects'));
  assert.ok(!JSON.stringify(rival).includes('principal'));
  globalThis.cgUser=null;
  const guest=(await read()).body;
  assert.equal(guest.account,null);
  assert.ok(!JSON.stringify(guest).includes('megaprojects'));
  assert.ok(!JSON.stringify(guest).includes('principal'));
});
