import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  missions,
  startRun,
  step,
  directions,
  distance,
  walkable,
  marker,
  clearLine,
  sees,
  danger,
  detected,
  hidden,
  advanceSecurity,
  posKey,
  replay,
  restore,
  newCampaign,
  recordWin,
  unlocked,
  SAVE_KEY,
  MAX_ACTIONS,
  legalAction,
} from '../../src/lib/quiet-step/engine.ts';
const solutions = JSON.parse(
  readFileSync('scripts/tests/fixtures/quiet-step-solutions.json', 'utf8'),
);
const arena = (extra = {}) => ({
  id: 'test',
  number: '00',
  title: 'Test',
  place: 'Test',
  target: 'Test',
  brief: 'Test',
  par: 50,
  grid: ['#########', '#E.....V#', '#.......#', '#...#...#', '#.......#', '#K..T...#', '#########'],
  guards: [],
  cameras: [],
  ...extra,
});

test('three maps have unique markers, rectangular boundaries, connected floors and legal contiguous patrols', () => {
  assert.equal(missions.length, 3);
  for (const m of missions) {
    assert.equal(
      m.grid.every((row) => row.length === m.grid[0].length),
      true,
    );
    for (const char of ['E', 'V', 'K', 'T'])
      assert.equal(m.grid.join('').split(char).length - 1, 1);
    for (let y = 0; y < m.grid.length; y++)
      for (let x = 0; x < m.grid[0].length; x++)
        if (x === 0 || y === 0 || x === m.grid[0].length - 1 || y === m.grid.length - 1)
          assert.equal(m.grid[y][x], '#');
    const queue = [marker(m, 'E')],
      visited = new Set(queue.map(posKey));
    for (let i = 0; i < queue.length; i++)
      for (const d of [
        { x: 0, y: 1 },
        { x: 0, y: -1 },
        { x: 1, y: 0 },
        { x: -1, y: 0 },
      ]) {
        const p = { x: queue[i].x + d.x, y: queue[i].y + d.y };
        if (walkable(m, p) && !visited.has(posKey(p))) {
          queue.push(p);
          visited.add(posKey(p));
        }
      }
    assert.equal(
      visited.size,
      m.grid
        .join('')
        .split('')
        .filter((c) => c !== '#').length,
    );
    for (const g of m.guards)
      for (let i = 0; i < g.route.length; i++) {
        assert.ok(walkable(m, g.route[i]));
        assert.equal(distance(g.route[i], g.route[(i + 1) % g.route.length]), 1);
      }
    assert.equal(detected(m, startRun(m), marker(m, 'E')), false);
  }
});
for (const m of missions)
  test(`operation ${m.id} is winnable within ghost rank and replays deterministically`, () => {
    const a = replay(m, solutions[m.id]),
      b = replay(m, solutions[m.id]);
    assert.equal(a.valid, true);
    assert.equal(a.run.status, 'won');
    assert.deepEqual(a, b);
    assert.ok(a.run.turn <= m.par);
    assert.equal(a.run.smokeCharges, 2);
    assert.equal(a.run.noiseCharges, 2);
  });

test('invalid moves, out-of-range actions and empty interactions never spend a turn or mutate state', () => {
  const m = arena(),
    s = startRun(m),
    copy = structuredClone(s);
  for (const a of [
    { type: 'move', dir: 'up' },
    { type: 'move', dir: 'left' },
    { type: 'interact' },
    { type: 'distract', target: { x: 7, y: 5 } },
    { type: 'distract', target: { x: 0, y: 0 } },
    { type: 'nonsense' },
    { type: 'move', dir: 'diagonal' },
  ]) {
    const result = step(m, s, a);
    assert.equal(result.accepted, false);
    assert.equal(result.run, s);
    assert.ok(result.message);
  }
  assert.deepEqual(s, copy);
});

test('valid actions advance exactly one enemy turn, guards face their movement and cameras rotate clockwise', () => {
  const m = arena({
    guards: [
      {
        id: 'g',
        route: [
          { x: 3, y: 2 },
          { x: 4, y: 2 },
        ],
        facing: 'up',
      },
    ],
    cameras: [{ pos: { x: 7, y: 5 }, facing: 'up' }],
  });
  let s = startRun(m);
  const initial = structuredClone(s);
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.turn, 1);
  assert.deepEqual(s.guards[0].pos, { x: 4, y: 2 });
  assert.equal(s.guards[0].facing, 'right');
  assert.equal(s.cameraDirs[0], 'right');
  s = step(m, s, { type: 'wait' }).run;
  assert.deepEqual(s.guards[0].pos, { x: 3, y: 2 });
  assert.equal(s.guards[0].facing, 'left');
  assert.equal(s.cameraDirs[0], 'down');
  assert.equal(s.turn, 2);
  assert.deepEqual(startRun(m), initial);
});

