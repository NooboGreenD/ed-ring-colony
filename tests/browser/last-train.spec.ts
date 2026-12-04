import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const key = 'ed-ring:last-train:case-01:v1';
const game = (page: Page) => page.getByLabel('Детективная игра Последний рейс', { exact: true });
async function openCase(page: Page) {
  await page.goto('/LastTrain');
  await game(page).getByRole('button', { name: 'Открыть дело' }).click();
  await expect(game(page).getByRole('heading', { name: 'Исчезнувший пассажир' })).toBeVisible();
}
async function collectAll(page: Page) {
  for (const [room, objects] of [
    ['Купе № 7', ['Чашка на столе', 'Раскрытая папка', 'Оконная рама']],
    ['Вагон-ресторан', ['Чек у стойки', 'Часы над окном', 'Телеграмма на сиденье']],
    ['Служебный вагон', ['Журнал ключей', 'Аптечный шкаф', 'Маршрутный лист']],
    ['Багажный отсек', ['Замок перегородки', 'Предмет у сундука', 'Бумага под ящиком']],
  ] as const) {
    await game(page)
      .getByRole('button', { name: new RegExp(room) })
      .click();
    for (const object of objects)
      await game(page)
        .getByRole('button', { name: `Осмотреть: ${object}`, exact: true })
        .click();
  }
}
async function interviewAll(page: Page) {
  await game(page).getByRole('button', { name: 'Пассажиры', exact: true }).click();
  for (const [person, question, followup] of [
    ['Виктор Крамер', 'Где вы были после полуночи?', 'Официант видел вас с чаем.'],
    ['Анна Белова', 'Зачем вам был нужен Орлов?', 'Что он собирался опубликовать?'],
    ['Марк Левин', 'Мог ли Орлов потерять сознание?', 'Что за осадок в чашке?'],
  ]) {
    await game(page)
      .getByRole('button', { name: new RegExp(person) })
      .click();
    await game(page)
      .getByRole('button', { name: new RegExp(question.replace(/[?.]/g, '\\$&')) })
      .click();
    await game(page)
      .getByRole('button', { name: new RegExp(followup.replace(/[?.]/g, '\\$&')) })
      .click();
  }
}
async function proveAll(page: Page) {
  await game(page)
    .getByRole('button', { name: /Доска связей/ })
    .click();
  // Reject a plausible but insufficient pair first.
  const facts = game(page).getByRole('group', { name: /Факты из блокнота/ });
  await facts.getByRole('checkbox', { name: /Чай с осадком/ }).check();
  await facts.getByRole('checkbox', { name: /Запертое окно/ }).check();
  await game(page)
    .getByRole('button', { name: /Проверить связь/ })
    .click();
  await expect(game(page).getByRole('status').filter({ hasText: 'не доказывают' })).toBeVisible();
  await facts.getByRole('checkbox', { name: /Чай с осадком/ }).uncheck();
  await facts.getByRole('checkbox', { name: /Запертое окно/ }).uncheck();
  for (const [deduction, first, second] of [
    ['Ложь об алиби', 'Показания: Виктор Крамер', 'Точное время'],
    ['Способ исчезновения', 'Чай с осадком', 'Недостающая ампула'],
    ['Путь в багажный отсек', 'Выдача мастер-ключа', 'Пуговица с якорем'],
  ]) {
    await game(page)
      .getByRole('button', { name: new RegExp(deduction) })
      .click();
    const picker = game(page).getByRole('group', { name: /Факты из блокнота/ });
    await picker.getByRole('checkbox', { name: new RegExp(first) }).check();
    await picker.getByRole('checkbox', { name: new RegExp(second) }).check();
    await game(page)
      .getByRole('button', { name: /Проверить связь/ })
      .click();
    await expect(game(page).getByText('✓ Вывод доказан', { exact: true })).toBeVisible();
  }
}

test('Last Train: full investigation, contradictions, wrong accusation, proven ending and persistent save', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openCase(page);
  await game(page).getByRole('button', { name: 'Обвинение', exact: true }).click();
  await expect(game(page).getByText('Обвинение пока не готово')).toBeVisible();
  await collectAll(page);
  await interviewAll(page);
  await game(page)
    .getByRole('textbox', { name: 'Личные заметки' })
    .fill('Проверить журнал и пуговицу.');
  await proveAll(page);
  await game(page).evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({ path: '.cache/last-train-board-desktop.png' });
  await game(page)
    .getByRole('button', { name: /Перейти к обвинению/ })
    .click();
  await game(page).getByLabel('Подозреваемый', { exact: true }).selectOption('anna');
  await game(page)
    .getByRole('radio', { name: /Скрыть подлог тормозов/ })
    .check();
  const exhibits = game(page).getByRole('group', { name: /Вещественные доказательства/ });
  for (const title of ['Копия акта о тормозах', 'Чай с осадком', 'Выдача мастер-ключа'])
    await exhibits.getByRole('checkbox', { name: new RegExp(title) }).check();
  await game(page)
    .getByRole('button', { name: /Предъявить обвинение/ })
    .click();
  await expect(
    game(page).getByRole('status').filter({ hasText: 'Версия не объясняет' }),
  ).toBeVisible();
  await game(page).getByLabel('Подозреваемый', { exact: true }).selectOption('kramer');
  await game(page)
    .getByRole('button', { name: /Предъявить обвинение/ })
    .click();
  await expect(game(page).getByRole('heading', { name: /Правда осталась/ })).toBeVisible();
  await page.reload();
  await expect(game(page).getByRole('heading', { name: /Правда осталась/ })).toBeVisible();
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);
  expect(saved.solved).toBe(true);
  expect(saved.notes).toBe('Проверить журнал и пуговицу.');
  expect(saved.clues).toHaveLength(12);
  expect(saved.statements).toHaveLength(6);
  expect(errors).toEqual([]);
  await page.screenshot({ path: '.cache/last-train-ending-desktop.png' });
});

