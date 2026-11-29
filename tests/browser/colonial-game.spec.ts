import { test, expect, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import {
  freshEmpire,
  GALAXY,
  GALAXY_SAVE_KEY,
  applyEmpire,
  type EmpireAccount,
  type GalaxyWorld,
  type SectorState,
  systemPosition,
} from '../../src/lib/colonialGalaxy';
const storage = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), GALAXY_SAVE_KEY);
async function guest(page: Page, claimReady = true) {
  await page.clock.install();
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }));
  await page.goto('/ColonialGame');
  await expect(page.getByRole('group', { name: 'Стратегическая карта галактики' })).toBeVisible();
  if (claimReady)
    await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toBeEnabled();
}
for (const width of [360, 390, 1440])
  test(`Galaxy v3: responsive strategic map, territory and permanent home at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await guest(page);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByText('631 система', { exact: false })).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
    await expect
      .poll(
        async () =>
          (await storage(page)).sectors.filter((s: { relation: string }) => s.relation === 'own').length,
      )
      .toBe(1);
    await expect(page.getByRole('button', { name: 'Укрепить гарнизон', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Укрепить гарнизон', exact: true }).click();
    expect((await storage(page)).sectors[0].garrison).toBe(2);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Укрепить гарнизон', exact: true })).toBeVisible();
    expect((await storage(page)).sectors[0].garrison).toBe(2);
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await page.getByRole('button', { name: 'Строить: Энергия', exact: true }).click();
    expect((await storage(page)).profile.colony.construction[0].building).toBe('solar');
    await page.clock.fastForward(600001);
    expect((await storage(page)).profile.colony.sites[0]).toBe('solar');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole('button', { name: 'Галактика', exact: true }).click();
    await page.screenshot({ path: `.cache/galaxy-v3-${width}.png`, fullPage: true });
  });
test('Galaxy v3: no deadline or mission completion at turn 200; zero-integrity home can be rescued', async ({
  page,
}) => {
  const p = freshEmpire();
  p.colony.cycle = 200;
  p.colony.integrity = 0;
  await page.addInitScript(({ key, p }) => localStorage.setItem(key, JSON.stringify({ profile: p })), {
    key: GALAXY_SAVE_KEY,
    p,
  });
  await guest(page, false);
  await page.getByRole('button', { name: 'Спасательный рейс', exact: true }).click();
  expect((await storage(page)).profile.colony.integrity).toBe(40);
  await page.clock.fastForward(600001);
  expect((await storage(page)).profile.colony.cycle).toBe(201);
  expect((await storage(page)).profile.colony.outcome).toBe('playing');
  await expect(page.getByRole('button', { name: 'Провести приёмку', exact: true })).toHaveCount(0);
});
test('Galaxy v3: galaxy navigation and 3D orbit are independent of persistent simulation', async ({
  page,
}) => {
  await guest(page);
  await page.getByRole('button', { name: 'Приблизить карту', exact: true }).click();
  await page.getByRole('button', { name: 'Карта вправо', exact: true }).click();
  await page.getByRole('button', { name: 'Колония', exact: true }).click();
  await page.getByRole('button', { name: 'Открыть 3D-орбиту', exact: true }).click();
  const region = page.getByRole('region', { name: 'Трёхмерная орбитальная карта колонии', exact: true });
  await expect(region.getByRole('button')).toHaveCount(12);
  await expect(page.locator('canvas')).toBeVisible();
  const before = await storage(page);
  await page.getByRole('button', { name: 'Скрыть 3D', exact: true }).click();
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await storage(page)).toEqual(before);
  await page.getByRole('button', { name: 'Развернуть штаб', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Свернуть штаб', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Развернуть штаб', exact: true })).toBeVisible();
});
async function session(page: Page, baseURL: string) {
  const userId = 'aaaaaaaa-1111-4111-8111-111111111111';
  const user = {
    id: userId,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'fixture@example.test',
    app_metadata: {},
    user_metadata: { cmdr_name: 'Fixture' },
    created_at: '2026-01-01T00:00:00Z',
  };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token = [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(
      JSON.stringify({ sub: userId, exp: expires, role: 'authenticated', aud: 'authenticated' }),
    ).toString('base64url'),
    'fixture-not-valid-signature',
  ].join('.');
  await page.context().addCookies([
    {
      name: 'sb-edrc-auth-token',
      value:
        'base64-' +
        Buffer.from(
          JSON.stringify({
            access_token: token,
            refresh_token: 'fixture',
            token_type: 'bearer',
            expires_at: expires,
            expires_in: 3600,
            user,
          }),
        ).toString('base64url'),
      url: baseURL,
    },
  ]);
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }));
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: user }));
  return userId;
}
for (const width of [390, 1440])
  test(`Galaxy v3: authenticated competition, real actions and opt-in current influence at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    const user = await session(page, baseURL!);
    let account: EmpireAccount = { version: 1, profile: freshEmpire() };
    account.profile.tech.fleet = 3;
    account.profile.colony.stock.credits = 3000;
    account.profile.colony.stock.parts = 500;
    account.profile.colony.stock.alloy = 500;
    account.profile.colony.stock.data = 100;
    let rows: SectorState[] = GALAXY.map((s) => ({
      id: s.id,
      owner: s.id % 9 === 0 ? 'fixture-rival' : s.id === 11 ? user : null,
      garrison: s.id % 9 === 0 ? 2 : 1,
      shieldUntil: 0,
      version: 1,
    }));
    let revision = 1;
    let writes = 0;
    const world = (): GalaxyWorld => ({
      revision,
      serverTime: Date.now(),
      sectors: rows.map((s) => ({
        id: s.id,
        relation: s.owner === user ? 'own' : s.owner ? 'rival' : 'neutral',
        name: s.owner === user ? 'Ваше владение' : s.owner ? 'Fixture Rival' : 'Свободная система',
        color: s.owner === user ? 0 : s.owner ? 2 : 6,
        garrison: s.owner ? s.garrison : 0,
        shieldUntil: s.shieldUntil,
        version: s.version,
      })),
      leaderboard: account.profile.visible
        ? [
            {
              rank: 1,
              name: 'Fixture Commander',
              score: 999,
              territories: rows.filter((s) => s.owner === user).length,
              level: 2,
              isYou: true,
              color: 0,
            },
          ]
        : [],
      events: [],
    });
    await page.route('**/api/colonial-galaxy', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { account, world: world() } });
      writes++;
      const { version, worldVersion, ...command } = route.request().postDataJSON();
      expect(version).toBe(account.version);
      expect(worldVersion).toBe(revision);
      const result = applyEmpire(account.profile, command, { user, sectors: rows, now: Date.now() });
      account = { version: version + 1, profile: result.profile };
      if (result.sector) {
        const changed = result.sector;
        rows = rows.map((s) => (s.id === changed.id ? changed : s));
        revision++;
      }
      await route.fulfill({ json: { account, message: result.message, worldChanged: !!result.sector } });
    });
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/ColonialGame');
    await expect(page.getByRole('button', { name: 'Отправить флот', exact: true })).toBeEnabled();
    await page.getByRole('combobox').selectOption('3');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Отправить флот', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Укрепить гарнизон', exact: true })).toBeVisible();
    expect(rows[0].owner).toBe(user);
    expect(account.profile.badges).toContain('conqueror');
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    await page.getByRole('button', { name: 'Исследовать', exact: true }).first().click();
    expect(account.profile.tech.economy).toBe(1);
    await page.getByRole('button', { name: 'Влияние', exact: true }).click();
    await page.getByRole('checkbox').check();
    await expect(page.getByRole('cell', { name: 'Fixture Commander · вы', exact: true })).toBeVisible();
    expect(writes).toBe(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole('button', { name: 'Галактика', exact: true }).click();
    await page.screenshot({ path: `.cache/galaxy-v3-online-${width}.png`, fullPage: true });
  });
