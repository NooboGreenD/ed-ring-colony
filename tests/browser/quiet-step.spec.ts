import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import solutions from '../../scripts/tests/fixtures/quiet-step-solutions.json';

const key = 'ed-ring:quiet-step:v1';
const game = (page: Page) => page.getByLabel('Игра Тихий ход', { exact: true });
const turn = (page: Page) => game(page).getByLabel('Номер хода', { exact: true });
async function begin(page: Page) {
  await page.goto('/QuietStep');
  await game(page)
    .getByRole('button', { name: /Принять первый заказ/ })
    .click();
  await game(page)
    .getByRole('button', { name: /Понятно, начинаем/ })
    .click();
  await expect(turn(page)).toHaveText('00');
}
async function play(
  page: Page,
  actions: { type: string; dir?: string }[],
  initial = 0,
  touch = false,
) {
  const names: Record<string, string> = {
    up: 'Шаг вверх',
    down: 'Шаг вниз',
    left: 'Шаг влево',
    right: 'Шаг вправо',
  };
  const keys: Record<string, string> = {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
  };
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (touch)
      await game(page)
        .getByRole('button', {
          name:
            action.type === 'move'
              ? names[action.dir!]
              : action.type === 'wait'
                ? /Выждать ход/
                : /Взаимодействовать/,
        })
        .click();
    else
      await page.keyboard.press(
        action.type === 'move' ? keys[action.dir!] : action.type === 'wait' ? 'KeyQ' : 'KeyE',
      );
    await expect(turn(page)).toHaveText(String(initial + i + 1).padStart(2, '0'));
  }
}

test('Quiet Step: complete all three operations by real keyboard actions and restore campaign win', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await begin(page);
  await expect(game(page).getByRole('button', { name: /02 Чужие секреты/ })).toBeDisabled();
  await play(page, solutions.first);
  await expect(game(page).getByRole('heading', { name: 'Ни одного лишнего следа.' })).toBeVisible();
  await expect(game(page).getByText(/Ранг: Призрак/)).toBeVisible();
  await game(page)
    .getByRole('button', { name: /Следующая операция/ })
    .click();
  await expect(
    game(page).getByRole('heading', { name: 'Чужие секреты', exact: true }),
  ).toBeVisible();
  await play(page, solutions.archive);
  await game(page)
    .getByRole('button', { name: /Следующая операция/ })
    .click();
  await play(page, solutions.penthouse);
  await expect(game(page).getByRole('link', { name: /Кампания пройдена/ })).toBeVisible();
  await page.reload();
  await expect(game(page).getByRole('heading', { name: 'Ни одного лишнего следа.' })).toBeVisible();
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);
  expect(Object.keys(saved.completions)).toEqual(['first', 'archive', 'penthouse']);
  expect(saved.actions).toHaveLength(solutions.penthouse.length);
  expect(errors).toEqual([]);
  await game(page).evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({ path: '.cache/quiet-step-campaign-desktop.png' });
});

test('Quiet Step: mobile touch playthrough, save/resume, projection and no horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/QuietStep');
  await expect(game(page).getByRole('button', { name: /Принять первый заказ/ })).toBeVisible();
  expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  await page.screenshot({ path: '.cache/quiet-step-landing-mobile.png' });
  await game(page)
    .getByRole('button', { name: /Принять первый заказ/ })
    .click();
  await game(page)
    .getByRole('button', { name: /Понятно, начинаем/ })
    .click();
  await expect(game(page).getByLabel('Следующий ход охраны')).toBeChecked();
  await game(page).getByLabel('Следующий ход охраны').uncheck();
  await game(page).getByLabel('Следующий ход охраны').check();
  await play(page, solutions.first.slice(0, 8), 0, true);
  await page.reload();
  await expect(turn(page)).toHaveText('08');
  await expect(game(page).getByText('Камеры активны', { exact: true })).toBeVisible();
  expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  await game(page).evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({ path: '.cache/quiet-step-map-mobile.png' });
  await play(page, solutions.first.slice(8), 8, true);
  await expect(game(page).getByRole('heading', { name: 'Ни одного лишнего следа.' })).toBeVisible();
  expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
});

