import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import { freshLabSide, runBattleScenario } from '../../src/lib/colonialBattleLab.ts';
const { useBattlePlayback } = await import(
  await bundleFile({ entry: 'src/components/ColonialGame/useBattlePlayback.ts', external: ['react'] })
);
async function harness(reduced = false) {
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true }),
    saved = {};
  for (const key of [
    'window',
    'document',
    'IS_REACT_ACT_ENVIRONMENT',
    'requestAnimationFrame',
    'cancelAnimationFrame',
  ])
    saved[key] = globalThis[key];
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const callbacks = new Map();
  let nextId = 0,
    snapshot,
    record = runBattleScenario({ attacker: freshLabSide(), defender: freshLabSide(), garrison: 0 }).record;
  window.matchMedia = () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} });
  globalThis.requestAnimationFrame = (fn) => {
    callbacks.set(++nextId, fn);
    return nextId;
  };
  globalThis.cancelAnimationFrame = (id) => callbacks.delete(id);
  function App() {
    snapshot = useBattlePlayback(record);
    return null;
  }
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(App)));
  return {
    get state() {
      return snapshot;
    },
    get pending() {
      return callbacks.size;
    },
    async run(fn) {
      await act(async () => fn(snapshot));
    },
    async tick(time) {
      const pending = [...callbacks.values()];
      callbacks.clear();
      await act(async () => pending.forEach((fn) => fn(time)));
    },
    async poll() {
      record = structuredClone(record);
      await act(async () => root.render(React.createElement(App)));
    },
    async close() {
      await act(async () => root.unmount());
      assert.equal(callbacks.size, 0);
      dom.window.close();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
    },
  };
}
test('playback pauses/resumes at the same in-flight progress, polling does not restart it, and cleanup cancels RAF', async () => {
  const h = await harness();
  try {
    assert.equal(h.pending, 0);
    await h.run((s) => s.toggle());
    assert.equal(h.state.round, 1);
    assert.equal(h.pending, 1);
    await h.tick(0);
    await h.tick(800);
    const progress = h.state.clock.current.progress;
    assert.ok(progress > 0 && progress < 1);
    await h.poll();
    assert.equal(h.state.clock.current.progress, progress);
    assert.equal(h.state.playing, true);
    await h.run((s) => s.toggle());
    assert.equal(h.pending, 0);
    assert.equal(h.state.clock.current.running, false);
    await h.run((s) => s.toggle());
    await h.tick(900);
    assert.equal(h.state.clock.current.progress, progress);
    await h.tick(1200);
    assert.ok(h.state.clock.current.progress > progress);
    await h.run((s) => s.setRate(2));
    const faster = h.state.clock.current.progress;
    await h.tick(1300);
    await h.tick(1400);
    assert.ok(Math.abs(h.state.clock.current.progress - faster - 200 / 2800) < 1e-9);
    await h.run((s) => s.seek(0));
    assert.equal(h.state.round, 0);
    assert.equal(h.pending, 0);
  } finally {
    await h.close();
  }
});
test('hidden tabs pause playback instead of continuing or silently skipping battle rounds', async () => {
  const h = await harness();
  try {
    await h.run((s) => s.toggle());
    await h.tick(0);
    await h.tick(400);
    const progress = h.state.clock.current.progress;
    await h.run(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new window.Event('visibilitychange'));
    });
    assert.equal(h.state.playing, false);
    assert.equal(h.pending, 0);
    assert.equal(h.state.clock.current.progress, progress);
  } finally {
    await h.close();
  }
});
test('reduced-motion mode uses no RAF and an animation stops at the last authoritative frame', async () => {
  const h = await harness(true);
  try {
    assert.equal(h.state.motion, false);
    await h.run((s) => s.toggle());
    assert.equal(h.pending, 0);
    assert.equal(h.state.clock.current.running, false);
    await h.run((s) => s.toggle());
    await h.run((s) => s.setMotion(true));
    await h.run((s) => s.toggle());
    await h.tick(0);
    for (let i = 1; i < 12 && h.state.playing; i++) await h.tick(i * 3000);
    assert.equal(h.state.playing, false);
    assert.equal(h.state.clock.current.progress, 1);
    assert.equal(h.pending, 0);
  } finally {
    await h.close();
  }
});
