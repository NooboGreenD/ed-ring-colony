import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import {
  freshEmpire,
  applyEmpire,
  advanceDueEmpire,
  GALAXY,
  GALAXY_SAVE_KEY,
} from '../../src/lib/colonialGalaxy.ts';
const neutral = () => ({
  revision: 1,
  serverTime: Date.now(),
  events: [],
  leaderboard: [],
  sectors: GALAXY.map((s) => ({
    id: s.id,
    relation: 'neutral',
    name: 'Свободная система',
    color: 15,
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
  globalThis.galaxyUser = options.user === undefined ? 'alice' : options.user;
  const calls = [];
  const saved = options.raw ? JSON.parse(options.raw) : null;
  let profile = structuredClone(options.profile ?? saved?.profile ?? freshEmpire());
  let sectors = saved?.sectors ?? neutral().sectors;
  const empty = neutral().sectors;
  sectors = GALAXY.map((s) => ({ ...empty[s.id], ...sectors[s.id] }));
  let nextShiftAt = Date.now() + 600000;
  let version = 1;
  globalThis.galaxyFetch = async (url, init) => {
    const command = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url, command });
    const currentUser = globalThis.galaxyUser;
    const response = (body, status = 200) => ({
      ok: status < 400,
      status,
      headers: new Headers(),
      json: async () =>
        body.world
          ? {
              worldId: 1,
              worlds: [
                { id: 1, players: 1, occupied: 0, cycle: profile.colony.cycle, joined: !!currentUser },
              ],
              ...body,
              account: currentUser ? body.account : null,
            }
          : body,
    });
    if (options.fetch) return options.fetch(command, response, url);
    const rows = () => sectors.map((s) => ({ ...s, owner: s.relation === 'own' ? 'alice' : null }));
    if (command) {
      const { worldId, version: _, worldVersion, ...c } = command;
      const result = applyEmpire(profile, c, { user: 'alice', sectors: rows(), now: Date.now() });
      profile = result.profile;
      version++;
      if (result.sector)
        sectors[result.sector.id] = { ...result.sector, relation: 'own', color: 0, name: 'Ваше владение' };
      return response({
        account: { version, profile, nextShiftAt },
        message: result.message,
        worldChanged: !!result.sector,
      });
    }
    if (currentUser && nextShiftAt <= Date.now()) {
      const result = advanceDueEmpire(profile, nextShiftAt, Date.now(), { user: 'alice', sectors: rows() });
      profile = result.profile;
      nextShiftAt = result.nextShiftAt;
      version++;
    }
    return response({
      account: currentUser ? { version, profile, nextShiftAt } : null,
      world: { ...neutral(), sectors: structuredClone(sectors) },
    });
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
    state: () => ({ profile, sectors }),
    async auth(id) {
      globalThis.galaxyUser = id;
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
test('unauthenticated users fetch the real map but cannot claim or create a local empire', async () => {
  const h = await harness({ user: null });
  try {
    assert.ok(h.calls.length > 0);
    assert.equal(h.calls[0].url, '/api/colonial-galaxy?world=1&compact=1');
    assert.equal(h.find('Основать форпост'), undefined);
    assert.equal(h.dom.window.localStorage.getItem(GALAXY_SAVE_KEY), null);
    assert.match(h.dom.window.document.body.textContent, /НАБЛЮДАТЕЛЬ/);
    assert.ok(h.dom.window.document.querySelector('a[href="/login"]'));
  } finally {
    await h.close();
  }
});
test('historical local saves stay untouched and are never imported into authenticated progress', async () => {
  const local = freshEmpire();
  local.colony.stock.credits = 99999;
  const raw = JSON.stringify({ profile: local, sectors: neutral().sectors });
  const h = await harness({ raw, profile: freshEmpire(), user: 'alice' });
  try {
    assert.ok(!h.dom.window.document.body.textContent.includes('99999'));
    assert.equal(h.dom.window.localStorage.getItem(GALAXY_SAVE_KEY), raw);
    assert.ok(h.calls.every((c) => !c.command));
  } finally {
    await h.close();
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

test('guest cannot advance offline saved construction and exposes no manual shift command', async () => {
  const profile = freshEmpire();
  profile.lastAdvanceAt = 1;
  profile.colony.construction = [{ site: 0, building: 'mine', eta: 2 }];
  const raw = JSON.stringify({ profile, sectors: neutral().sectors });
  const h = await harness({ user: null, raw });
  try {
    assert.equal(h.dom.window.localStorage.getItem(GALAXY_SAVE_KEY), raw);
    assert.ok(h.calls.every((c) => !c.command));
    assert.equal(h.find('Завершить смену →'), undefined);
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

test('world selection clears private state and ignores late replies from the previous world', async () => {
  let release;
  const p = freshEmpire();
  p.colony.stock.credits = 87654;
  const worlds = [
    { id: 1, players: 1, joined: true, occupied: 1, cycle: 20 },
    { id: 2, players: 15, joined: false, occupied: 200, cycle: 80 },
  ];
  const h = await harness({
    user: 'alice',
    fetch: async (command, response, url) => {
      if (command)
        return new Promise((resolve) => {
          release = () =>
            resolve(response({ account: { version: 2, profile: p }, message: 'old world secret' }));
        });
      if (new URL(url, 'https://game.test').searchParams.get('world') === '2')
        return response({ worldId: 2, worlds, account: null, world: neutral() });
      return response({ worldId: 1, worlds, account: { version: 1, profile: p }, world: neutral() });
    },
  });
  try {
    await h.click(h.find('Основать форпост'));
    await h.act(async () => {
      const select = h.dom.window.document.querySelector('[aria-label="Зеркало мира"]');
      select.value = '2';
      select.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }));
    });
    await h.flush();
    assert.ok(!h.dom.window.document.body.textContent.includes('87654'));
    await h.act(async () => release());
    await h.flush();
    assert.ok(!h.dom.window.document.body.textContent.includes('old world secret'));
    assert.equal(h.find('Основать форпост'), undefined);
    assert.ok(h.find('Вступить в этот мир'));
    assert.equal(h.calls.filter((c) => c.command).length, 1);
    assert.equal(h.calls.find((c) => c.command).command.worldId, 1);
  } finally {
    await h.close();
  }
});

test('colony icons distinguish productive building types, not generic occupied hexagons', async () => {
  const p = freshEmpire();
  p.colony.sites[0] = 'mine';
  p.colony.sites[1] = 'farm';
  const h = await harness({ profile: p });
  try {
    await h.click(h.find('Колония'));
    const doc = h.dom.window.document;
    const mine = doc.querySelector('svg[aria-label="Значок: Добывающий комплекс"] path');
    const farm = doc.querySelector('svg[aria-label="Значок: Гидропонный купол"] path');
    assert.ok(mine);
    assert.ok(farm);
    assert.notEqual(mine.getAttribute('d'), farm.getAttribute('d'));
  } finally {
    await h.close();
  }
});
test('Dyson screen displays production prerequisites and persists a partial resource contribution', async () => {
  const p = freshEmpire();
  for (const k in p.colony.stock) p.colony.stock[k] = 10000;
  ['mine', 'refinery', 'factory', 'farm', 'lab'].forEach((b, i) => {
    p.colony.sites[i] = b;
    p.colony.levels[i] = 5;
  });
  const h = await harness({ profile: p });
  try {
    await h.click(h.find('Сфера Дайсона'));
    assert.ok(h.dom.window.document.querySelector('[aria-label="Сфера Дайсона: завершено этапов 0 из 5"]'));
    await h.click(h.find('Исследовать звёздную инженерию · 80 кредитов / 20 исследований'));
    await h.click(h.find('Внести ресурсы'));
    assert.equal(h.state().profile.colony.dyson.invested.credits, 100);
    assert.equal(h.state().profile.colony.stock.credits, 9820);
    assert.ok(h.calls.some((c) => c.command?.op === 'dyson' && c.command.worldId === 1));
  } finally {
    await h.close();
  }
});
test('fleet screen creates paid ship orders and recruits/trains a commander through strict server intents', async () => {
  const p = freshEmpire();
  for (const k in p.colony.stock) p.colony.stock[k] = 10000;
  p.colony.sites[0] = 'factory';
  p.tech.shipyard = 1;
  const h = await harness({ profile: p });
  try {
    await h.click(h.find('Флот'));
    await h.click(h.find('Построить: Фрегат «Страж»'));
    assert.equal(h.state().profile.fleet.queue[0].ship, 'frigate');
    assert.ok(h.dom.window.document.querySelector('[aria-label="Постройка: Фрегат «Страж»"]'));
    await h.click(h.find('Нанять командира · 500 кредитов / 30 исследований'));
    await h.click(h.find('Обучить командира 1'));
    assert.equal(h.state().profile.fleet.commanders[0].xp, 100);
    assert.equal(h.state().profile.colony.stock.credits, 9100);
    assert.ok(h.find('Построить: Мегакорабль «Титан»').disabled);
  } finally {
    await h.close();
  }
});

test('achievement gallery renders distinct ranked medals, filters categories and shows real thresholds without posting commands', async () => {
  const p = freshEmpire();
  p.badges = ['foundation'];
  p.achievementProgress = { foundation: 6, wealth: 10000, pioneer: 9 };
  const h = await harness({ profile: p });
  try {
    await h.click(h.find('Достижения'));
    const doc = h.dom.window.document,
      panel = doc.querySelector('[aria-label="Зал достижений"]');
    assert.ok(panel);
    assert.equal(panel.querySelectorAll('[data-achievement]').length, 26);
    assert.equal(panel.querySelector('[data-achievement="foundation"]').dataset.rank, '2');
    assert.equal(panel.querySelectorAll('[aria-label="Прогресс: Первая колония"]').length, 1);
    await h.click(panel.querySelector('[aria-label="Достижение: Первая колония · Серебро"]'));
    assert.match(panel.querySelector('[aria-label="Выбранное достижение"]').textContent, /12 объектов/);
    const categories = panel.querySelector('[aria-label="Категории достижений"]');
    await h.click([...categories.querySelectorAll('button')].find((b) => b.textContent.includes('Флот')));
    assert.equal(panel.querySelectorAll('[data-achievement]').length, 5);
    await h.act(async () => {
      const select = panel.querySelector('select');
      select.value = 'gold';
      select.dispatchEvent(new h.dom.window.Event('change', { bubbles: true }));
    });
    assert.match(panel.textContent, /Медали не найдены/);
    await h.click(h.find('Сбросить фильтры'));
    assert.equal(panel.querySelectorAll('[data-achievement]').length, 26);
    assert.equal(h.calls.filter((c) => c.command).length, 0);
    assert.equal(h.state().profile.xp, 0);
  } finally {
    await h.close();
  }
});

test('headquarters starts fullscreen, ignores collapse Escape and restores background on unmount', async () => {
  const h = await harness();
  const doc = h.dom.window.document,
    body = doc.body,
    host = doc.getElementById('root');
  try {
    const shell = doc.querySelector('main[aria-label="Галактический штаб"]');
    assert.equal(shell.dataset.expanded, 'true');
    assert.equal(shell.parentElement, body);
    assert.equal(body.style.overflow, 'hidden');
    assert.equal(host.inert, true);
    assert.equal(doc.activeElement, shell);
    assert.ok(doc.querySelector('a[href="/mini-games"]'));
    assert.equal(h.find('На весь экран'), undefined);
    assert.equal(h.find('Свернуть'), undefined);
    await h.act(async () =>
      h.dom.window.dispatchEvent(new h.dom.window.KeyboardEvent('keydown', { key: 'Escape' })),
    );
    assert.equal(shell.dataset.expanded, 'true');
    assert.ok(h.calls.every((c) => !c.command));
  } finally {
    await h.close();
  }
  assert.equal(body.style.overflow, '');
  assert.ok(!host.inert);
});