test('Quiet Step: gadgets, aim cancellation, undo and invalid actions do not consume hidden turns', async ({
  page,
}) => {
  await begin(page);
  await page.keyboard.press('ArrowUp');
  await expect(turn(page)).toHaveText('00');
  await expect(game(page).getByRole('status')).toContainText('стена');
  await game(page)
    .getByRole('button', { name: /Дымовая капсула/ })
    .click();
  await expect(turn(page)).toHaveText('01');
  await expect(game(page).getByText('Дым: ещё 2 хода защиты', { exact: true })).toBeVisible();
  await page.keyboard.press('KeyZ');
  await expect(turn(page)).toHaveText('00');
  await game(page)
    .getByRole('button', { name: /Шумовая приманка/ })
    .click();
  await expect(turn(page)).toHaveText('00');
  await page.keyboard.press('ArrowRight');
  await expect(turn(page)).toHaveText('00');
  await page.keyboard.press('Escape');
  await expect(game(page).getByRole('button', { name: /Шумовая приманка/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.keyboard.press('KeyG');
  await game(page)
    .getByRole('button', { name: 'Бросить приманку: столбец 3, строка 2', exact: true })
    .click();
  await expect(turn(page)).toHaveText('01');
  await expect(game(page).getByText('Приманка: ещё 2 хода', { exact: true })).toBeVisible();
  await page.keyboard.press('KeyZ');
  await expect(turn(page)).toHaveText('00');
  await game(page).evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({ path: '.cache/quiet-step-map-desktop.png' });
});

test('Quiet Step: caught state persists, undo recovers the exact preceding turn', async ({
  page,
}) => {
  await begin(page);
  // This alternate route deliberately enters the first patrol's next field of view.
  await play(page, [
    { type: 'move', dir: 'down' },
    { type: 'move', dir: 'down' },
    ...Array(4).fill({ type: 'move', dir: 'right' }),
  ]);
  // If caught earlier the next action would be rejected, so the deterministic path is asserted here.
  await expect(
    game(page).getByRole('heading', { name: 'Вас заметили.', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    game(page).getByRole('heading', { name: 'Вас заметили.', exact: true }),
  ).toBeVisible();
  await game(page)
    .getByRole('button', { name: /Отменить ход/ })
    .click();
  await expect(
    game(page).getByRole('heading', { name: 'Вас заметили.', exact: true }),
  ).toBeHidden();
  await expect(turn(page)).toHaveText('05');
});

test('Quiet Step: catalogue launch, focus isolation, help trap, restart confirmation and exit cleanup', async ({
  page,
}) => {
  await page.goto('/mini-games');
  const card = page.locator('article[aria-labelledby="quiet-step-title"]');
  await expect(card.getByRole('heading', { name: 'Тихий ход', exact: true })).toBeVisible();
  await card.getByRole('link', { name: /Принять заказ/ }).click();
  await expect(game(page).getByRole('button', { name: /Принять первый заказ/ })).toBeVisible();
  await page.screenshot({ path: '.cache/quiet-step-landing-desktop.png' });
  await game(page)
    .getByRole('button', { name: /Принять первый заказ/ })
    .click();
  const dialog = game(page).getByRole('dialog');
  await expect(dialog.getByRole('button', { name: /Понятно, начинаем/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: /Понятно, начинаем/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await expect(turn(page)).toHaveText('01');
  await game(page).getByRole('button', { name: 'Перезапустить операцию', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Продолжить игру', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(turn(page)).toHaveText('01');
  await game(page).getByRole('button', { name: 'Перезапустить операцию', exact: true }).click();
  await dialog.getByRole('button', { name: 'Подтвердить сброс ходов', exact: true }).click();
  await expect(turn(page)).toHaveText('00');
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  expect(
    await game(page).evaluate((el) =>
      Array.from(document.body.children)
        .filter((c) => c instanceof HTMLElement && c !== el && !c.contains(el))
        .every((c) => (c as HTMLElement).inert),
    ),
  ).toBe(true);
  await game(page)
    .getByRole('link', { name: /Мини-игры/ })
    .click();
  await expect(page).toHaveURL(/\/mini-games$/);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('Quiet Step: corrupt save is preserved until explicit restart', async ({ page }) => {
  await page.addInitScript((k) => localStorage.setItem(k, '{invalid'), key);
  await page.goto('/QuietStep');
  await expect(game(page).getByRole('alert')).toContainText('не перезаписано');
  await game(page)
    .getByRole('button', { name: /Принять первый заказ/ })
    .click();
  await game(page)
    .getByRole('button', { name: /Понятно, начинаем/ })
    .click();
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe('{invalid');
  await game(page).getByRole('button', { name: 'Перезапустить операцию', exact: true }).click();
  await game(page).getByRole('button', { name: 'Подтвердить сброс ходов', exact: true }).click();
  await expect(game(page).getByRole('alert')).toBeHidden();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).actions, key)).toEqual([]);
});

test('Quiet Step: unavailable storage and failed writes leave gameplay usable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('Quota exceeded');
    };
  });
  await begin(page);
  await expect(game(page).getByRole('alert')).toContainText('Не удалось записать');
  await page.keyboard.press('ArrowDown');
  await expect(turn(page)).toHaveText('01');
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('Storage denied');
    };
  });
  await page.reload();
  await expect(game(page).getByRole('alert')).toContainText('Хранилище недоступно');
  await game(page)
    .getByRole('button', { name: /Принять первый заказ/ })
    .click();
  await game(page)
    .getByRole('button', { name: /Понятно, начинаем/ })
    .click();
  await page.keyboard.press('ArrowDown');
  await expect(turn(page)).toHaveText('01');
});

test('Quiet Step: real terminal interaction disables cameras and survives reload', async ({
  page,
}) => {
  await begin(page);
  await play(page, [
    ...Array(6).fill({ type: 'move', dir: 'down' }),
    ...Array(4).fill({ type: 'move', dir: 'right' }),
    { type: 'interact' },
  ]);
  await expect(game(page).getByText('Камеры отключены', { exact: true })).toBeVisible();
  await page.reload();
  await expect(turn(page)).toHaveText('11');
  await expect(game(page).getByText('Камеры отключены', { exact: true })).toBeVisible();
  await page.keyboard.press('KeyZ');
  await expect(game(page).getByText('Камеры активны', { exact: true })).toBeVisible();
});

test('Quiet Step: switching operations requires confirmation and keeps completed results', async ({
  page,
}) => {
  await begin(page);
  await play(page, solutions.first);
  await game(page)
    .getByRole('button', { name: /Следующая операция/ })
    .click();
  await play(page, solutions.archive.slice(0, 1));
  await game(page)
    .getByRole('button', { name: /Проба тишины/ })
    .click();
  const dialog = game(page).getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Сменить операцию?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Продолжить игру', exact: true }).click();
  await expect(turn(page)).toHaveText('01');
  await game(page)
    .getByRole('button', { name: /Проба тишины/ })
    .click();
  await dialog.getByRole('button', { name: 'Подтвердить сброс ходов', exact: true }).click();
  await expect(turn(page)).toHaveText('00');
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);
  expect(saved.missionId).toBe('first');
  expect(saved.completions.first).toHaveLength(solutions.first.length);
  await expect(game(page).getByRole('button', { name: /Чужие секреты/ })).toBeEnabled();
  await expect(game(page).getByRole('button', { name: /Выше только ночь/ })).toBeDisabled();
});

test('Quiet Step: thinking for two minutes never advances an enemy or consumes a turn', async ({
  page,
}) => {
  await begin(page);
  const before = await page.evaluate((k) => localStorage.getItem(k), key);
  await page.clock.install();
  await page.clock.fastForward(120_000);
  await expect(turn(page)).toHaveText('00');
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(before);
});

test('Quiet Step: mobile gadgets stay by the map and aim scrolls to a touch target', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await begin(page);
  await game(page)
    .getByRole('button', { name: /Дымовая капсула/ })
    .click();
  await expect(turn(page)).toHaveText('01');
  await game(page)
    .getByRole('button', { name: /Шумовая приманка/ })
    .click();
  const target = game(page).getByRole('button', {
    name: 'Бросить приманку: столбец 3, строка 2',
    exact: true,
  });
  await expect(target).toBeInViewport();
  await target.click();
  await expect(turn(page)).toHaveText('02');
  expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
});

test('Quiet Step: orbital HUD remains legible and fits compact landing screens', async ({
  page,
}) => {
  await page.goto('/QuietStep');
  await expect(game(page).getByRole('button', { name: /Принять первый заказ/ })).toBeVisible();
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(game(page).getByText('КОРИОЛИС «КОНТУР»', { exact: true })).toBeVisible();
    expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  }
});
