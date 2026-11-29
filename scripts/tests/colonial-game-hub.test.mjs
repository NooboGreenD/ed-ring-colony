import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import { freshProfile, prepareCommand } from '../../src/lib/colonialGameProgression.ts';
import { GAME_SAVE_KEY, newGame } from '../../src/lib/colonialGame.ts';
const runId = '11111111-2222-4333-8444-555555555555';
async function harness(options = {}) {
  const module = await bundleFile({
    entry: 'src/components/ColonialGame/ColonialGameHub.tsx',
    external: ['react', 'react-dom', 'react-dom/client'],
    stubs: {
      'next/dynamic': `export default ()=>()=>null;`,
      'next/link': `import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{href,...props},children)}`,
      '@/lib/supabaseClient': `export const authFetch=(...args)=>globalThis.cgHubFetch(...args);export const supabase={auth:{getSession:async()=>({data:{session:globalThis.cgHubUser?{user:{id:globalThis.cgHubUser}}:null}}),onAuthStateChange:fn=>{globalThis.cgHubAuth=fn;return {data:{subscription:{unsubscribe(){}}}}}}};`,
    },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://game.test/ColonialGame',
    pretendToBeVisual: true,
  });
  dom.window.confirm = () => true;
  const training = newGame();
  training.stock.credits = 9999;
  dom.window.localStorage.setItem(GAME_SAVE_KEY, JSON.stringify(training));
  const globals = {};
  for (const key of [
    'window',
    'document',
    'HTMLElement',
    'Node',
    'localStorage',
    'IS_REACT_ACT_ENVIRONMENT',
  ]) {
    globals[key] = globalThis[key];
    globalThis[key] = key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key];
  }
  globalThis.cgHubUser = options.guest ? null : 'alice';
  let account = { version: 0, profile: options.profile ?? freshProfile() };
  const calls = [];
  const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  globalThis.cgHubFetch = async (url, init) => {
    const command = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url, command });
    if (options.fetch) return options.fetch(url, init, response);
    if (options.unavailable) return response({ error: 'Сервер недоступен' }, 503);
    if (!command) return response({ account: structuredClone(account), leaderboard: options.board ?? [] });
    if (command.version !== account.version) return response({ error: 'conflict' }, 409);
    const { version, ...op } = command;
    account = {
      version: version + 1,
      profile: prepareCommand(account.profile, op, { id: runId, seed: 731 }),
    };
    return response({ account: structuredClone(account) });
  };
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const Component = (await import(module)).default;
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () =>
    React.act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  await React.act(async () => root.render(React.createElement(Component)));
  await flush();
  const find = (text) =>
    [...dom.window.document.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === text || b.textContent.includes(text),
    );
  const click = async (button) => {
    assert.ok(button);
    await React.act(async () => button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
    await flush();
  };
  return {
    dom,
    calls,
    find,
    click,
    flush,
    act: React.act,
    state: () => account,
    async auth(user) {
      await React.act(async () =>
        globalThis.cgHubAuth(user ? 'SIGNED_IN' : 'SIGNED_OUT', user ? { user: { id: user } } : null),
      );
      await flush();
    },
    async close() {
      await React.act(async () => root.unmount());
      dom.window.close();
      Object.assign(globalThis, globals);
      for (const k of ['cgHubFetch', 'cgHubAuth', 'cgHubUser']) delete globalThis[k];
    },
  };
}

