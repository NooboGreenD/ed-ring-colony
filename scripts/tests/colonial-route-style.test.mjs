import test from 'node:test';
import assert from 'node:assert/strict';
import { COLONY_LINK_BRIGHTNESS, COLONY_LINK_OPACITY, STANDARD_ROUTE_OPACITY } from '../../src/lib/colonialRouteStyle.ts';
import { localRoutePath } from '../../src/lib/colonialGalaxyRender.ts';
import { GALAXY_ROUTES } from '../../src/lib/colonialGalaxyMap.ts';
test('persistent colony links use only 4.5% opacity emphasis in both renderers', () => {
  assert.equal(COLONY_LINK_BRIGHTNESS, 1.045);
  for (const mode of ['svg', 'scene']) {
    const ratio = COLONY_LINK_OPACITY[mode] / STANDARD_ROUTE_OPACITY[mode];
    assert.ok(Math.abs(ratio - 1.045) < 1e-12);
  }
});
test('ordinary SVG routes can exclude persistent links to avoid doubling their brightness', () => {
  const [a, b] = GALAXY_ROUTES[0];
  const sight = new Set([a, b]);
  const normal = localRoutePath(a, [a, b], 4, sight);
  assert.ok(normal.startsWith('M'));
  assert.equal(localRoutePath(a, [a, b], 4, sight, () => true), '');
  assert.equal(localRoutePath(a, [a, b], 4, sight, () => false), normal);
});
