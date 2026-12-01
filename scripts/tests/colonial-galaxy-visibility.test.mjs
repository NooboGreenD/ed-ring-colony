import test from 'node:test';
import assert from 'node:assert/strict';
import { galaxyVisibility, galaxyFogPixels, GALAXY_DUST } from '../../src/lib/colonialGalaxyVisibility.ts';
import { GALAXY, GALAXY_NEIGHBORS, STARTER_IDS } from '../../src/lib/colonialGalaxyMap.ts';
import { localRoutePath } from '../../src/lib/colonialGalaxyRender.ts';

test('vision is graph distance at most three, including colonies and cycles but not a fourth hop', () => {
  const graph = [[1], [0,2,5], [1,3], [2,4], [3], [1]];
  assert.deepEqual([...galaxyVisibility([0], graph, [])].sort(), [0,1,2,3,5]);
  assert.ok(!galaxyVisibility([0], graph, []).has(4));
  assert.deepEqual([...galaxyVisibility([0,4,4], graph, [])].sort(), [0,1,2,3,4,5]);
  assert.deepEqual([...galaxyVisibility([], graph, [0,4])], [0,4]);
});
test('real galaxy vision matches independent BFS and shrinks without retained exploration', () => {
  const sources = [0, 2000, 15000];
  const visible = galaxyVisibility(sources);
  const distance = new Map(sources.map((id) => [id,0]));
  const queue = [...sources];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i], d = distance.get(id);
    if (d === 3) continue;
    for (const n of GALAXY_NEIGHBORS[id]) if (!distance.has(n)) { distance.set(n, d+1); queue.push(n); }
  }
  assert.deepEqual([...visible].sort((a,b)=>a-b), [...distance.keys()].sort((a,b)=>a-b));
  assert.equal(visible.size < GALAXY.length, true);
  const lost = galaxyVisibility([0]);
  assert.ok([...visible].some((id) => !lost.has(id)));
  assert.deepEqual([...galaxyVisibility([])], STARTER_IDS);
  const before = [...visible];
  galaxyVisibility([23000]);
  assert.deepEqual([...visible], before);
});
test('fog texture is bounded and deterministic; holes correspond to the revealed graph sources', () => {
  const visible = galaxyVisibility([0]);
  const pixels = galaxyFogPixels(visible);
  assert.equal(pixels.length, 384*384*4);
  assert.deepEqual(pixels, galaxyFogPixels(visible));
  assert.equal(pixels.some((v,i) => i%4===0 && v>0), true);
  assert.equal(pixels.some((v,i) => i%4===0 && v===0), true);
  assert.ok(pixels.every((v,i) => i%4!==3 || v===255));
  assert.equal(galaxyFogPixels(new Set()).filter((_,i)=>i%4===0).some(Boolean), false);
  assert.equal(GALAXY_DUST.length,22);
  assert.ok(GALAXY_DUST.every((c) => Number.isFinite(c.x) && c.rx > c.ry));
});
test('routes never reveal an edge whose endpoint is outside vision', () => {
  const visible = new Set([0]);
  assert.equal(localRoutePath(0, [0, ...GALAXY_NEIGHBORS[0]], 16, visible), '');
  visible.add(GALAXY_NEIGHBORS[0][0]);
  const path = localRoutePath(0, [...visible], 16, visible);
  assert.ok(path.length > 0);
  assert.ok(!path.includes('undefined'));
});
