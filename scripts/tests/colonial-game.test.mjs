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
} from '../../src/lib/colonialGame.ts';

const build = (site, building) => ({ type: 'build', site, building });
const advance = { type: 'advance' };
function run(state, action) {
  const before = JSON.stringify(state);
  const result = play(state, action);
  assert.equal(result.error, null, `${JSON.stringify(action)}: ${result.error}`);
  assert.equal(JSON.stringify(state), before, 'input state is immutable');
  assert.notEqual(result.state, state);
  assert.ok(restoreGame(JSON.stringify(result.state)), 'every reachable state is restorable');
  return result.state;
}

test('new mission has isolated resources, two commands and six empty sectors', () => {
  const a = newGame();
  const b = newGame();
  assert.deepEqual(a, b);
  a.stock.alloy = 0;
  a.sites[0] = 'solar';
  assert.equal(b.stock.alloy, 44);
  assert.equal(b.sites[0], null);
  assert.equal(b.actions, 2);
  assert.equal(SITES.length, 6);
  assert.equal(status(b), 'playing');
  assert.deepEqual(production(b), { credits: 12, alloy: 2, supplies: -2 });
});

test('construction consumes the exact cost and one command; power applies immediately', () => {
  let s = run(newGame(), build(0, 'solar'));
  assert.deepEqual(s.stock, { credits: 95, alloy: 34, supplies: 32 });
  assert.equal(s.actions, 1);
  assert.equal(powerBalance(s), 9);
  s = run(s, build(2, 'mine'));
  assert.equal(s.actions, 0);
  assert.equal(powerBalance(s), 7);
  assert.deepEqual(production(s), { credits: 12, alloy: 11, supplies: -2 });
  assert.match(actionError(s, { type: 'convoy', cargo: 'alloy' }), /Лимит/);
  s = run(s, advance);
  assert.equal(s.actions, 2);
  assert.equal(s.cycle, 2);
  assert.equal(s.stock.alloy, 33);
});

test('invalid, unaffordable, occupied and unpowered builds are atomic no-ops', () => {
  const poor = newGame();
  poor.stock.credits = 0;
  const occupied = run(newGame(), build(0, 'solar'));
  const power = run(newGame(), build(1, 'relay'));
  for (const [state, action] of [
    [newGame(), build(-1, 'mine')],
    [newGame(), build(1.5, 'solar')],
    [newGame(), build(0, 'relay')],
    [newGame(), build(1, 'solar')],
    [newGame(), build(0, 'bogus')],
    [newGame(), build(0, '__proto__')],
    [newGame(), build(0, 'constructor')],
    [poor, build(0, 'solar')],
    [occupied, build(0, 'solar')],
    [power, build(3, 'relay')],
    [newGame(), { type: 'convoy', cargo: 'token' }],
    [newGame(), { type: 'bogus' }],
  ]) {
    const before = JSON.stringify(state);
    const result = play(state, action);
    assert.ok(result.error);
    assert.equal(result.state, state);
    assert.equal(JSON.stringify(state), before);
  }
});

test('convoys arrive immediately, cost credits and use a command, not real carrier stock', () => {
  const s = run(newGame(), { type: 'convoy', cargo: 'supplies' });
  assert.equal(s.stock.credits, 100);
  assert.equal(s.stock.supplies, 52);
  assert.equal(s.actions, 1);
  const a = run(s, { type: 'convoy', cargo: 'alloy' });
  assert.equal(a.stock.alloy, 62);
  assert.equal(a.actions, 0);
});

test('forecast is deterministic and end-cycle production applies exactly once', () => {
  for (let seed = 0; seed < 30; seed++) {
    const s = newGame(seed);
    const event = nextEvent(s);
    assert.deepEqual(nextEvent(newGame(seed)), event);
    const n = run(s, advance);
    assert.equal(n.stock.credits, s.stock.credits + 12 + (event.stock.credits ?? 0));
    assert.equal(n.stock.alloy, s.stock.alloy + 2 + (event.stock.alloy ?? 0));
    assert.equal(n.stock.supplies, s.stock.supplies - 2 + (event.stock.supplies ?? 0));
    assert.equal(n.integrity, Math.min(100, 100 + event.integrity));
  }
});

