import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import {
  GALAXY,
  GALAXY_SIZE,
  GALAXY_ROUTES,
  systemPosition,
  adjacent,
  freshEmpire,
  applyEmpire,
} from '../../src/lib/colonialGalaxy.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
test('26110 spiral systems preserve historical ID coordinates and resources', () => {
  assert.equal(GALAXY_SIZE, 26110);
  let i = 0;
  for (let q = -4; q <= 4; q++)
    for (let r = -4; r <= 4; r++) {
      const radius = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (radius > 4) continue;
      const s = GALAXY[i];
      assert.equal(s.id, i);
      assert.equal(s.q, q);
      assert.equal(s.r, r);

      assert.equal(s.richness, 1 + (i % 3));
      assert.equal(s.resource, ['ore', 'alloy', 'parts', 'supplies'][i % 4]);
      i++;
    }
  assert.equal(i, 61);
  assert.equal(new Set(GALAXY.map((s) => `${s.q}/${s.r}`)).size, 26110);
  assert.equal(GALAXY[630].name, 'Рубеж 631');
  assert.ok(GALAXY[2610].gateway);
});
test('denser galaxy has a thicker but still thin 3D disk with aligned system positions', () => {
  let above = 0, below = 0, maxHeight = 0;
  for (const s of GALAXY) {
    const previousHeight = Math.sin(s.id * 12.9898) * (0.25 + s.radial * 0.45);
    assert.equal(s.height, previousHeight * 3.5);
    assert.deepEqual(systemPosition(s.id), [s.x / 14, s.height, s.y / 14]);
    maxHeight = Math.max(maxHeight, Math.abs(s.height));
    if (s.height > 1) above++;
    if (s.height < -1) below++;
  }
  assert.ok(above > GALAXY_SIZE * 0.2 && below > GALAXY_SIZE * 0.2,
    'stars occupy both sides of the disk instead of a nearly flat sheet');
  assert.ok(maxHeight > 2.4 && maxHeight <= 2.45,
    'increase depth without turning the spiral disk into a ball');
});
test('linear-size route graph is connected, symmetric in reachability and has no duplicate or nonadjacent links', () => {
  assert.ok(GALAXY_ROUTES.length < 3 * GALAXY_SIZE);
  const graph = Array.from({ length: GALAXY_SIZE }, () => []);
  const keys = new Set();
  for (const [a, b] of GALAXY_ROUTES) {
    assert.ok(adjacent(a, b));
    const key = [a, b].sort((a, b) => a - b).join('/');
    assert.ok(!keys.has(key));
    keys.add(key);
    graph[a].push(b);
    graph[b].push(a);
  }
  const seen = new Set([0]),
    queue = [0];
  for (const a of queue)
    for (const b of graph[a])
      if (!seen.has(b)) {
        seen.add(b);
        queue.push(b);
      }
  assert.equal(seen.size, 26110);
  assert.ok(GALAXY.every((s) => systemPosition(s.id).every(Number.isFinite)));
  assert.ok(
    new Set(GALAXY.map((s) => systemPosition(s.id)[1])).size > 600,
    'real visual depth, not a flat SVG',
  );
});
test('new edge IDs support real claims and strict protocol boundaries; internal new systems still require a route', () => {
  const sectors = GALAXY.map((s) => ({ id: s.id, owner: null, garrison: 0, shieldUntil: 0, version: 1 }));
  const action = { version: 0, worldVersion: 1, op: 'sector', mode: 'claim', strength: 1, sector: 2610 };
  const cmd = parseGalaxyCommand(action).command;
  const r = applyEmpire(freshEmpire(), cmd, { user: 'alice', sectors, now: 1000000 });
  assert.equal(r.sector.id, 2610);
  assert.equal(r.sector.owner, 'alice');
  assert.equal(r.profile.colony.stock.credits, 260);
  assert.throws(() => parseGalaxyCommand({ ...action, sector: 26110 }));
  const inner = GALAXY.find((s) => s.id >= 61 && !s.gateway);
  assert.throws(
    () => applyEmpire(freshEmpire(), { ...cmd, sector: inner.id }, { user: 'alice', sectors, now: 1000000 }),
    /маршрута/,
  );
});
test('SQL expansion preserves existing owners/profiles/shields/ranks, extends RLS-protected IDs and fences stale orders', async () => {
  const db = new PGlite();
  const user = 'aaaaaaaa-1111-4111-8111-111111111111';
  try {
    await db.exec(
      `CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);INSERT INTO auth.users VALUES('${user}');CREATE TABLE public.public_profiles(id uuid PRIMARY KEY,cmdr_name text);`,
    );
    for (const path of ['20261202090000_colonial_game.sql', '20261203090000_colonial_galaxy.sql'])
      await db.exec(readFileSync('supabase/migrations/' + path, 'utf8'));
    const profile = freshEmpire(800, true);
    await db.query('SELECT colonial_game_commit($1,0,$2)', [user, JSON.stringify(profile)]);
    await db.query(
      `UPDATE colonial_galaxy_sectors SET owner=$1,garrison=4,development=3,version=7,shield_until='2030-01-01' WHERE id=60`,
      [user],
    );
    const before = (await db.query('SELECT * FROM colonial_galaxy_sectors WHERE id=60')).rows[0];
    await db.exec(readFileSync('supabase/migrations/20261204090000_colonial_galaxy_expansion.sql', 'utf8'));
    assert.deepEqual((await db.query('SELECT * FROM colonial_galaxy_sectors WHERE id=60')).rows[0], before);
    assert.deepEqual(
      (await db.query('SELECT document FROM colonial_game_profiles')).rows[0].document,
      profile,
    );
    assert.equal((await db.query('SELECT count(*)::int n FROM colonial_galaxy_sectors')).rows[0].n, 631);
    assert.equal((await db.query('SELECT colonial_galaxy_snapshot() s')).rows[0].s.revision, 2);
    assert.equal(
      (
        await db.query('SELECT colonial_galaxy_commit($1,1,1,$2,NULL,NULL) v', [
          user,
          JSON.stringify(profile),
        ])
      ).rows[0].v,
      null,
    );
    const target = { id: 630, owner: user, garrison: 1, development: 1, shieldUntil: 0, version: 2 };
    assert.equal(
      (
        await db.query('SELECT colonial_galaxy_commit($1,1,2,$2,$3,$4) v', [
          user,
          JSON.stringify(profile),
          JSON.stringify(target),
          'claim',
        ])
      ).rows[0].v,
      2,
    );
    await assert.rejects(db.query('INSERT INTO colonial_galaxy_sectors(id) VALUES(631)'), /check constraint/);
    await db.exec('SET ROLE authenticated');
    await assert.rejects(db.query('SELECT * FROM colonial_galaxy_sectors'), /permission denied/);
    await db.exec('RESET ROLE');
  } finally {
    await db.close();
  }
});
