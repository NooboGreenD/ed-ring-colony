import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import { newGame, GAME_SAVE_KEY } from '../../src/lib/colonialGame.ts';

async function harness(raw, storageBlocked = false, online) {
  const module = await bundleFile({
    entry: 'src/components/ColonialGame/ColonialGame.tsx',
    external: ['react', 'react-dom', 'react-dom/client'],
    stubs: { 'next/dynamic': `export default ()=>()=>null;` },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test/ColonialGame',
    pretendToBeVisual: true,
  });
  if (raw !== undefined) dom.window.localStorage.setItem(GAME_SAVE_KEY, raw);
  if (storageBlocked) {
    dom.window.Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    dom.window.Storage.prototype.setItem = () => {
      throw new Error('quota');
    };
  }
  dom.window.confirm = () => true;
  const saved = {};
  for (const key of [
    'window',
    'document',
    'HTMLElement',
    'Node',
    'localStorage',
    'IS_REACT_ACT_ENVIRONMENT',
  ]) {
    saved[key] = globalThis[key];
    globalThis[key] = key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key];
  }
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const Component = (await import(module)).default;
  const root = createRoot(dom.window.document.getElementById('root'));
  await React.act(async () => root.render(React.createElement(Component, { online })));
  const buttons = () => [...dom.window.document.querySelectorAll('button')];
  const find = (text) =>
    buttons().find((b) => b.textContent.includes(text) || b.getAttribute('aria-label')?.includes(text));
  const click = async (button) => {
    assert.ok(button);
    await React.act(async () => button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
  };
  return {
    dom,
    find,
    click,
    state: () => JSON.parse(dom.window.localStorage.getItem(GAME_SAVE_KEY)),
    async close() {
      await React.act(async () => root.unmount());
      dom.window.close();
      Object.assign(globalThis, saved);
    },
  };
}

test('strategy UI queues construction, advances time and restores the new economy save', async () => {
  const h = await harness();
  try {
    await h.click(h.find('Заложить: Энергия'));
    assert.equal(h.state().construction[0].building, 'solar');
    assert.equal(h.state().sites[0], null);
    assert.equal(h.state().stock.credits, 225);
    await h.click(h.find('Завершить смену'));
    assert.equal(h.state().sites[0], 'solar');
    assert.equal(h.state().cycle, 2);
    await h.click(h.find('Феррум:'));
    await h.click(h.find('Заложить: Руда'));
    assert.equal(h.state().construction[0].eta, 2);
    assert.equal(h.find('Провести приёмку').disabled, true);
    assert.ok(h.dom.window.document.body.textContent.includes('Прогресс сохранён на этом устройстве'));
  } finally {
    await h.close();
  }
});
test('UI rejects corrupted save and remains playable when storage is blocked', async () => {
  const bad = await harness('{broken');
  try {
    assert.ok(bad.dom.window.document.body.textContent.includes('несовместимо'));
    assert.equal(bad.state().schema, 2);
  } finally {
    await bad.close();
  }
  const blocked = await harness(undefined, true);
  try {
    await blocked.click(blocked.find('Заложить: Энергия'));
    assert.ok(blocked.dom.window.document.body.textContent.includes('Не удалось сохранить'));
  } finally {
    await blocked.close();
  }
});
test('online core ignores forged training storage and only emits intent', async () => {
  const s = newGame();
  s.stock.credits = 9999;
  const calls = [];
  const h = await harness(JSON.stringify(s), false, {
    state: newGame(),
    mode: 'ranked',
    busy: false,
    onAction: (a) => calls.push(a),
    onRestart() {},
  });
  try {
    await h.click(h.find('Заложить: Энергия'));
    assert.deepEqual(calls, [{ type: 'build', site: 0, building: 'solar' }]);
    assert.equal(h.state().stock.credits, 9999);
    assert.ok(!h.dom.window.document.body.textContent.includes('9999'));
  } finally {
    await h.close();
  }
});