test('Galaxy v3: conflicting world commands refresh without replay; failed backend never fakes an online colony', async ({
  page,
  baseURL,
}) => {
  await session(page, baseURL!);
  let writes = 0;
  let available = true;
  const profile = freshEmpire();
  const world = {
    revision: 1,
    sectors: GALAXY.map((s) => ({
      id: s.id,
      relation: 'neutral',
      name: 'Свободная система',
      color: 6,
      garrison: 0,
      shieldUntil: 0,
      version: 1,
    })),
    leaderboard: [],
    events: [],
    serverTime: Date.now(),
  };
  await page.route('**/api/colonial-galaxy', async (r) => {
    if (r.request().method() === 'POST') {
      writes++;
      return r.fulfill({ status: 409, json: { error: 'Conflict' } });
    }
    return r.fulfill(
      available
        ? { json: { account: { version: 1, profile }, world } }
        : { status: 503, json: { error: 'Нет подключения к галактике' } },
    );
  });
  await page.goto('/ColonialGame');
  await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
  await expect(page.getByText(/Приказ не повторялся/)).toBeVisible();
  expect(writes).toBe(1);
  available = false;
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Нет подключения к галактике' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toHaveCount(0);
});

test('Galaxy v3: WebGL-free home remains playable without a 3D dependency', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      if (type === 'webgl2' || type === 'webgl') return null;
      return original.apply(this, [type, ...args] as never);
    } as typeof original;
  });
  await guest(page);
  await expect(page.getByRole('img', { name: 'Резервная схема галактики' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Включить 3D', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Колония', exact: true }).click();
  await page.getByRole('button', { name: 'Открыть 3D-орбиту', exact: true }).click();
  await expect(page.getByText('3D недоступно.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Строить: Энергия', exact: true }).click();
  await expect.poll(async () => (await storage(page)).profile.colony.construction.length).toBe(1);
});

