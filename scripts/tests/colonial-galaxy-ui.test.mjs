import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import { freshEmpire, GALAXY, GALAXY_SAVE_KEY } from '../../src/lib/colonialGalaxy.ts';
const neutral = () => ({
  revision: 1,
  serverTime: Date.now(),
  events: [],
  leaderboard: [],
  sectors: GALAXY.map((s) => ({
    id: s.id,
    relation: 'neutral',
    name: 'Свободная система',
    color: 6,
    garrison: 0,
    shieldUntil: 0,
    version: 1,
  })),
});
async function harness(options = {}) {
  const module = await bundleFile({
    entry: 'src/components/ColonialGame/GalaxyGame.tsx',
    external: ['react', 'react-dom', 'react-dom/client'],
    stubs: {
      'next/dynamic': `export default ()=>()=>null;`,
      'next/link': `import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children);}`,
      '@/lib/supabaseClient': `export const authFetch=(...args)=>globalThis.galaxyFetch(...args);export const supabase={auth:{getSession:async()=>({data:{session:globalThis.galaxyUser?{user:{id:globalThis.galaxyUser}}:null}}),onAuthStateChange:fn=>{globalThis.galaxyAuth=fn;return {data:{subscription:{unsubscribe(){}}}}}}};`,
    },
  });
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://game.test/ColonialGame',
    pretendToBeVisual: true,
  });
  dom.window.confirm = () => true;
  if (options.raw) dom.window.localStorage.setItem(GALAXY_SAVE_KEY, options.raw);
  const globals = {};
  for (const k of ['window', 'document', 'HTMLElement', 'Node', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
    globals[k] = globalThis[k];
    globalThis[k] = k === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[k];
  }
  globalThis.galaxyUser = options.user ?? null;
  const calls = [];
  const profile = options.profile ?? freshEmpire();
  globalThis.galaxyFetch = async (url, init) => {
    const command = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url, command });
    const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    return options.fetch
      ? options.fetch(command, response)
      : response({ account: { version: 1, profile }, world: neutral() });
  };
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const Component = (await import(module)).default;
  const root = createRoot(dom.window.document.getElementById('root'));
  const flush = () =>
    React.act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  await React.act(async () => root.render(React.createElement(Component)));
  await flush();
  const find = (text) =>
    [...dom.window.document.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === text || b.getAttribute('aria-label') === text,
    );
  const click = async (b) => {
    assert.ok(b);
    assert.ok(!b.disabled);
    await React.act(async () => b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
    await flush();
  };
  return {
    dom,
    calls,
    find,
    click,
    act: React.act,
    flush,
    state: () => JSON.parse(dom.window.localStorage.getItem(GALAXY_SAVE_KEY)),
    async auth(id) {
      await React.act(async () =>
        globalThis.galaxyAuth(id ? 'SIGNED_IN' : 'SIGNED_OUT', id ? { user: { id } } : null),
      );
      await flush();
    },
    async close() {
      await React.act(async () => root.unmount());
      dom.window.close();
      Object.assign(globalThis, globals);
      for (const k of ['galaxyUser', 'galaxyFetch', 'galaxyAuth']) delete globalThis[k];
    },
  };
}
test('guest simulator claims and fortifies locally; never makes galaxy API calls or invents rival players', async () => {
  const h = await harness();
  try {
    await h.click(h.find('Основать форпост'));
    await h.click(h.find('Укрепить гарнизон'));
    assert.equal(h.state().sectors[0].garrison, 2);
    assert.equal(h.calls.length, 0);
    assert.ok(!h.dom.window.document.body.textContent.includes('Fixture'));
    assert.ok(h.dom.window.document.querySelector('a[href="/login"]'));
  } finally {
    await h.close();
  }
});
test('training save preserves developed territory and its garrison; no import of local resources into account', async () => {
  const profile = freshEmpire();
  profile.colony.stock.credits = 99999;
  const sectors = neutral().sectors;
  sectors[0] = { ...sectors[0], relation: 'own', development: 3, garrison: 4, color: 0 };
  const raw = JSON.stringify({ profile, sectors });
  const guest = await harness({ raw });
  try {
    assert.equal(guest.state().sectors[0].development, 3);
    assert.equal(guest.state().sectors[0].garrison, 4);
  } finally {
    await guest.close();
  }
  const online = await harness({ raw, user: 'alice' });
  try {
    assert.ok(!online.dom.window.document.body.textContent.includes('99999'));
    assert.equal(online.calls[0].url, '/api/colonial-galaxy');
    assert.equal(online.calls[0].command, null);
    assert.equal(online.state().profile.colony.stock.credits, 99999);
  } finally {
    await online.close();
  }
});
test('logout invalidates private in-flight results; late old replies never appear in another session', async () => {
  let release, pending;
  const p = freshEmpire();
  p.colony.stock.credits = 98765;
  const h = await harness({
    user: 'alice',
    profile: p,
    fetch: async (command, response) => {
      if (!command) return response({ account: { version: 1, profile: p }, world: neutral() });
      pending = new Promise((resolve) => {
        release = () =>
          resolve(response({ account: { version: 2, profile: p }, message: 'private old reply' }));
      });
      return pending;
    },
  });
  try {
    await h.click(h.find('Основать форпост'));
    await h.auth(null);
    await h.act(async () => {
      release();
      await pending;
    });
    await h.flush();
    assert.ok(!h.dom.window.document.body.textContent.includes('98765'));
    assert.ok(!h.dom.window.document.body.textContent.includes('private old reply'));
    assert.ok(h.dom.window.document.querySelector('a[href="/login"]'));
  } finally {
    await h.close();
  }
});
test('world CAS conflicts refresh once and never automatically replay the attack/claim', async () => {
  let writes = 0;
  const h = await harness({
    user: 'alice',
    fetch: async (command, response) => {
      if (command) {
        writes++;
        return response({ error: 'conflict' }, 409);
      }
      return response({ account: { version: 1, profile: freshEmpire() }, world: neutral() });
    },
  });
  try {
    await h.click(h.find('Основать форпост'));
    assert.equal(writes, 1);
    assert.ok(h.dom.window.document.body.textContent.includes('Приказ не повторялся'));
    assert.equal(h.calls.filter((c) => !c.command).length, 2);
  } finally {
    await h.close();
  }
});