test('walls block vision, cones point forward and range is bounded', () => {
  const m = arena(),
    source = { x: 4, y: 2 };
  assert.ok(sees(m, source, 'up', { x: 4, y: 1 }));
  assert.ok(!sees(m, source, 'up', { x: 4, y: 4 }));
  assert.ok(!clearLine(m, source, { x: 4, y: 4 }));
  assert.ok(!sees(m, source, 'right', { x: 3, y: 2 }));
  assert.ok(!sees(m, source, 'right', { x: 5, y: 4 }));
  assert.ok(sees(m, source, 'left', { x: 1, y: 2 }));
  assert.ok(!sees(m, { x: 7, y: 1 }, 'left', { x: 2, y: 1 }));
  assert.ok(!clearLine(m, { x: 3, y: 2 }, { x: 5, y: 4 }));
  assert.ok(!walkable(m, { x: 1.5, y: 2 }));
  assert.ok(!walkable(m, { x: -1, y: 2 }));
  assert.ok(!walkable(m, { x: 999, y: 2 }));
});

test('projection equals security after waiting, without mutating current state', () => {
  for (const m of missions) {
    const s = startRun(m),
      copy = structuredClone(s),
      prediction = advanceSecurity(m, s),
      actual = step(m, s, { type: 'wait' }).run;
    assert.deepEqual(prediction.guards, actual.guards);
    assert.deepEqual(prediction.cameraDirs, actual.cameraDirs);
    assert.deepEqual(s, copy);
  }
});

test('stepping into occupied guard tiles and swapping with guards cannot bypass capture', () => {
  const m = arena({
    guards: [
      {
        id: 'g',
        route: [
          { x: 4, y: 2 },
          { x: 5, y: 2 },
        ],
        facing: 'right',
      },
    ],
  });
  for (const player of [
    { x: 3, y: 2 },
    { x: 5, y: 2 },
  ]) {
    const s = { ...startRun(m), player };
    const a = { type: 'move', dir: player.x === 3 ? 'right' : 'left' };
    assert.equal(step(m, s, a).run.status, 'caught');
  }
});

test('a guard moving onto the player catches even when smoke blocks vision', () => {
  const m = arena({
    guards: [
      {
        id: 'g',
        route: [
          { x: 4, y: 2 },
          { x: 5, y: 2 },
        ],
        facing: 'right',
      },
    ],
  });
  const s = { ...startRun(m), player: { x: 5, y: 2 } };
  assert.equal(step(m, s, { type: 'smoke' }).run.status, 'caught');
});

test('smoke protects precisely three actions including deployment, stays in place and consumes charges', () => {
  const m = arena({ guards: [{ id: 'g', route: [{ x: 5, y: 2 }], facing: 'left' }] });
  let s = { ...startRun(m), player: { x: 2, y: 2 } };
  s = step(m, s, { type: 'smoke' }).run;
  assert.equal(s.status, 'playing');
  assert.equal(s.smokeCharges, 1);
  assert.equal(s.smoke.ttl, 2);
  assert.equal(hidden(s, { x: 3, y: 2 }), true);
  assert.equal(hidden(s, { x: 3, y: 3 }), false);
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.status, 'playing');
  assert.equal(s.smoke.ttl, 1);
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.status, 'playing');
  assert.equal(s.smoke, null);
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.status, 'caught');
  const empty = { ...startRun(arena()), smokeCharges: 0 };
  assert.equal(step(arena(), empty, { type: 'smoke' }).accepted, false);
});

test('noise uses pathfinding, spends one charge, lasts three actions and returns guards to patrol', () => {
  const m = arena({
    guards: [
      {
        id: 'g',
        route: [
          { x: 6, y: 4 },
          { x: 7, y: 4 },
        ],
        facing: 'right',
      },
    ],
  });
  let s = startRun(m);
  s = step(m, s, { type: 'distract', target: { x: 3, y: 3 } }).run;
  assert.equal(s.noiseCharges, 1);
  assert.equal(s.noise.ttl, 2);
  assert.equal(s.guards[0].investigating, true);
  assert.deepEqual(s.guards[0].pos, { x: 5, y: 4 });
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.noise.ttl, 1);
  s = step(m, s, { type: 'move', dir: 'down' }).run;
  assert.equal(s.noise, null);
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.guards[0].investigating, false);
});

