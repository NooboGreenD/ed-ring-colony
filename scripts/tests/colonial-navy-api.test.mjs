import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleFile } from './helpers/bundle.mjs';
import { freshLabSide } from '../../src/lib/colonialBattleLab.ts';
const api = await import(
  await bundleFile({
    entry: 'src/app/api/admin/colonial-battle/route.ts',
    stubs: {
      'next/server': `export const NextResponse={json:(body,init={})=>({body,status:init.status??200,headers:init.headers??{}})};`,
      '@/lib/billing/auth': `export async function requireAdmin(){globalThis.labAuthCalls++;return globalThis.labRole==='admin'?{actor:{userId:'admin',role:'admin'}}:{response:{status:globalThis.labRole?403:401}};}`,
      '@/lib/rateLimit': `export const checkRateLimit=()=>globalThis.labRate;`,
      '@/lib/siteUrl': `export const publicOrigin=()=> 'https://game.test';`,
    },
  })
);
const scenario = () => ({ attacker: freshLabSide(), defender: freshLabSide(), garrison: 3 });
const request = (body = scenario(), headers = {}) =>
  new Request('https://game.test/api/admin/colonial-battle', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
test.beforeEach(() => {
  globalThis.labAuthCalls = 0;
  globalThis.labRole = 'admin';
  globalThis.labRate = true;
});
test.after(() => {
  delete globalThis.labAuthCalls;
  delete globalThis.labRole;
  delete globalThis.labRate;
});
test('sandbox checks authenticated admin before parsing or simulating; role in JSON never grants access', async () => {
  for (const role of [null, 'user', 'moderator', 'support_manager']) {
    globalThis.labRole = role;
    const result = await api.POST(request({ ...scenario(), role: 'admin' }));
    assert.equal(result.status, role ? 403 : 401);
  }
  assert.equal(globalThis.labAuthCalls, 4);
});
test('admin receives deterministic bounded protocol with private no-store cache and no persistence interface', async () => {
  const first = await api.POST(request()),
    second = await api.POST(request());
  assert.equal(first.status, 200);
  assert.equal(first.body.sandbox, true);
  assert.deepEqual(first.body, second.body);
  assert.match(first.headers['Cache-Control'], /no-store/);
  assert.ok(first.body.record.frames.length <= 6);
  assert.equal(first.body.profile, undefined);
  assert.equal(first.body.worldId, undefined);
});
test('sandbox refuses foreign origin, non-JSON, malformed/oversized and unbounded input', async () => {
  assert.equal((await api.POST(request(scenario(), { origin: 'https://evil.test' }))).status, 403);
  assert.equal((await api.POST(request(scenario(), { 'content-type': 'text/plain' }))).status, 415);
  assert.equal((await api.POST(request('{broken'))).status, 400);
  assert.equal((await api.POST(request(' '.repeat(16001)))).status, 413);
  assert.equal((await api.POST(request({ ...scenario(), worldId: 1 }))).status, 400);
  const excessive = scenario();
  excessive.attacker.ships.frigate = 1e9;
  assert.equal((await api.POST(request(excessive))).status, 400);
});
test('sandbox throttles simulation requests and returns no battle result on failure', async () => {
  globalThis.labRate = false;
  const result = await api.POST(request());
  assert.equal(result.status, 429);
  assert.equal(result.body.record, undefined);
});

test('clock GET settlement persists an arrived flotilla with CAS before the next economic shift, exactly once', async () => {
  const { freshEmpire, applyEmpire, GALAXY } = await import('../../src/lib/colonialGalaxy.ts');
  const { freshFleet } = await import('../../src/lib/colonialFleet.ts');
  const sectors = GALAXY.map((s) => ({
    id: s.id,
    owner: [0, 4].includes(s.id) ? 'alice' : null,
    garrison: 0,
    shieldUntil: 0,
    version: 1,
    development: 1,
  }));
  const p = freshEmpire();
  p.fleet = freshFleet();
  p.fleet.ships.frigate = 10;
  p.colony.stock.credits = 10000;
  p.colony.stock.supplies = 10000;
  const moving = applyEmpire(
    p,
    { op: 'fleetMove', sector: 4 },
    { user: 'alice', sectors, now: 1000000 },
  ).profile;
  const at = moving.fleet.voyage.arrivesAt + 1,
    tick = 2000000;
  let state = { version: 1, document: moving, next_shift_at: new Date(tick).toISOString() },
    writes = 0;
  const service = {
    from: () => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      async maybeSingle() {
        return { data: structuredClone(state), error: null };
      },
    }),
    async rpc(name, args) {
      if (name === 'colonial_world_snapshot') return { data: { revision: 1, sectors }, error: null };
      assert.equal(name, 'colonial_world_commit');
      assert.equal(args.p_sector, null);
      assert.equal(args.p_expected, state.version);
      assert.equal(args.p_user, 'alice');
      assert.equal(args.p_world_id, 1);
      writes++;
      state = { ...state, version: state.version + 1, document: structuredClone(args.p_document) };
      return { data: state.version, error: null };
    },
  };
  const clock = await import(await bundleFile({ entry: 'src/lib/colonialGalaxyClock.ts' }));
  const first = await clock.settleEmpireClock(service, 'alice', at, 1),
    second = await clock.settleEmpireClock(service, 'alice', at + 100, 1);
  assert.equal(first.account.profile.fleet.location, 4);
  assert.equal(first.account.profile.fleet.voyage, undefined);
  assert.equal(first.account.profile.fleet.ships.frigate, 10);
  assert.equal(first.account.nextShiftAt, tick);
  assert.equal(first.shifts, 0);
  assert.equal(second.account.version, first.account.version);
  assert.equal(writes, 1);
});
