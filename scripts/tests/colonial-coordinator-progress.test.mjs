import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import { coordinatorProgress } from '../../src/lib/colonialCoordinatorProgress.ts';
import { freshEmpire, empireLevel } from '../../src/lib/colonialGalaxy.ts';

const { default: Card } = await import(
  await bundleFile({ entry: 'src/components/ColonialGame/CoordinatorProgress.tsx', external: ['react'] })
);
const render = (profile, compact = false) =>
  new JSDOM(renderToStaticMarkup(React.createElement(Card, { profile, compact, onSkills: () => {} })));

test('career progress matches authoritative levels, including boundaries and endless high levels', () => {
  for (const xp of [0, 1, 50, 150, 199, 200, 201, 399, 400, 2150, 1000000, Number.MAX_SAFE_INTEGER]) {
    const p = freshEmpire(xp),
      before = structuredClone(p),
      progress = coordinatorProgress(p);
    assert.equal(progress.level, empireLevel(p));
    assert.equal(progress.nextLevel, progress.level + 1);
    assert.equal(progress.earned, xp % 200);
    assert.equal(progress.remaining, 200 - (xp % 200));
    assert.ok(progress.percent >= 0 && progress.percent < 100);
    assert.equal(progress.earned + progress.remaining, 200);
    assert.deepEqual(p, before);
  }
  assert.deepEqual(coordinatorProgress({ xp: 200 }), {
    level: 2,
    nextLevel: 3,
    earned: 0,
    remaining: 200,
    span: 200,
    percent: 0,
  });
});
test('full card exposes a truthful accessible progressbar, remaining XP and unspent skill points', () => {
  const p = freshEmpire(2150);
  p.skills = { quartermaster: 3, financier: 2, governor: 3 };
  const before = structuredClone(p),
    dom = render(p),
    doc = dom.window.document;
  const bar = doc.querySelector('[role="progressbar"]');
  assert.equal(bar.getAttribute('aria-label'), 'Опыт координатора до следующего уровня');
  assert.equal(bar.getAttribute('aria-valuemin'), '0');
  assert.equal(bar.getAttribute('aria-valuemax'), '200');
  assert.equal(bar.getAttribute('aria-valuenow'), '150');
  assert.equal(bar.getAttribute('aria-valuetext'), 'Уровень 11. 150 из 200 XP. До уровня 12 осталось 50 XP.');
  assert.ok(doc.body.textContent.includes('До уровня 12: 50 XP'));
  assert.ok(doc.body.textContent.includes('2доступно'));
  assert.ok(doc.body.textContent.includes('75%'));
  assert.ok(doc.querySelector('section').getAttribute('style').includes('75%'));
  assert.equal(doc.querySelector('button').textContent, 'Открыть навыки ↗');
  assert.deepEqual(p, before);
  dom.window.close();
});
test('level start resets the bar instead of showing completion; compact control is descriptive and read-only', () => {
  for (const xp of [0, 200, 1000000]) {
    const p = freshEmpire(xp),
      dom = render(p),
      bar = dom.window.document.querySelector('[role="progressbar"]');
    assert.equal(bar.getAttribute('aria-valuenow'), '0');
    assert.ok(bar.getAttribute('aria-valuetext').includes('осталось 200 XP'));
    dom.window.close();
  }
  const p = freshEmpire(199),
    before = structuredClone(p),
    dom = render(p, true),
    doc = dom.window.document;
  assert.equal(doc.querySelector('[role="progressbar"]'), null);
  assert.equal(doc.querySelector('button').getAttribute('type'), 'button');
  assert.equal(
    doc.querySelector('button').getAttribute('aria-label'),
    'Уровень 1. 199 из 200 XP. До уровня 2 осталось 1 XP. Открыть развитие.',
  );
  assert.ok(doc.body.textContent.includes('ещё 1 XP'));
  assert.deepEqual(p, before);
  dom.window.close();
});