test('noise cannot be thrown through a wall or farther than four and does not affect camera rotation', () => {
  const m = arena({ cameras: [{ pos: { x: 7, y: 5 }, facing: 'up' }] }),
    s = { ...startRun(m), player: { x: 4, y: 2 } };
  assert.equal(step(m, s, { type: 'distract', target: { x: 4, y: 4 } }).accepted, false);
  const result = step(m, s, { type: 'distract', target: { x: 3, y: 2 } });
  assert.equal(result.accepted, true);
  assert.equal(result.run.cameraDirs[0], 'right');
  assert.equal(
    step(m, { ...s, noiseCharges: 0 }, { type: 'distract', target: s.player }).accepted,
    false,
  );
});

test('key is picked up by walking; vault needs the key and adjacency; terminal disables cameras permanently', () => {
  const m = arena();
  let s = startRun(m);
  s = { ...s, player: { x: 1, y: 4 } };
  s = step(m, s, { type: 'move', dir: 'down' }).run;
  assert.equal(s.key, true);
  s = { ...s, player: { x: 6, y: 1 } };
  assert.equal(step(m, { ...s, key: false }, { type: 'interact' }).accepted, false);
  s = step(m, s, { type: 'interact' }).run;
  assert.equal(s.loot, true);
  assert.equal(step(m, s, { type: 'interact' }).accepted, false);
  s = { ...s, player: { x: 4, y: 4 } };
  s = step(m, s, { type: 'interact' }).run;
  assert.equal(s.camerasOff, true);
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.camerasOff, true);
});

test('exit requires loot and security still acts on the escape turn; finished runs reject new actions', () => {
  const m = arena();
  let s = startRun(m);
  s = step(m, s, { type: 'wait' }).run;
  assert.equal(s.status, 'playing');
  s = { ...s, player: { x: 2, y: 1 }, loot: true, key: true };
  const win = step(m, s, { type: 'move', dir: 'left' }).run;
  assert.equal(win.status, 'won');
  assert.equal(step(m, win, { type: 'wait' }).accepted, false);
  const watched = arena({ guards: [{ id: 'g', route: [{ x: 3, y: 1 }], facing: 'left' }] });
  const caught = step(
    watched,
    { ...startRun(watched), player: { x: 1, y: 2 }, key: true, loot: true },
    { type: 'move', dir: 'up' },
  ).run;
  assert.equal(caught.status, 'caught');
});

test('danger rendering and detection agree for every walkable tile, including smoke and disabled cameras', () => {
  for (const m of missions)
    for (const off of [false, true]) {
      const s = { ...startRun(m), camerasOff: off, smoke: { pos: { x: 3, y: 3 }, ttl: 2 } },
        d = danger(m, s);
      for (let y = 0; y < m.grid.length; y++)
        for (let x = 0; x < m.grid[0].length; x++) {
          const p = { x, y };
          if (walkable(m, p)) assert.equal(d.has(posKey(p)), detected(m, s, p));
        }
    }
});

test('replay rejects malformed, impossible, oversized and post-completion logs', () => {
  for (const actions of [
    null,
    {},
    [{ type: 'hacked' }],
    [{ type: 'move', dir: 'up' }],
    Array(MAX_ACTIONS + 1).fill({ type: 'wait' }),
    [...solutions.first, { type: 'wait' }],
  ])
    assert.equal(replay(missions[0], actions).valid, false);
  for (const action of [
    null,
    {},
    12,
    { type: 'move', dir: '__proto__' },
    { type: 'distract', target: null },
    { type: 'distract', target: { x: 1.1, y: 2 } },
  ])
    assert.equal(legalAction(action), false);
});

test('undo is exact replay of the prefix, including charges and enemy state', () => {
  const m = missions[0];
  const actions = [
    { type: 'move', dir: 'down' },
    { type: 'smoke' },
    { type: 'distract', target: { x: 2, y: 2 } },
  ];
  const first = replay(m, actions.slice(0, -1)).run,
    full = replay(m, actions).run;
  assert.equal(full.noiseCharges, 1);
  assert.equal(first.noiseCharges, 2);
  assert.deepEqual(replay(m, actions.slice(0, -1)).run, first);
});

