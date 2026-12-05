import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { bundleFile } from './helpers/bundle.mjs';
import { translations, SUPPORTED_LOCALES } from '../../src/lib/i18n/translations.ts';

const catalogue = await import(
  await bundleFile({
    entry: 'src/app/mini-games/page.tsx',
    external: ['react', 'react-dom/server', '/last-train/*'],
    stubs: {
      'next/link': `import React from 'react'; export default function Link({children,prefetch,...props}) {return React.createElement('a',props,children);}`,
      '@/lib/i18n/server': `export async function getServerI18n(){return {t:globalThis.miniGameTranslate};}`,
    },
  })
);
test.after(() => {
  delete globalThis.miniGameTranslate;
});

test('mini-games catalogue renders a real launch link and metadata in every supported language', async () => {
  const keys = Object.keys(translations.ru).filter((key) => key.startsWith('miniGames.'));
  assert.ok(keys.length >= 10);
  for (const locale of SUPPORTED_LOCALES) {
    for (const key of ['nav.miniGames', ...keys]) {
      assert.equal(typeof translations[locale][key], 'string', `${locale}:${key}`);
      assert.ok(translations[locale][key].trim());
    }
    globalThis.miniGameTranslate = (key) => translations[locale][key];
    const html = renderToStaticMarkup(await catalogue.default());
    assert.match(html, /href="\/ColonialGame"/);
    assert.match(html, /href="\/LastTrain"/);
    assert.match(html, /href="\/QuietStep"/);
    assert.match(html, /href="\/EmergencyCircuit"/);
    assert.match(html, /href="\/FrontierCommand"/);
    assert.match(html, /aria-labelledby="frontier-command-title"/);
    assert.ok(html.includes(translations[locale]["miniGames.commandAccess"]));
    assert.match(html, /aria-labelledby="emergency-circuit-title"/);
    assert.ok(html.includes(translations[locale]['miniGames.powerAccess']));
    assert.match(html, /aria-labelledby="quiet-step-title"/);
    assert.ok(html.includes(translations[locale]['miniGames.heistAccess']));
    assert.match(html, /aria-labelledby="last-train-title"/);
    assert.ok(html.includes(translations[locale]['miniGames.detectiveAccess']));
    assert.match(html, /<article[^>]*aria-labelledby="colonial-game-title"/);
    assert.ok(html.includes(translations[locale]['miniGames.title']));
    const metadata = await catalogue.generateMetadata();
    assert.ok(metadata.title.includes(translations[locale]['miniGames.title']));
    assert.equal(metadata.description, translations[locale]['miniGames.intro']);
    assert.doesNotMatch(html, /<canvas|<iframe|target="_blank"/);
  }
});

test('catalogue is discoverable from shared navigation and does not initialize game services', () => {
  const sidebar = readFileSync('src/components/Sidebar.tsx', 'utf8');
  assert.match(sidebar, /href: '\/mini-games', translation: 'nav\.miniGames'/);
  const page = readFileSync('src/app/mini-games/page.tsx', 'utf8');
  assert.doesNotMatch(
    page,
    /import .*GalaxyGame|import .*LastTrain|import .*QuietStep|import .*EmergencyCircuit|import .*FrontierCommand|supabase|fetch\(|setInterval\(/,
  );
  assert.match(page, /prefetch=\{false\}/);
});