test('Last Train: mobile inspection, save/resume, reset cancellation, no horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/LastTrain');
  await expect(game(page).getByRole('button', { name: 'Открыть дело' })).toBeVisible();
  await page.screenshot({ path: '.cache/last-train-landing-mobile.png' });
  await game(page).getByRole('button', { name: 'Открыть дело' }).click();
  await game(page).getByRole('button', { name: 'Осмотреть: Чашка на столе', exact: true }).click();
  await expect(
    game(page).getByRole('heading', { name: 'Чай с осадком', exact: true }),
  ).toBeVisible();
  await game(page).getByRole('textbox', { name: 'Личные заметки' }).fill('Чашка важна.');
  await page.reload();
  await expect(game(page).getByRole('heading', { name: 'Исчезнувший пассажир' })).toBeVisible();
  await expect(game(page).getByRole('textbox', { name: 'Личные заметки' })).toHaveValue(
    'Чашка важна.',
  );
  await expect(game(page).getByText('1 из 3 улик', { exact: true })).toBeVisible();
  const overflow = await game(page).evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(overflow).toBe(false);
  await game(page).evaluate((el) => el.scrollTo(0, 0));
  await page.screenshot({ path: '.cache/last-train-investigation-mobile.png' });
  await game(page).getByRole('button', { name: 'Начать заново', exact: true }).click();
  const dialog = game(page).getByRole('alertdialog');
  await expect(dialog.getByRole('button', { name: 'Продолжить расследование' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Удалить прогресс' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Продолжить расследование' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).clues, key)).toEqual([
    'tea',
  ]);
  await game(page).getByRole('button', { name: 'Начать заново', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить прогресс' }).click();
  await expect(game(page).getByRole('button', { name: 'Открыть дело' })).toBeVisible();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).clues, key)).toEqual([]);
});

test('Last Train: catalogue entry, immersive focus isolation and return restore site scrolling', async ({
  page,
}) => {
  await page.goto('/mini-games');
  const card = page.locator('article[aria-labelledby="last-train-title"]');
  await expect(card.getByRole('heading', { name: 'Последний рейс', exact: true })).toBeVisible();
  await card.getByRole('link', { name: /Открыть дело/ }).click();
  await expect(game(page).getByRole('button', { name: 'Открыть дело' })).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  const isolated = await game(page).evaluate((el) =>
    Array.from(document.body.children)
      .filter((child) => child instanceof HTMLElement && child !== el && !child.contains(el))
      .every((child) => (child as HTMLElement).inert),
  );
  expect(isolated).toBe(true);
  await page.screenshot({ path: '.cache/last-train-landing-desktop.png' });
  await game(page)
    .getByRole('link', { name: /Мини-игры/ })
    .click();
  await expect(page).toHaveURL(/\/mini-games$/);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  await expect(page.getByRole('heading', { name: 'Последний рейс', exact: true })).toBeVisible();
});

test('Last Train: corrupt save stays untouched and unavailable storage is reported', async ({
  page,
}) => {
  await page.addInitScript((k) => localStorage.setItem(k, '{unreadable'), key);
  await page.goto('/LastTrain');
  await expect(game(page).getByRole('status')).toContainText('не перезаписано');
  await game(page).getByRole('button', { name: 'Открыть дело' }).click();
  await game(page).getByRole('button', { name: 'Осмотреть: Чашка на столе', exact: true }).click();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe('{unreadable');
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('Storage denied');
    };
    Storage.prototype.setItem = () => {
      throw new Error('Storage denied');
    };
  });
  await page.reload();
  await expect(game(page).getByRole('status')).toContainText('Хранилище браузера недоступно');
  await game(page).getByRole('button', { name: 'Открыть дело' }).click();
  await game(page).getByRole('button', { name: 'Осмотреть: Чашка на столе', exact: true }).click();
  await expect(
    game(page).getByRole('heading', { name: 'Чай с осадком', exact: true }),
  ).toBeVisible();
});

test('Last Train: narrow-screen deductions and accusation remain usable without overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openCase(page);
  await collectAll(page);
  await interviewAll(page);
  await proveAll(page);
  expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  await game(page)
    .getByRole('button', { name: /Перейти к обвинению/ })
    .click();
  await game(page).getByLabel('Подозреваемый', { exact: true }).selectOption('kramer');
  await game(page)
    .getByRole('radio', { name: /Скрыть подлог тормозов/ })
    .check();
  const exhibits = game(page).getByRole('group', { name: /Вещественные доказательства/ });
  for (const title of ['Копирка с акта', 'Недостающая ампула', 'Пуговица с якорем'])
    await exhibits.getByRole('checkbox', { name: new RegExp(title) }).check();
  expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  await game(page)
    .getByRole('button', { name: /Предъявить обвинение/ })
    .click();
  await expect(game(page).getByRole('heading', { name: /Правда осталась/ })).toBeVisible();
  expect(await game(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
});

test('Last Train: failed writes warn but do not prevent investigation', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('Quota exceeded');
    };
  });
  await openCase(page);
  await expect(game(page).getByRole('status')).toContainText('Не удалось сохранить');
  await game(page).getByRole('button', { name: 'Осмотреть: Чашка на столе', exact: true }).click();
  await expect(
    game(page).getByRole('heading', { name: 'Чай с осадком', exact: true }),
  ).toBeVisible();
  await expect(game(page).getByText('1 из 3 улик', { exact: true })).toBeVisible();
});