test('campaign unlocks sequentially and records only successful shorter paths', () => {
  let c = newCampaign();
  assert.equal(unlocked(c, 1), false);
  assert.equal(recordWin(c), c);
  c = recordWin({ ...c, actions: solutions.first });
  assert.ok(c.completions.first);
  assert.equal(unlocked(c, 1), true);
  assert.equal(unlocked(c, 2), false);
  const prior = c.completions.first;
  const longer = [...Array(12).fill({ type: 'wait' }), ...solutions.first];
  assert.equal(replay(missions[0], longer).run.status, 'won');
  assert.equal(recordWin({ ...c, actions: longer }).completions.first, prior);
  c = recordWin({ ...c, actions: solutions.first });
  assert.equal(c.completions.first, prior);
  c = recordWin({ ...c, missionId: 'archive', actions: solutions.archive });
  assert.equal(unlocked(c, 2), true);
  c = recordWin({ ...c, missionId: 'penthouse', actions: solutions.penthouse });
  assert.equal(Object.keys(c.completions).length, 3);
  assert.equal(restore(JSON.stringify(c)).invalid, false);
  assert.deepEqual(restore(JSON.stringify(c)).campaign, c);
});

test('fresh/partial/caught saves round-trip; restore reconstructs the active win instead of trusting flags', () => {
  assert.deepEqual(restore(null), { campaign: newCampaign(), invalid: false });
  for (const c of [
    newCampaign(),
    { ...newCampaign(), actions: solutions.first.slice(0, 8) },
    {
      ...newCampaign(),
      actions: [
        { type: 'move', dir: 'down' },
        { type: 'move', dir: 'down' },
        ...Array(4).fill({ type: 'move', dir: 'right' }),
      ],
    },
    { ...newCampaign(), actions: solutions.first },
  ]) {
    const restored = restore(JSON.stringify(c));
    assert.equal(restored.invalid, false);
    assert.deepEqual(restored.campaign, recordWin(c));
  }
  assert.match(SAVE_KEY, /quiet-step/);
});

test('corrupt, forged, locked or future campaigns are reported, never silently accepted', () => {
  for (const raw of [
    '{',
    'null',
    '[]',
    'false',
    JSON.stringify({ ...newCampaign(), version: 9 }),
    JSON.stringify({ ...newCampaign(), missionId: 'penthouse' }),
    JSON.stringify({ ...newCampaign(), actions: null }),
    JSON.stringify({ ...newCampaign(), completions: { archive: solutions.archive } }),
    JSON.stringify({ ...newCampaign(), completions: { first: [] } }),
    JSON.stringify({ ...newCampaign(), tutorialRead: 'yes' }),
    JSON.stringify({ ...newCampaign(), actions: [{ type: 'move', dir: 'up' }] }),
  ]) {
    const result = restore(raw);
    assert.equal(result.invalid, true, raw);
    assert.deepEqual(result.campaign, newCampaign());
  }
});

test('game has no account/network/galaxy dependencies; catalogue stays renderer-free', () => {
  for (const p of [
    'src/lib/quiet-step/engine.ts',
    'src/components/QuietStep/QuietStep.tsx',
    'src/components/QuietStep/Board.tsx',
  ])
    assert.doesNotMatch(
      readFileSync(p, 'utf8'),
      /supabase|GalaxyGame|fetch\(|setInterval\(|Math\.random\(/,
    );
  assert.doesNotMatch(readFileSync('src/app/mini-games/page.tsx', 'utf8'), /import .*QuietStep/);
});

// Re-theming must not invalidate action logs created before the orbital HUD.
test('orbital presentation keeps the original v1 maps, patrols, cameras and rank thresholds', () => {
  const rules = missions.map(({ id, grid, guards, cameras, par }) => ({
    id,
    grid,
    guards,
    cameras,
    par,
  }));
  assert.equal(
    createHash('sha256').update(JSON.stringify(rules)).digest('hex'),
    '908034017fe2e38d31cb7e93676ae14a0d95d771f7ea1749d415c089e60edfdc',
  );
  assert.equal(newCampaign().version, 1);
  assert.equal(SAVE_KEY, 'ed-ring:quiet-step:v1');
  assert.deepEqual(
    missions.map((m) => m.place),
    ['Кориолис «Контур»', 'Оцеллус «Вектор»', 'Орбис «Аврора»'],
  );
});
