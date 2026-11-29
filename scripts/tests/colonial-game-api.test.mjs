import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { bundleFile } from './helpers/bundle.mjs';
import { pgliteClient } from './helpers/pgliteSupabase.mjs';
import { actionError, powerBalance, status } from '../../src/lib/colonialGame.ts';
import { freshProfile } from '../../src/lib/colonialGameProgression.ts';
const alice = 'aaaaaaaa-1111-4111-8111-111111111111';
const bob = 'bbbbbbbb-1111-4111-8111-111111111111';
const db = new PGlite();
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES ('${alice}'),('${bob}');
CREATE TABLE public.public_profiles(id uuid PRIMARY KEY,cmdr_name text,email text);
INSERT INTO public_profiles VALUES ('${alice}','Alice','secret-a@example.test'),('${bob}','Bob','secret-b@example.test');`);
await db.exec(readFileSync('supabase/migrations/20261202090000_colonial_game.sql', 'utf8'));
const state = { db, userId: alice, log: [] };
globalThis.cgService = pgliteClient(state);
globalThis.cgUser = alice;
globalThis.cgRate = true;
const api = await import(
  await bundleFile({
    entry: 'src/app/api/colonial-game/route.ts',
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
async function reset() {
  await db.exec('TRUNCATE colonial_game_profiles');
  globalThis.cgUser = alice;
  globalThis.cgRate = true;
  state.log.length = 0;
}
const req = (payload, headers = {}) =>
  new Request(
    'https://game.test/api/colonial-game',
    payload
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(payload),
        }
      : undefined,
  );
async function send(account, command) {
  const response = await api.POST(req({ version: account.version, ...command }));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.account;
}
const read = () => api.GET(req());
const build = (site, building) => ({ type: 'build', site, building });
const move = (account, action) => send(account, { op: 'action', runId: account.profile.run.id, action });

test('API: real project auth required even in development; private no-store responses', async () => {
  await reset();
  globalThis.cgUser = null;
  const response = await read();
  assert.equal(response.status, 401);
  assert.equal((await api.POST(req({ version: 0, op: 'start', mode: 'ranked' }))).status, 401);
  assert.match(response.headers['Cache-Control'], /private, no-store/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM colonial_game_profiles')).rows[0].n, 0);
});

test('API: server creates mission; forged user, state, score and seed are rejected', async () => {
  await reset();
  let a = (await read()).body.account;
  assert.equal(a.version, 0);
  assert.equal(a.profile.visible, false);
  for (const patch of [{ user_id: bob }, { state: { xp: 9999 } }, { xp: 9999 }, { score: 9999 }, { seed: 1 }])
    assert.equal((await api.POST(req({ version: 0, op: 'start', mode: 'ranked', ...patch }))).status, 400);
  a = await send(a, { op: 'start', mode: 'ranked' });
  assert.equal(a.profile.run.state.seed, 731);
  assert.equal(a.profile.run.state.stock.credits, 120);
  a = await move(a, build(0, 'solar'));
  assert.equal(a.profile.run.state.stock.credits, 95);
  assert.deepEqual(a.profile.badges, ['builder']);
  assert.equal((await db.query('SELECT user_id FROM colonial_game_profiles')).rows[0].user_id, alice);
});

test('API/DB: concurrent commands and duplicate retries commit only once', async () => {
  await reset();
  const initial = (await read()).body.account;
  const starts = await Promise.all([
    api.POST(req({ version: 0, op: 'start', mode: 'ranked' })),
    api.POST(req({ version: 0, op: 'start', mode: 'ranked' })),
  ]);
  assert.deepEqual(starts.map((r) => r.status).sort(), [200, 409]);
  const a = starts.find((r) => r.status === 200).body.account;
  const payload = { version: a.version, op: 'action', runId: a.profile.run.id, action: build(0, 'solar') };
  const results = await Promise.all([api.POST(req(payload)), api.POST(req(payload))]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await api.POST(req(payload))).status, 409);
  const now = (await read()).body.account;
  assert.equal(now.profile.run.state.stock.credits, 95);
  assert.equal(now.profile.run.metrics.builds, 1);
  assert.equal(now.version, a.version + 1);
  assert.equal(initial.version, 0);
});

test('API: actual winning sequence awards XP once and publishes only opt-in ranked summaries', async () => {
  await reset();
  let a = await send((await read()).body.account, { op: 'start', mode: 'ranked' });
  a = await move(a, build(0, 'solar'));
  a = await move(a, build(2, 'mine'));
  a = await move(a, { type: 'advance' });
  let winningPayload;
  async function act(action) {
    const payload = { version: a.version, op: 'action', runId: a.profile.run.id, action };
    const response = await api.POST(req(payload));
    assert.equal(response.status, 200, JSON.stringify(response.body));
    a = response.body.account;
    if (status(a.profile.run.state) === 'won') winningPayload = payload;
  }
  while (status(a.profile.run.state) === 'playing' && a.profile.run.state.cycle <= 12) {
    let s = a.profile.run.state;
    const relay = [1, 3, 5].find((i) => !s.sites[i]);
    if (relay !== undefined && !actionError(s, build(relay, 'relay')) && s.stock.supplies >= 16)
      await act(build(relay, 'relay'));
    if (status(a.profile.run.state) !== 'playing') break;
    s = a.profile.run.state;
    if (s.stock.supplies < 15 && !actionError(s, { type: 'convoy', cargo: 'supplies' }))
      await act({ type: 'convoy', cargo: 'supplies' });
    s = a.profile.run.state;
    if (powerBalance(s) < 3 && !s.sites[4] && !actionError(s, build(4, 'solar')))
      await act(build(4, 'solar'));
    if (status(a.profile.run.state) === 'playing') await act({ type: 'advance' });
  }
  assert.equal(status(a.profile.run.state), 'won');
  assert.ok(winningPayload);
  assert.equal(a.profile.wins, 1);
  assert.equal(a.profile.completed, 1);
  assert.ok(a.profile.xp >= 200);
  assert.ok(a.profile.bestScore > 1000);
  assert.ok(a.profile.badges.includes('ranked'));
  const xp = a.profile.xp;
  assert.equal((await api.POST(req(winningPayload))).status, 409);
  assert.equal(
    (
      await api.POST(
        req({ version: a.version, op: 'action', runId: a.profile.run.id, action: { type: 'advance' } }),
      )
    ).status,
    400,
  );
  assert.equal((await read()).body.account.profile.xp, xp);
  assert.deepEqual((await read()).body.leaderboard, []);
  a = await send(a, { op: 'visibility', visible: true });
  let board = (await read()).body.leaderboard;
  assert.equal(board.length, 1);
  assert.equal(board[0].name, 'Alice');
  assert.equal(board[0].isYou, true);
  assert.ok(!JSON.stringify(board).includes(alice));
  assert.ok(!JSON.stringify(board).includes('email'));
  globalThis.cgUser = bob;
  const other = await read();
  assert.equal(other.body.account.version, 0);
  board = other.body.leaderboard;
  assert.equal(board[0].isYou, false);
  assert.ok(
    !JSON.stringify(other.body).includes(a.profile.run.id),
    'other players cannot read the private run',
  );
  // Another authenticated user cannot act on Alice's run via its ID.
  assert.equal(
    (await api.POST(req({ version: 0, op: 'action', runId: a.profile.run.id, action: { type: 'advance' } })))
      .status,
    400,
  );
  globalThis.cgUser = alice;
  a = await send(a, { op: 'upgrade', perk: 'logistics' });
  assert.equal(a.profile.upgrades.logistics, 1);
  a = await send(a, { op: 'start', mode: 'campaign' });
  assert.equal(a.profile.run.state.stock.credits, 135);
  a = await send(a, { op: 'start', mode: 'ranked' });
  assert.equal(a.profile.run.state.stock.credits, 120);
  a = await send(a, { op: 'visibility', visible: false });
  assert.deepEqual((await read()).body.leaderboard, []);
});

test('API: invalid content, cross-origin mutations, oversized body and rate limits fail closed', async () => {
  await reset();
  assert.equal(
    (await api.POST(req({ version: 0, op: 'abandon' }, { origin: 'https://evil.test' }))).status,
    403,
  );
  assert.equal(
    (await api.POST(req({ version: 0, op: 'abandon' }, { 'content-type': 'text/plain' }))).status,
    415,
  );
  assert.equal((await api.POST(req({ version: 0, op: 'abandon', data: 'x'.repeat(9000) }))).status, 400);
  globalThis.cgRate = false;
  assert.equal((await read()).status, 429);
  assert.equal((await api.POST(req({ version: 0, op: 'start', mode: 'ranked' }))).status, 429);
});

test('DB: browser roles cannot read/write progress or call the reward commit RPC', async () => {
  await reset();
  const profile = freshProfile();
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`SET ROLE ${role}`);
    await assert.rejects(db.query('SELECT * FROM colonial_game_profiles'), /permission denied/);
    await assert.rejects(
      db.query('SELECT colonial_game_commit($1,0,$2)', [alice, JSON.stringify(profile)]),
      /permission denied/,
    );
    await assert.rejects(
      db.query('INSERT INTO colonial_game_profiles(user_id,version,document) VALUES ($1,1,$2)', [
        alice,
        JSON.stringify(profile),
      ]),
      /permission denied/,
    );
    await db.exec('RESET ROLE');
  }
});

test('DB: failed CAS and invalid document never partially apply XP or mission state', async () => {
  await reset();
  await db.query('SELECT colonial_game_commit($1,0,$2)', [alice, JSON.stringify(freshProfile())]);
  const modified = freshProfile();
  modified.xp = 9000;
  assert.equal(
    (await db.query('SELECT colonial_game_commit($1,0,$2) AS v', [alice, JSON.stringify(modified)])).rows[0]
      .v,
    null,
  );
  const bad = { ...modified, xp: -1 };
  await assert.rejects(db.query('SELECT colonial_game_commit($1,1,$2)', [alice, JSON.stringify(bad)]));
  const row = (await db.query('SELECT version,xp,document FROM colonial_game_profiles')).rows[0];
  assert.equal(row.version, 1);
  assert.equal(row.xp, 0);
  assert.equal(row.document.run, null);
});

test('API: unavailable storage is 503, never a fabricated local account or fake ranking', async () => {
  await reset();
  const service = globalThis.cgService;
  globalThis.cgService = {
    from() {
      throw new Error('database unavailable');
    },
  };
  try {
    assert.equal((await read()).status, 503);
    assert.equal((await api.POST(req({ version: 0, op: 'start', mode: 'ranked' }))).status, 503);
  } finally {
    globalThis.cgService = service;
  }
});

test('DB: service role can commit; deleting an account cascades its private game profile', async () => {
  await reset();
  await db.exec('SET ROLE service_role');
  try {
    const result = await db.query('SELECT colonial_game_commit($1,0,$2) AS v', [
      bob,
      JSON.stringify(freshProfile()),
    ]);
    assert.equal(result.rows[0].v, 1);
  } finally {
    await db.exec('RESET ROLE');
  }
  await db.query('DELETE FROM auth.users WHERE id=$1', [bob]);
  assert.equal(
    (await db.query('SELECT count(*)::int AS n FROM colonial_game_profiles WHERE user_id=$1', [bob])).rows[0]
      .n,
    0,
  );
});

test('API: configured public origin remains valid behind Docker/nginx, forged forwarded host does not', async () => {
  await reset();
  const publicUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://edringcolony.ru';
  const request = new Request('http://0.0.0.0:3000/api/colonial-game', {
    method: 'POST',
    headers: { origin: publicUrl, 'content-type': 'application/json' },
    body: JSON.stringify({ version: 0, op: 'start', mode: 'ranked' }),
  });
  assert.equal((await api.POST(request)).status, 200);
  assert.equal(
    (
      await api.POST(
        req({ version: 0, op: 'abandon' }, { origin: 'https://evil.test', 'x-forwarded-host': 'evil.test' }),
      )
    ).status,
    403,
  );
});