test('hub: guests see project login and may train without account API writes', async () => {
  const h = await harness({ guest: true });
  try {
    assert.equal(h.calls.length, 0);
    assert.ok(h.dom.window.document.querySelector('a[href="/login"]'));
    await h.click(h.find('Открыть тренировку'));
    assert.ok(h.dom.window.document.body.textContent.includes('без XP, ачивок и рейтинга'));
    assert.ok(h.dom.window.document.body.textContent.includes('9999'));
    assert.equal(h.calls.length, 0);
  } finally {
    await h.close();
  }
});
test('hub: authenticated commands send intent and version, never forged local progress', async () => {
  const h = await harness();
  try {
    await h.click(h.find('Рейтинговый старт'));
    assert.equal(h.state().profile.run.state.stock.credits, 260);
    const build = [...h.dom.window.document.querySelectorAll('button')].find((b) =>
      b.textContent.startsWith('Заложить:'),
    );
    await h.click(build);
    const sent = h.calls.filter((c) => c.command).map((c) => c.command);
    assert.deepEqual(sent[0], { version: 0, op: 'start', mode: 'ranked' });
    assert.deepEqual(sent[1], {
      version: 1,
      op: 'action',
      runId,
      action: { type: 'build', site: 0, building: 'solar' },
    });
    assert.equal(h.state().profile.run.state.stock.credits, 225);
    assert.equal(JSON.parse(h.dom.window.localStorage.getItem(GAME_SAVE_KEY)).stock.credits, 9999);
    await h.click(h.find('Завершить смену'));
    await h.click(h.find('Ачивки'));
    assert.ok(h.dom.window.document.body.textContent.includes('Первый фундамент'));
    assert.ok(h.dom.window.document.body.textContent.includes('ОТКРЫТО'));
  } finally {
    await h.close();
  }
});
test('hub: earned skills are spendable; unavailable server never fabricates progress', async () => {
  const profile = freshProfile();
  profile.xp = 200;
  const h = await harness({ profile });
  try {
    await h.click(h.find('Прокачка'));
    await h.click(h.find('Улучшить · 1 очко'));
    assert.equal(h.state().profile.upgrades.logistics, 1);
    assert.equal(h.find('Улучшить · 1 очко').disabled, true);
  } finally {
    await h.close();
  }
  const bad = await harness({ unavailable: true });
  try {
    assert.ok(bad.dom.window.document.body.textContent.includes('Сервер недоступен'));
    assert.ok(!bad.find('Новая кампания'));
    await bad.click(bad.find('Тренировка'));
    assert.ok(bad.dom.window.document.body.textContent.includes('9999'));
  } finally {
    await bad.close();
  }
});
test('hub: logout invalidates an in-flight write and hides the previous private mission', async () => {
  let release;
  let pending;
  const h = await harness({
    fetch: async (_url, init, response) => {
      if (!init?.body) return response({ account: { version: 0, profile: freshProfile() }, leaderboard: [] });
      pending = new Promise((resolve) => {
        release = () =>
          resolve(
            response({
              account: {
                version: 1,
                profile: prepareCommand(
                  freshProfile(),
                  { op: 'start', mode: 'campaign' },
                  { id: runId, seed: 731 },
                ),
              },
            }),
          );
      });
      return pending;
    },
  });
  try {
    await h.click(h.find('Новая кампания'));
    await h.auth(null);
    await h.act(async () => {
      release();
      await pending;
    });
    await h.flush();
    assert.ok(h.dom.window.document.querySelector('a[href="/login"]'));
    assert.ok(!h.dom.window.document.querySelector('[aria-label="ColonialGame — Рубеж кольца"]'));
    assert.ok(!h.dom.window.document.body.textContent.includes('Прогресс сохранён в аккаунте'));
  } finally {
    await h.close();
  }
});
test('hub: a conflict reloads canonical state without automatically replaying the command', async () => {
  let posts = 0;
  const h = await harness({
    fetch: async (_url, init, response) => {
      if (init?.body) {
        posts++;
        return response({ error: 'conflict' }, 409);
      }
      return response({ account: { version: posts ? 2 : 0, profile: freshProfile() }, leaderboard: [] });
    },
  });
  try {
    await h.click(h.find('Новая кампания'));
    assert.equal(posts, 1);
    assert.ok(h.dom.window.document.body.textContent.includes('Команда не повторялась'));
  } finally {
    await h.close();
  }
});