test('historical 61-system guest save expands without losing ownership, economy, shields or development', async () => {
  const profile = freshEmpire();
  profile.colony.stock.credits = 12345;
  const sectors = neutral().sectors.slice(0, 61);
  sectors[60] = {
    ...sectors[60],
    relation: 'own',
    development: 3,
    garrison: 4,
    color: 0,
    shieldUntil: Date.now() + 600000,
  };
  const h = await harness({ raw: JSON.stringify({ profile, sectors }) });
  try {
    assert.equal(h.state().sectors.length, 631);
    assert.deepEqual(h.state().sectors[60], { ...sectors[60], name: 'Ваше владение' });
    assert.equal(h.state().profile.colony.stock.credits, 12345);
    assert.equal(h.state().sectors[630].relation, 'neutral');
    assert.equal(h.calls.length, 0);
  } finally {
    await h.close();
  }
});

test('colony economy shows stocks, gross flows, empire bonuses and a readable signed balance', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.now() });
  const h = await harness();
  try {
    await h.click(h.find('Основать форпост'));
    await h.click(h.find('Колония'));
    const doc = h.dom.window.document;
    const panel = doc.querySelector('[aria-label="Экономика колонии"]');
    assert.ok(panel);
    const credits = panel.querySelector('[aria-label="Баланс: Кредиты"]');
    const ore = panel.querySelector('[aria-label="Баланс: Руда"]');
    const supplies = panel.querySelector('[aria-label="Баланс: Снабжение"]');
    assert.match(credits.textContent, /Доход \/ смену\+35/);
    assert.match(supplies.textContent, /Баланс \/ смену−6/);
    assert.match(ore.textContent, /Баланс \/ смену\+1/);
    assert.match(ore.textContent, /\+1 от технологий и форпостов/);
    assert.match(panel.textContent, /не включает события/);
    await h.click(h.find('Строить: Энергия'));
    await h.act(async () => t.mock.timers.tick(600001));
    await h.flush();
    assert.match(panel.querySelector('[aria-label="Баланс: Кредиты"]').textContent, /Расход \/ смену−1/);
  } finally {
    await h.close();
  }
});