test('starvation cannot make resources negative; repair is paid and capped', () => {
  const s = newGame();
  s.stock.supplies = 0;
  const n = run(s, advance);
  const shortage = Math.max(0, 2 - (nextEvent(s).stock.supplies ?? 0));
  assert.equal(n.stock.supplies, 0);
  assert.equal(n.integrity, Math.max(0, 100 + nextEvent(s).integrity - shortage * 4));
  const repaired = run(n, { type: 'repair' });
  assert.equal(repaired.integrity, Math.min(100, n.integrity + 20));
  assert.equal(repaired.stock.credits, n.stock.credits - 15);
  assert.equal(repaired.stock.alloy, n.stock.alloy - 5);
  assert.ok(actionError(newGame(), { type: 'repair' }));
});

test('deadline and failed colony freeze commands; no rewards leak into the project', () => {
  let s = newGame();
  for (let c = 0; c < 12; c++) s = run(s, advance);
  assert.equal(status(s), 'lost');
  assert.equal(s.cycle, 13);
  assert.equal(play(s, advance).state, s);
  const dead = newGame();
  dead.integrity = 0;
  assert.equal(status(dead), 'lost');
  assert.ok(actionError(dead, { type: 'repair' }));
});

test('default mission is winnable with an actual logistics strategy before the deadline', () => {
  let s = run(run(newGame(), build(0, 'solar')), build(2, 'mine'));
  s = run(s, advance);
  while (s.cycle <= 12 && status(s) === 'playing') {
    const relay = [1, 3, 5].find((i) => !s.sites[i]);
    // First prioritise a winning build; otherwise order supplies before starvation.
    if (relay !== undefined && !actionError(s, build(relay, 'relay')) && s.stock.supplies >= 16)
      s = run(s, build(relay, 'relay'));
    if (status(s) !== 'playing') break;
    if (s.stock.supplies < 15 && !actionError(s, { type: 'convoy', cargo: 'supplies' }))
      s = run(s, { type: 'convoy', cargo: 'supplies' });
    if (powerBalance(s) < 3 && !s.sites[4] && !actionError(s, build(4, 'solar')))
      s = run(s, build(4, 'solar'));
    if (status(s) === 'playing') s = run(s, advance);
  }
  assert.equal(status(s), 'won', JSON.stringify(s));
  assert.ok(s.cycle <= 12);
  assert.ok(s.stock.supplies >= 8 && s.integrity >= 50);
  assert.ok(actionError(s, advance));
});

test('save parser rejects corrupt, oversized, incompatible or structurally invalid data', () => {
  assert.ok(restoreGame(JSON.stringify(newGame())));
  for (const raw of [
    '',
    'null',
    '[]',
    '{',
    'x'.repeat(30001),
    ...[
      { schema: 9 },
      { cycle: 0 },
      { cycle: 14 },
      { actions: -1 },
      { actions: 3 },
      { seed: -1 },
      { integrity: 101 },
      { stock: { credits: -1, alloy: 4, supplies: 3 } },
      { sites: ['relay', null, null, null, null, null] },
      { sites: ['bogus'] },
      { sites: [['solar'], null, null, null, null, null] },
      { journal: [{ cycle: 1, text: 'x'.repeat(601) }] },
      { sites: [null, 'relay', null, 'relay', null, null] },
    ].map((patch) => JSON.stringify({ ...newGame(), ...patch })),
  ])
    assert.equal(restoreGame(raw), null, raw.slice(0, 150));
});

test('route is noindex and unlisted; simulation is free of project APIs and credentials', () => {
  const page = readFileSync('src/app/ColonialGame/page.tsx', 'utf8');
  assert.match(page, /index: false, follow: false/);
  for (const path of ['src/components/Sidebar.tsx', 'src/components/MobileNav.tsx']) {
    assert.ok(!readFileSync(path, 'utf8').includes('/ColonialGame'));
  }
  const source =
    readFileSync('src/lib/colonialGame.ts', 'utf8') +
    readFileSync('src/components/ColonialGame/ColonialGame.tsx', 'utf8');
  assert.ok(!/\bfetch\s*\(|supabase|setInterval|requestAnimationFrame/.test(source));
  assert.equal(GAME_SAVE_KEY, 'edrc-colonial-game-v1');
});
