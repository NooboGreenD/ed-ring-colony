import { test, expect, type Page } from '@playwright/test';
import {
  freshEmpire,
  GALAXY,
  GALAXY_SAVE_KEY,
  applyEmpire,
  type EmpireAccount,
  type GalaxyWorld,
  type SectorState,
} from '../../src/lib/colonialGalaxy';
const storage = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), GALAXY_SAVE_KEY);
async function guest(page: Page, claimReady = true) {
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
    await expect(
      page.getByRole('group', { name: 'Стратегическая карта галактики' }).getByRole('button'),
    ).toHaveCount(61);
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
    await page.getByRole('button', { name: 'Завершить смену →', exact: true }).click();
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
  await page.getByRole('button', { name: 'Завершить смену →', exact: true }).click();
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
      owner: s.id % 9 === 0 ? 'fixture-rival' : s.id % 11 === 0 ? user : null,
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
  await expect(page.getByRole('alert')).toBeVisible();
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
  await page.getByRole('button', { name: 'Колония', exact: true }).click();
  await page.getByRole('button', { name: 'Открыть 3D-орбиту', exact: true }).click();
  await expect(page.getByText('3D недоступно.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Строить: Энергия', exact: true }).click();
  await expect.poll(async () => (await storage(page)).profile.colony.construction.length).toBe(1);
});
