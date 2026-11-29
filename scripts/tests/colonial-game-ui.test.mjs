import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import { newGame, GAME_SAVE_KEY } from '../../src/lib/colonialGame.ts';

async function harness(raw, storageBlocked = false, online) {
  const module = await bundleFile({
    entry: 'src/components/ColonialGame/ColonialGame.tsx',
    external: ['react', 'react-dom', 'react-dom/client'],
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

test('game UI can build, select a relay sector, dispatch cargo and persist every command', async () => {
  const h = await harness();
  try {
    const buildButtons = () =>
      [...h.dom.window.document.querySelectorAll('button')].filter((b) =>
        b.textContent.startsWith('Построить'),
      );
    assert.equal(buildButtons().length, 3);
    await h.click(buildButtons()[0]);
    assert.equal(h.state().sites[0], 'solar');
    assert.equal(h.state().stock.credits, 95);
    await h.click(h.find('Маяк I:'));
    assert.equal(buildButtons().length, 1);
    await h.click(buildButtons()[0]);
    assert.equal(h.state().sites[1], 'relay');
    assert.equal(h.state().actions, 0);
    assert.equal(h.find('+20 снабжение')?.disabled ?? h.find('+20 снабжения')?.disabled, true);
    await h.click(h.find('Завершить цикл'));
    assert.equal(h.state().cycle, 2);
    assert.equal(h.state().actions, 2);
    await h.click(h.find('+20 снабжение') ?? h.find('+20 снабжения'));
    assert.equal(h.state().actions, 1);
    assert.ok(h.dom.window.document.body.textContent.includes('Прогресс сохранён на этом устройстве'));
  } finally {
    await h.close();
  }
});

test('game UI resumes a saved mission, announces victory and freezes gameplay', async () => {
  const state = newGame();
  Object.assign(state, {
    cycle: 10,
    sites: ['solar', 'relay', 'mine', 'relay', 'solar', null],
    stock: { credits: 100, alloy: 100, supplies: 40 },
  });
  const h = await harness(JSON.stringify(state));
  try {
    assert.equal(h.state().cycle, 10, 'mount must not overwrite restored save with defaults');
    await h.click(h.find('Маяк III:'));
    const build = [...h.dom.window.document.querySelectorAll('button')].find((b) =>
      b.textContent.startsWith('Построить'),
    );
    await h.click(build);
    assert.ok(h.dom.window.document.body.textContent.includes('Кольцо на связи.'));
    assert.equal(h.find('Завершить цикл').disabled, true);
    await h.click(h.find('Новая экспедиция'));
    assert.equal(h.state().cycle, 1);
    assert.ok(h.state().sites.every((s) => s === null));
  } finally {
    await h.close();
  }
});

test('corrupt save is recoverable and restart requires confirmation', async () => {
  const h = await harness('{');
  try {
    assert.ok(h.dom.window.document.body.textContent.includes('Сохранение повреждено'));
    assert.equal(h.state().schema, 1);
    const before = h.dom.window.localStorage.getItem(GAME_SAVE_KEY);
    h.dom.window.confirm = () => false;
    await h.click(h.find('Начать заново'));
    assert.equal(h.dom.window.localStorage.getItem(GAME_SAVE_KEY), before);
  } finally {
    await h.close();
  }
});

test('game UI remains playable when browser storage is blocked', async () => {
  const h = await harness(undefined, true);
  try {
    assert.ok(h.dom.window.document.body.textContent.includes('Не удалось сохранить прогресс'));
    const build = [...h.dom.window.document.querySelectorAll('button')].find((b) =>
      b.textContent.startsWith('Построить'),
    );
    await h.click(build);
    assert.ok(h.dom.window.document.body.textContent.includes('ОБЪЕКТ ВВЕДЁН В СТРОЙ'));
  } finally {
    await h.close();
  }
});

test('online core ignores tampered training storage and emits intent without local rewards or writes', async () => {
  const local = newGame();
  local.stock.credits = 9999;
  const raw = JSON.stringify(local);
  const calls = [];
  const h = await harness(raw, false, {
    state: newGame(),
    mode: 'ranked',
    busy: false,
    onAction: (a) => calls.push(a),
    onRestart() {},
  });
  try {
    const build = [...h.dom.window.document.querySelectorAll('button')].find((b) =>
      b.textContent.startsWith('Построить'),
    );
    await h.click(build);
    assert.deepEqual(calls, [{ type: 'build', site: 0, building: 'solar' }]);
    assert.equal(h.dom.window.localStorage.getItem(GAME_SAVE_KEY), raw);
    assert.ok(!h.dom.window.document.body.textContent.includes('9999'));
    assert.ok(h.dom.window.document.body.textContent.includes('Прогресс сохранён в аккаунте проекта'));
  } finally {
    await h.close();
  }
});