test('Expanded galaxy: main 3D, edge search and keyboard selection, 2D switching and context loss preserve simulation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /THREE|shader|WebGL|GL_INVALID/i.test(m.text())) errors.push(m.text());
  });
  await guest(page);
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Навигатор систем' }).click();
  await page.getByRole('searchbox', { name: 'Поиск системы' }).fill('631');
  const edge = page.getByRole('button', { name: /631 · Рубеж 631/ });
  await expect(edge).toBeVisible();
  await edge.focus();
  await page.keyboard.press('Enter');
  await expect(edge).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Рубеж 631', exact: true })).toBeVisible();
  const before = await storage(page);
  const canvas = page.locator('canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Приблизить карту', exact: true }).click();
  await page.getByRole('button', { name: 'Обзор галактики', exact: true }).click();
  await page.screenshot({ path: '.cache/galaxy-expanded-3d.png', fullPage: true });
  await page.getByRole('button', { name: '2D-схема', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Резервная схема галактики' })).toBeVisible();
  await page.getByRole('button', { name: 'Включить 3D', exact: true }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await page.locator('canvas').evaluate((c) => c.dispatchEvent(new Event('webglcontextlost')));
  await expect(page.getByRole('img', { name: 'Резервная схема галактики' })).toBeVisible();
  expect(await storage(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test('Expanded galaxy: clicking an instanced star selects its actual sector', async ({ page }) => {
  await guest(page);
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Стратегическая карта галактики' }).getByText('Сол', { exact: true }),
  ).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const camera = new PerspectiveCamera(50, box.width / box.height, 0.1, 1400);
  const fit = 1 / Math.min(1, box.width / box.height);
  camera.position.set(0, 130 * fit, 155 * fit);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const point = new Vector3(...systemPosition(30)).project(camera);
  await page.mouse.click(box.x + ((point.x + 1) * box.width) / 2, box.y + ((1 - point.y) * box.height) / 2);
  await expect(page.getByRole('heading', { name: GALAXY[30].name, exact: true })).toBeVisible();
});

for (const width of [360, 390, 1440])
  test(`Colony economy and construction progress remain readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await guest(page);
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    const economy = page.getByRole('region', { name: 'Экономика колонии', exact: true });
    await expect(economy).toBeVisible();
    await expect(economy.getByRole('article', { name: 'Баланс: Кредиты', exact: true })).toContainText('+35');
    await expect(economy.getByRole('article', { name: 'Баланс: Снабжение', exact: true })).toContainText(
      '−6',
    );
    await page.getByRole('button', { name: 'Строить: Компоненты', exact: true }).click();
    const bars = page.getByRole('progressbar', { name: 'Строительство: Гелиос', exact: true });
    await expect(bars).toHaveCount(2);
    await expect(bars.first()).toHaveAttribute('value', '0');
    await page.clock.fastForward(600001);
    await expect(bars.first()).toHaveAttribute('value', '1');
    await expect(bars.first()).toHaveAttribute('aria-valuetext', '33% · осталось смен: 2');
    await page.reload();
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(bars.first()).toHaveAttribute('value', '1');
    await economy.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `.cache/colony-economy-${width}.png`, fullPage: true });
    await page.clock.fastForward(600001);
    await expect(bars.first()).toHaveAttribute('aria-valuetext', '67% · осталось смен: 1');
    await page.clock.fastForward(600001);
    await expect(bars).toHaveCount(0);
    await expect(economy.getByRole('article', { name: 'Баланс: Компоненты', exact: true })).toContainText(
      '+3',
    );
  });

test('Automatic shifts: no manual button, no early completion, and saved offline turns advance construction', async ({
  page,
}) => {
  await guest(page);
  await expect(page.getByRole('button', { name: 'Завершить смену →', exact: true })).toHaveCount(0);
  const timer = page.getByRole('timer', { name: 'До автоматической смены', exact: true });
  await expect(timer).toContainText('Автосмена через');
  // Leave a small future margin: the browser clock advances while evaluate returns.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  const last = (await storage(page)).profile.lastAdvanceAt;
  const remaining = last + 600000 - (await page.evaluate(() => Date.now()));
  await page.clock.fastForward(remaining - 1);
  expect((await storage(page)).profile.colony.cycle).toBe(1);
  await page.clock.fastForward(1001);
  await expect.poll(async () => (await storage(page)).profile.colony.cycle).toBe(2);
  await page.evaluate((key) => {
    const save = JSON.parse(localStorage.getItem(key)!);
    save.profile.lastAdvanceAt = Date.now() - 1800000;
    save.profile.colony.construction = [{ site: 0, building: 'mine', eta: 2 }];
    localStorage.setItem(key, JSON.stringify(save));
  }, GALAXY_SAVE_KEY);
  await page.reload();
  await expect.poll(async () => (await storage(page)).profile.colony.cycle).toBe(5);
  expect((await storage(page)).profile.colony.sites[0]).toBe('mine');
});

test('Automatic shifts: online view reads server updates without posting turns and resumes on tab focus', async ({
  page,
  baseURL,
}) => {
  await session(page, baseURL!);
  const start = Date.now();
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start);
  let serverAt = start,
    reads = 0,
    writes = 0;
  let account: EmpireAccount = { version: 1, profile: freshEmpire(), nextShiftAt: start + 600000 };
  const world = {
    revision: 1,
    sectors: GALAXY.map((s) => ({
      id: s.id,
      relation: 'neutral',
      name: 'Свободная система',
      color: 6,
      garrison: 0,
      development: 1,
      shieldUntil: 0,
      version: 1,
    })),
    leaderboard: [],
    events: [],
    serverTime: start,
  };
  await page.route('**/api/colonial-galaxy', async (route) => {
    if (route.request().method() === 'POST') {
      writes++;
      return route.fulfill({ status: 400, json: { error: 'No manual turns' } });
    }
    reads++;
    if (serverAt >= account.nextShiftAt!) {
      account = {
        version: account.version + 1,
        profile: applyEmpire(
          account.profile,
          { op: 'action', action: { type: 'advance' } },
          { user: 'fixture', sectors: [], now: account.nextShiftAt!, training: true },
        ).profile,
        nextShiftAt: account.nextShiftAt! + 600000,
      };
    }
    return route.fulfill({ json: { account, world: { ...world, serverTime: serverAt } } });
  });
  await page.goto('/ColonialGame');
  await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', { exact: true })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText('10:00');
  serverAt = start + 600001;
  await page.clock.fastForward(600001);
  await expect.poll(() => account.profile.colony.cycle).toBe(2);
  await expect(page.getByRole('timer')).toContainText('10:00');
  await page.clock.fastForward(1000);
  await expect(page.getByRole('timer')).toContainText('09:59');
  await page.evaluate(() =>
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }),
  );
  const before = reads;
  serverAt += 600000;
  await page.clock.fastForward(600000);
  expect(reads).toBe(before);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => account.profile.colony.cycle).toBe(3);
  expect(writes).toBe(0);
  await expect(page.getByRole('button', { name: 'Завершить смену →', exact: true })).toHaveCount(0);
});

for (const width of [390, 1440])
  test(`Repair dock: construction, save restoration and automatic repairs at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const profile = freshEmpire();
    profile.colony.integrity = 20;
    profile.colony.seed = 16; // first four shifts have no integrity events
    await page.addInitScript(
      ({ key, profile }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ profile }));
      },
      { key: GALAXY_SAVE_KEY, profile },
    );
    await guest(page, false);
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await page.getByRole('button', { name: 'Строить: Ремонтный док', exact: true }).click();
    expect((await storage(page)).profile.colony.stock.credits).toBe(300);
    await expect(
      page.getByRole('progressbar', { name: 'Строительство: Гелиос', exact: true }).first(),
    ).toHaveAttribute('max', '3');
    for (let i = 0; i < 3; i++) await page.clock.fastForward(600001);
    await expect.poll(async () => (await storage(page)).profile.colony.sites[0]).toBe('repairDock');
    expect((await storage(page)).profile.colony.integrity).toBe(20);
    const economy = page.getByRole('region', { name: 'Экономика колонии', exact: true });
    await expect(economy).toContainText('Авторемонт / смену+5 п.п.');
    await page.reload();
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ремонтный док', exact: true })).toBeVisible();
    await page.clock.fastForward(600001);
    await expect.poll(async () => (await storage(page)).profile.colony.integrity).toBe(25);
    await page.getByRole('button', { name: 'Открыть 3D-орбиту', exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Трёхмерная орбитальная карта колонии', exact: true }),
    ).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    await page.getByRole('button', { name: 'Скрыть 3D', exact: true }).click();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      .toBe(true);
    await economy.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `.cache/repair-dock-${width}.png`, fullPage: true });
  });
