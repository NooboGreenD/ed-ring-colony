import { test, expect, type Page } from '@playwright/test';
import { GAME_SAVE_KEY, newGame } from '../../src/lib/colonialGame';

test.setTimeout(120_000);
async function openGame(page: Page) {
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.goto('/ColonialGame');
  await page.getByRole('button', { name: 'Тренировка', exact: true }).click();
  await expect(page.getByText('Прогресс сохранён на этом устройстве', { exact: true })).toBeVisible();
}
const saved = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), GAME_SAVE_KEY);

for (const width of [360, 390, 1280]) {
  test(`ColonialGame: responsive layout and construction at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openGame(page);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    const region = page.getByRole('region', { name: 'ColonialGame — Рубеж кольца', exact: true });
    expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(
      true,
    );
    const map = page.getByRole('button', { name: 'Гелиос: свободный сектор', exact: true });
    await map.click();
    await region
      .getByRole('button', { name: /^Построить/ })
      .first()
      .click();
    expect((await saved(page)).sites[0]).toBe('solar');
    await page.getByRole('button', { name: 'Феррум: свободный сектор', exact: true }).click();
    await region
      .getByRole('button', { name: /^Построить/ })
      .nth(1)
      .click();
    expect((await saved(page)).sites[2]).toBe('mine');
    expect((await saved(page)).actions).toBe(0);
    await region.getByRole('button', { name: /Завершить цикл/ }).click();
    expect((await saved(page)).cycle).toBe(2);
    await page.reload();
    await expect(page.getByText('Прогресс сохранён на этом устройстве', { exact: true })).toBeVisible();
    expect((await saved(page)).sites[2]).toBe('mine');
    expect((await saved(page)).cycle).toBe(2);
    await region.getByRole('button', { name: '+20 снабжения ↗', exact: true }).click();
    expect((await saved(page)).actions).toBe(1);
    await page.screenshot({ path: `.cache/colonial-game-${width}.png`, fullPage: true });
  });
}

test('ColonialGame: victory, frozen controls and confirmed reset', async ({ page }) => {
  const state = newGame();
  state.cycle = 10;
  state.sites = ['solar', 'relay', 'mine', 'relay', 'solar', null];
  state.stock = { credits: 100, alloy: 100, supplies: 40 };
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
    key: GAME_SAVE_KEY,
    value: JSON.stringify(state),
  });
  await openGame(page);
  await page.getByRole('button', { name: 'Маяк III: свободный сектор', exact: true }).click();
  await page.getByRole('button', { name: /^Построить/ }).click();
  await expect(page.getByRole('heading', { name: 'Кольцо на связи.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Завершить цикл/ })).toBeDisabled();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Новая экспедиция ↗', exact: true }).click();
  expect((await saved(page)).cycle).toBe(10);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Новая экспедиция ↗', exact: true }).click();
  expect((await saved(page)).cycle).toBe(1);
  expect((await saved(page)).sites).toEqual(Array(6).fill(null));
});

// Browser wiring uses a synthetic project session + intercepted API. Server
// ownership, CAS and rewards are tested separately against real PostgreSQL.
for (const width of [390, 1280]) {
  test(`ColonialGame: authenticated career, upgrades and opt-in ranking at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    const { freshProfile, prepareCommand } = await import('../../src/lib/colonialGameProgression');
    const userId = 'aaaaaaaa-1111-4111-8111-111111111111';
    const user = {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'fixture@example.test',
      app_metadata: {},
      user_metadata: { cmdr_name: 'Fixture CMDR' },
      created_at: '2026-01-01T00:00:00Z',
    };
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const token = [
      Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
      Buffer.from(
        JSON.stringify({ sub: userId, exp: expires, role: 'authenticated', aud: 'authenticated' }),
      ).toString('base64url'),
      'fixture-only-not-a-valid-signature',
    ].join('.');
    const session = {
      access_token: token,
      refresh_token: 'fixture-only',
      token_type: 'bearer',
      expires_at: expires,
      expires_in: 3600,
      user,
    };
    await page
      .context()
      .addCookies([
        {
          name: 'sb-edrc-auth-token',
          value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url'),
          url: baseURL!,
        },
      ]);
    const profile = freshProfile();
    profile.xp = 400;
    profile.wins = 2;
    profile.completed = 2;
    profile.bestScore = 1700;
    let account = { version: 1, profile };
    await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
    await page.route('**/auth/v1/**', (route) => route.fulfill({ json: user }));
    await page.route('**/api/colonial-game', async (route) => {
      if (route.request().method() === 'POST') {
        const { version, ...command } = route.request().postDataJSON();
        expect(version).toBe(account.version);
        account = {
          version: version + 1,
          profile: prepareCommand(account.profile, command, {
            id: '11111111-2222-4333-8444-555555555555',
            seed: 731,
          }),
        };
        await route.fulfill({ json: { account } });
      } else
        await route.fulfill({
          json: {
            account,
            leaderboard: account.profile.visible
              ? [{ rank: 1, name: 'Fixture CMDR', score: 1700, level: 3, wins: 2, isYou: true }]
              : [],
          },
        });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ColonialGame');
    await expect(page.getByRole('button', { name: 'Новая кампания', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Прокачка', exact: true }).click();
    await page.getByRole('button', { name: 'Улучшить · 1 очко', exact: true }).first().click();
    await expect.poll(() => account.profile.upgrades.logistics).toBe(1);
    await page.getByRole('button', { name: 'Экспедиция', exact: true }).click();
    await page.getByRole('button', { name: 'Рейтинговый старт', exact: true }).click();
    await expect(page.getByText('Прогресс сохранён в аккаунте проекта', { exact: true })).toBeVisible();
    expect(account.profile.run!.state.stock.credits).toBe(120);
    await page.getByRole('button', { name: 'Лидерборд', exact: true }).click();
    await page.getByRole('checkbox', { name: /Показывать мой лучший результат/ }).check();
    await expect(page.getByRole('cell', { name: 'Fixture CMDR · вы', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(
      true,
    );
    await page.getByRole('checkbox', { name: /Показывать мой лучший результат/ }).uncheck();
    await expect(page.getByRole('cell', { name: 'Fixture CMDR · вы', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ачивки', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Достижения/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: `.cache/colonial-game-career-${width}.png`, fullPage: true });
  });
}
