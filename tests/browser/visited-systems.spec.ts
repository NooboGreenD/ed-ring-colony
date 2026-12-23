import { test, expect, type Page } from '@playwright/test';
const userId = '11111111-1111-4111-8111-111111111111';
async function setup(page: Page, signedIn = true) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ signedIn, userId }) => {
      localStorage.setItem('ed-ring-locale', 'ru');
      if (signedIn) {
        const exp = Math.floor(Date.now() / 1000) + 86400;
        const enc = (o: object) =>
          btoa(JSON.stringify(o))
            .replace(/=/g, '')
            .replace(/\+/g, '-')
            .replace(/\//g, '_');
        const access_token =
          enc({ alg: 'HS256', typ: 'JWT' }) +
          '.' +
          enc({ sub: userId, role: 'authenticated', exp }) +
          '.test';
        const session = {
          access_token,
          refresh_token: 'test-refresh',
          expires_at: exp,
          expires_in: 86400,
          token_type: 'bearer',
          user: {
            id: userId,
            aud: 'authenticated',
            role: 'authenticated',
            email: 'test@example.test',
            app_metadata: {},
            user_metadata: {},
          },
        };
        document.cookie =
          'sb-edrc-auth-token=base64-' +
          enc(session) +
          '; path=/; SameSite=Lax';
      }
    },
    { signedIn, userId },
  );
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({
      json: {
        id: userId,
        aud: 'authenticated',
        role: 'authenticated',
        app_metadata: {},
        user_metadata: {},
      },
    }),
  );
  let requests = 0,
    unauthorized = false;
  await page.route('**/api/atlas/visited**', (route) => {
    requests++;
    if (unauthorized)
      return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
    const after = new URL(route.request().url()).searchParams.get('after');
    return route.fulfill({
      json: {
        systems: Array.from({ length: after ? 105 : 1000 }, (_, i) => {
          const n = (after ? 1000 : 0) + i;
          return {
            key: 'system ' + String(n).padStart(4, '0'),
            name: 'System ' + String(n).padStart(4, '0'),
            x: n + 250,
            y: 0,
            z: 120,
            lastVisitedAt: '2025-01-01T00:00:00Z',
          };
        }),
        next: after ? null : 'system 0999',
      },
    });
  });
  return {
    errors,
    requests: () => requests,
    expire: () => {
      unauthorized = true;
    },
  };
}
test('private layer is lazy, loads beyond 1000, searches all points and focuses; unauthorized refresh removes private data', async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await setup(page);
  await page.goto('/atlas');
  await expect(
    page.getByRole('tab', { name: 'Мои системы', exact: true }),
  ).toBeVisible();
  expect(app.requests()).toBe(0);
  await page.getByRole('tab', { name: 'Мои системы', exact: true }).click();
  const panel = page.locator('.visited-panel');
  await expect(panel.getByRole('status').last()).toContainText(
    'Найдено: 1105 · загружено: 1105',
  );
  expect(app.requests()).toBe(2);
  await expect(panel.locator('li')).toHaveCount(100);
  await panel.getByRole('button', { name: 'Показать ещё 100' }).click();
  await expect(panel.locator('li')).toHaveCount(200);
  await panel.getByRole('textbox').fill('System 1104');
  await expect(panel.locator('li')).toHaveCount(1);
  await panel
    .getByRole('button', {
      name: 'Показать на карте: System 1104',
      exact: true,
    })
    .click();
  await expect(page.locator('[data-visited-card]')).toContainText(
    'System 1104',
  );
  await expect(
    page.locator('[data-visited-marker="system 1104"]'),
  ).toBeInViewport({ timeout: 20000 });
  let previous = '',
    stable = 0;
  await expect
    .poll(
      async () => {
        const box = await page
          .locator('[data-visited-marker="system 1104"]')
          .boundingBox();
        const current = JSON.stringify(
          box && { x: Math.round(box.x), y: Math.round(box.y) },
        );
        stable = current === previous ? stable + 1 : 0;
        previous = current;
        return stable;
      },
      { timeout: 20000, intervals: [300] },
    )
    .toBeGreaterThanOrEqual(2);
  const markerBounds = await page
    .locator('[data-visited-marker="system 1104"]')
    .boundingBox();
  expect(markerBounds).not.toBeNull();
  await page
    .getByRole('button', {
      name: 'Закрыть карточку посещённой системы',
      exact: true,
    })
    .click();
  await expect(page.locator('[data-visited-card]')).toHaveCount(0);
  // The label sits 24px above its point; choose the actual point through the shared spatial picker.
  await page.mouse.click(
    markerBounds!.x + markerBounds!.width / 2,
    markerBounds!.y + markerBounds!.height / 2 + 24,
  );
  await expect(page.locator('[data-visited-card]')).toContainText(
    'System 1104',
  );
  await page.screenshot({ path: '.cache/visited-systems-desktop.png' });
  await panel.getByRole('checkbox').uncheck();
  await expect(page.locator('[data-visited-card]')).toHaveCount(0);
  expect(app.requests()).toBe(2);
  await panel.getByRole('checkbox').check();
  app.expire();
  await panel.getByRole('button', { name: 'Обновить мои посещения' }).click();
  await expect(
    panel.getByRole('link', { name: 'Войдите, чтобы увидеть свои посещения' }),
  ).toBeVisible();
  await expect(panel.locator('li')).toHaveCount(0);
  await expect(page.locator('[data-visited-card]')).toHaveCount(0);
  expect(app.errors).toEqual([]);
});
test('guest sees login and cannot fetch personal locations', async ({
  page,
  request,
}) => {
  const app = await setup(page, false);
  await page.goto('/atlas?tab=visited');
  await expect(
    page
      .locator('.visited-panel')
      .getByRole('link', { name: 'Войдите, чтобы увидеть свои посещения' }),
  ).toBeVisible();
  expect(app.requests()).toBe(0);
  const response = await request.get('/api/atlas/visited');
  expect(response.status()).toBe(401);
  expect(response.headers()['cache-control']).toContain('no-store');
});
test('visited systems panel fits a narrow mobile viewport', async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/atlas?tab=visited');
  const panel = page.locator('.visited-panel');
  await expect(panel.getByRole('status').last()).toContainText('1105');
  await panel.getByRole('textbox').fill('1104');
  await expect(panel.locator('li')).toHaveCount(1);
  expect(
    await page
      .locator('.atlas-sidebar-body')
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.screenshot({ path: '.cache/visited-systems-mobile.png' });
});
