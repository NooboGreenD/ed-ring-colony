import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { bundleFile } from './helpers/bundle.mjs';

const { default: StationEmblem } = await import(
  await bundleFile({
    entry: 'src/components/QuietStep/StationEmblem.tsx',
    external: ['react', 'react-dom/server'],
  })
);

test('orbital HUD renders three distinct local station silhouettes without external artwork', () => {
  const silhouettes = ['coriolis', 'ocellus', 'orbis'].map((kind) =>
    renderToStaticMarkup(createElement(StationEmblem, { kind })),
  );
  assert.equal(new Set(silhouettes).size, 3);
  for (const svg of silhouettes) {
    assert.match(svg, /<svg[^>]*viewBox="0 0 180 130"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /<path/);
    assert.doesNotMatch(svg, /<script|<image|https?:|<foreignObject/);
  }
});
