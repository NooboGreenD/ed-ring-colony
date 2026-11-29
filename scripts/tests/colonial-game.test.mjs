import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  newGame,
  play,
  actionError,
  production,
  powerBalance,
  status,
  nextEvent,
  restoreGame,
  GAME_SAVE_KEY,
  SITES,
  BUILDINGS,
  objectives,
  commissionError,
  marketPrice,
  idleSites,
} from '../../src/lib/colonialGame.ts';
import { completedColony, strategy } from './helpers/colonialStrategy.mjs';
const advance = { type: 'advance' };
function run(s, a) {
  const before = JSON.stringify(s);
  const r = play(s, a);
  assert.equal(r.error, null, JSON.stringify(a) + ': ' + r.error);
  assert.equal(JSON.stringify(s), before);
  assert.ok(restoreGame(JSON.stringify(r.state)), 'reachable save must restore');
  return r.state;
}
test('v2 starts with twelve sectors, four orders, six resources and independent immutable state', () => {
  const a = newGame(),
    b = newGame();
  assert.deepEqual(a, b);
  assert.equal(SITES.length, 12);
  assert.equal(a.actions, 4);
  assert.equal(a.schema, 2);
  assert.equal(GAME_SAVE_KEY, 'edrc-colonial-game-v2');
  a.stock.ore = 0;
  assert.equal(b.stock.ore, 30);
  assert.deepEqual(production(b), { credits: 35, ore: 0, alloy: 0, parts: 0, supplies: -6, data: 0 });
  assert.equal(status(b), 'playing');
});
test('construction charges once, reserves the sector and only produces after commissioning shift', () => {
  let s = run(newGame(), { type: 'build', site: 1, building: 'mine' });
  assert.equal(s.stock.alloy, 61);
  assert.equal(s.sites[1], null);
  assert.equal(s.construction[0].eta, 2);
  assert.equal(s.actions, 3);
  assert.match(actionError(s, { type: 'build', site: 1, building: 'mine' }), /занят/);
  s = run(s, advance);
  assert.equal(s.stock.ore, 30);
  assert.equal(s.construction[0].eta, 1);
  s = run(s, advance);
  assert.equal(s.sites[1], 'mine');
  assert.equal(s.stock.ore, 30);
  s = run(s, advance);
  assert.equal(s.stock.ore, 38);
});
test('ordered production consumes actual ore and alloy; a missing input idles the entire facility', () => {
  let s = newGame();
  s.sites[0] = 'solar';
  s.sites[1] = 'mine';
  s.sites[2] = 'refinery';
  s.sites[3] = 'factory';
  s.stock.ore = 0;
  s.stock.alloy = 0;
  const d = production(s);
  assert.equal(d.ore, 2);
  assert.equal(d.alloy, 2);
  assert.equal(d.parts, 3);
  assert.deepEqual(idleSites(s), []);
  s.sites[1] = null;
  assert.deepEqual(idleSites(s), [2, 3]);
  assert.equal(production(s).parts, 0);
  assert.equal(production(s).alloy, 0);
});
test('blackouts stop consumers, upkeep remains; conservation and demolition can recover a deadlock', () => {
  let s = newGame();
  s.sites[0] = 'refinery';
  s.sites[1] = 'factory';
  s.sites[2] = 'mine';
  s.sites[3] = 'lab';
  assert.equal(powerBalance(s), -2);
  assert.equal(production(s).data, 0);
  assert.equal(production(s).credits, 20);
  s = run(s, { type: 'toggle', site: 0 });
  assert.equal(powerBalance(s), 1);
  assert.ok(production(s).ore > 0);
  s = run(s, { type: 'demolish', site: 1 });
  assert.equal(s.sites[1], null);
  assert.equal(s.stock.alloy, 84);
});
test('upgrades scale cost, power, output, inputs and upkeep; cannot exceed rank three', () => {
  let s = newGame();
  s.sites[1] = 'mine';
  s = run(s, { type: 'upgrade', site: 1 });
  assert.equal(s.levels[1], 2);
  assert.equal(production(s).ore, 16);
  assert.equal(powerBalance(s), 4);
  assert.equal(s.stock.alloy, 61);
  s = run(s, { type: 'upgrade', site: 1 });
  assert.equal(s.stock.alloy, 33);
  assert.equal(production(s).ore, 24);
  assert.match(actionError(s, { type: 'upgrade', site: 1 }), /Максимальный/);
});
test('trade is delayed, price locked, capacity bounded; terminal only affects newly dispatched flights', () => {
  let s = newGame();
  const credits = s.stock.credits;
  const cost = marketPrice(s, 'parts', 'buy') * 10;
  s = run(s, { type: 'trade', cargo: 'parts', direction: 'buy' });
  assert.equal(s.stock.parts, 20);
  assert.equal(s.stock.credits, credits - cost);
  assert.equal(s.freight[0].eta, 2);
  s.sites[0] = 'port';
  s = run(s, advance);
  assert.equal(s.stock.parts, 20);
  assert.equal(s.freight[0].eta, 1);
  s = run(s, advance);
  assert.equal(s.stock.parts, 30);
  s = run(s, { type: 'trade', cargo: 'parts', direction: 'sell' });
  assert.equal(s.stock.parts, 20);
  assert.equal(s.freight[0].eta, 1);
  const payment = s.freight[0].quantity;
  const cash = s.stock.credits;
  const income = production(s).credits;
  const event = nextEvent(s);
  s = run(s, advance);
  assert.equal(s.stock.credits, cash + income + event.credits + payment);
  s.freight = Array.from({ length: 4 }, () => ({ cargo: 'ore', quantity: 10, eta: 2 }));
  assert.match(actionError(s, { type: 'trade', cargo: 'ore', direction: 'buy' }), /слота/);
});
test('contracts consume cargo exactly once and never mint duplicate rewards', () => {
  let s = newGame();
  s.stock.ore = 36;
  const cash = s.stock.credits;
  s = run(s, { type: 'contract', contract: 0 });
  assert.equal(s.stock.ore, 0);
  assert.equal(s.stock.credits, cash + 100);
  assert.deepEqual(s.contracts, [0]);
  const r = play(s, { type: 'contract', contract: 0 });
  assert.ok(r.error);
  assert.equal(r.state, s);
});
test('orders are limited, waiting is explicit and the forecast is deterministic', () => {
  let s = newGame();
  for (let i = 0; i < 4; i++) s = run(s, { type: 'trade', cargo: 'ore', direction: 'buy' });
  assert.equal(s.actions, 0);
  assert.ok(actionError(s, { type: 'build', site: 0, building: 'solar' }));
  const e = nextEvent(s);
  assert.deepEqual(e, nextEvent(structuredClone(s)));
  s = run(s, advance);
  assert.equal(s.actions, 4);
  assert.equal(s.cycle, 2);
});
test('stable shifts count only completed sustainable production, starvation resets the streak', () => {
  let s = newGame();
  s.sites[0] = 'farm';
  s = run(s, advance);
  assert.equal(s.stability, 1);
  s = run(s, advance);
  assert.equal(s.stability, 2);
  s.sites[1] = 'factory';
  s.stock.alloy = 0;
  s = run(s, advance);
  assert.equal(s.stability, 0);
  s.stock.supplies = 0;
  s.sites[0] = null;
  s = run(s, advance);
  assert.ok(s.integrity < 100);
  assert.ok(s.stock.supplies >= 0);
});
test('a real production strategy wins after a longer expedition in every scenario', () => {
  for (const seed of [731, 732, 733, 0, 1, 2, 456, 999]) {
    const s = completedColony(seed);
    assert.equal(status(s), 'won');
    assert.ok(s.cycle >= 18 && s.cycle <= 36);
    assert.ok(objectives(s).every((g) => g.met));
    assert.equal(s.construction.length, 0);
    assert.ok(restoreGame(JSON.stringify(s)));
    assert.equal(s.contracts.length, 2);
    assert.ok(s.stock.data > 0);
  }
});
test('completion is explicit; on final shift commissioning succeeds but advancing expires the mission', () => {
  const s = completedColony();
  s.outcome = 'playing';
  s.reason = '';
  s.cycle = 36;
  s.actions = 0;
  assert.equal(commissionError(s), null);
  assert.equal(status(s), 'playing');
  assert.equal(run(s, { type: 'commission' }).outcome, 'won');
  const expired = run(s, advance);
  assert.equal(expired.outcome, 'lost');
  assert.equal(expired.cycle, 37);
  assert.match(expired.reason, /Срок истёк/);
  assert.equal(play(expired, { type: 'commission' }).state, expired);
});
test('every objective blocks acceptance independently; no premature, unpowered, unfinished or posthumous wins', () => {
  const good = completedColony();
  good.outcome = 'playing';
  good.reason = '';
  for (const mutate of [
    (s) => (s.cycle = 17),
    (s) => (s.sites[9] = null),
    (s) => (s.enabled[9] = false),
    (s) => (s.contracts = []),
    (s) => (s.stock.data = 0),
    (s) => (s.stock.parts = 0),
    (s) => (s.stock.supplies = 0),
    (s) => (s.integrity = 59),
    (s) => (s.stability = 2),
    (s) => (s.enabled[0] = false),
  ]) {
    const s = structuredClone(good);
    mutate(s);
    assert.ok(actionError(s, { type: 'commission' }));
    assert.equal(play(s, { type: 'commission' }).state, s);
  }
  const pending = structuredClone(good);
  pending.sites[11] = null;
  pending.construction = [{ site: 11, building: 'relay', eta: 1 }];
  assert.match(commissionError(pending), /строительства/);
  const dead = structuredClone(good);
  dead.integrity = 0;
  assert.ok(actionError(dead, { type: 'commission' }));
  assert.equal(restoreGame(JSON.stringify(dead)), null);
});
test('terminal states reject ALL further commands, never leave a won colony editable', () => {
  for (const s of [completedColony(), { ...newGame(), outcome: 'lost', cycle: 37, reason: 'deadline' }])
    for (const a of [
      { type: 'advance' },
      { type: 'commission' },
      { type: 'repair' },
      { type: 'toggle', site: 0 },
      { type: 'trade', cargo: 'ore', direction: 'buy' },
    ]) {
      const r = play(s, a);
      assert.ok(r.error);
      assert.equal(r.state, s);
    }
});
test('save validation rejects v1, forged terminal outcome, duplicate queues and malformed nested fields', () => {
  const s = newGame();
  assert.ok(restoreGame(JSON.stringify(s)));
  for (const patch of [
    { schema: 1 },
    { seed: -1 },
    { cycle: 38 },
    { actions: 5 },
    { stock: { ...s.stock, data: Infinity } },
    { outcome: 'won' },
    {
      construction: [
        { site: 0, building: 'solar', eta: 1 },
        { site: 0, building: 'solar', eta: 1 },
      ],
    },
    { sites: Array(12).fill('__proto__') },
    { enabled: [] },
    { levels: Array(12).fill(4) },
    { contracts: [0, 0] },
    { freight: [{ cargo: 'data', quantity: 2, eta: 1 }] },
    { journal: [{ cycle: 37, text: 'future' }] },
  ])
    assert.equal(restoreGame(JSON.stringify({ ...s, ...patch })), null, JSON.stringify(patch));
  for (const raw of ['null', '{}', '[]', 'broken', 'x'.repeat(50001)]) assert.equal(restoreGame(raw), null);
});
test('unlisted page stays hidden and noindex, engine stays isolated from project economy', () => {
  assert.match(readFileSync('src/app/ColonialGame/page.tsx', 'utf8'), /index: false/);
  for (const file of ['src/components/Sidebar.tsx', 'src/components/MobileNav.tsx']) {
    try {
      assert.ok(!readFileSync(file, 'utf8').includes('/ColonialGame'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  assert.ok(!readFileSync('src/lib/colonialGame.ts', 'utf8').includes('supabase'));
});

test('an unpowered or conserved terminal cannot accelerate newly dispatched freight', () => {
  let s = newGame();
  s.sites[0] = 'port';
  s.sites[1] = 'factory';
  s.levels[1] = 3;
  assert.ok(powerBalance(s) < 0);
  s = run(s, { type: 'trade', cargo: 'ore', direction: 'buy' });
  assert.equal(s.freight[0].eta, 2);
  s = run(s, { type: 'toggle', site: 1 });
  s = run(s, { type: 'toggle', site: 0 });
  s = run(s, { type: 'trade', cargo: 'ore', direction: 'buy' });
  assert.equal(s.freight[1].eta, 2);
});