test('construction bars advance 0→33→67%, survive reload, then become operational buildings', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.now() });
  let h = await harness();
  try {
    await h.click(h.find('Колония'));
    await h.click(h.find('Строить: Компоненты'));
    let bars = h.dom.window.document.querySelectorAll('progress[aria-label="Строительство: Гелиос"]');
    assert.equal(bars.length, 2); // grid and selected-site inspector
    assert.equal(bars[0].value, 0);
    assert.equal(bars[0].max, 3);
    assert.match(bars[0].getAttribute('aria-valuetext'), /0% · осталось смен: 3/);
    await h.act(async () => t.mock.timers.tick(600001));
    await h.flush();
    bars = h.dom.window.document.querySelectorAll('progress[aria-label="Строительство: Гелиос"]');
    assert.equal(bars[0].value, 1);
    assert.match(bars[0].getAttribute('aria-valuetext'), /33%/);
    const raw = JSON.stringify(h.state());
    await h.close();
    h = await harness({ raw });
    await h.click(h.find('Колония'));
    assert.equal(h.dom.window.document.querySelector('progress').value, 1);
    await h.act(async () => t.mock.timers.tick(600001));
    await h.flush();
    assert.match(h.dom.window.document.querySelector('progress').getAttribute('aria-valuetext'), /67%/);
    await h.act(async () => t.mock.timers.tick(600001));
    await h.flush();
    assert.equal(h.dom.window.document.querySelectorAll('progress').length, 0);
    assert.equal(h.state().profile.colony.sites[0], 'factory');
    assert.match(
      h.dom.window.document.querySelector('[aria-label="Баланс: Компоненты"]').textContent,
      /Доход \/ смену\+3/,
    );
  } finally {
    await h.close();
  }
});

test('guest clocks have no manual shift button and catch up saved offline construction without account requests', async () => {
  const profile = freshEmpire();
  profile.lastAdvanceAt = Date.now() - 3 * 600000;
  profile.colony.construction = [{ site: 0, building: 'mine', eta: 2 }];
  const h = await harness({ raw: JSON.stringify({ autoShifts: true, profile, sectors: neutral().sectors }) });
  try {
    assert.equal(h.state().profile.colony.cycle, 4);
    assert.equal(h.state().profile.colony.sites[0], 'mine');
    assert.equal(h.state().profile.colony.stock.ore, 38);
    assert.ok(!h.find('Завершить смену →'));
    assert.ok(h.dom.window.document.querySelector('[role="timer"]'));
    assert.equal(h.calls.length, 0);
  } finally {
    await h.close();
  }
});

test('repair dock is buildable, upgrades its displayed repair power and reports idle state when mothballed', async () => {
  const profile = freshEmpire();
  profile.colony.sites[0] = 'repairDock';
  profile.colony.sites[1] = 'solar';
  profile.colony.integrity = 50;
  const h = await harness({ raw: JSON.stringify({ profile, sectors: neutral().sectors }) });
  try {
    await h.click(h.find('Колония'));
    const doc = h.dom.window.document;
    assert.match(
      doc.querySelector('[aria-label="Экономика колонии"]').textContent,
      /Авторемонт \/ смену\+5 п.п./,
    );
    await h.click(h.find('Улучшить объект'));
    assert.equal(h.state().profile.colony.levels[0], 2);
    assert.match(
      doc.querySelector('[aria-label="Экономика колонии"]').textContent,
      /Авторемонт \/ смену\+10 п.п./,
    );
    assert.match(doc.body.textContent, /Ремонтная мощность ур. 2: \+10 п.п./);
    await h.click(h.find('Законсервировать'));
    assert.match(
      doc.querySelector('[aria-label="Экономика колонии"]').textContent,
      /Авторемонт \/ смену\+0 п.п./,
    );
  } finally {
    await h.close();
  }
});
