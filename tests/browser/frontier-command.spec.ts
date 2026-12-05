import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { campaignWitness } from "../../scripts/tests/helpers/frontier-campaign.mjs";
test.describe.configure({ timeout: 120_000 });
const key = "ed-ring:frontier-command:v1";
const game = (p: Page) =>
  p.getByLabel("Игра Командование Дальний рубеж", { exact: true });
const feedback = (p: Page) => game(p).getByRole("status").last();
const scale = (p: Page, name: string) =>
  game(p)
    .getByRole("navigation", { name: "Масштаб командования" })
    .getByRole("button", { name: new RegExp(name) });
async function begin(p: Page) {
  await p.clock.install();
  await p.goto("/FrontierCommand");
  await game(p)
    .getByRole("button", { name: /Начать экспедицию/ })
    .click();
  await p.getByRole("button", { name: /Принять командование/ }).click();
  await game(p)
    .getByRole("button", { name: /Ⅱ Пауза/ })
    .click();
}
async function resume(p: Page) {
  await game(p)
    .getByRole("button", { name: /▶ Продолжить/ })
    .first()
    .click();
}
async function worldClick(
  p: Page,
  label: string,
  point: { x: number; y: number },
) {
  const board = game(p).getByRole("group", { name: label, exact: true });
  await board.scrollIntoViewIfNeeded();
  const location = await board.evaluate((el, point) => {
    const svg = el as unknown as SVGSVGElement;
    const p = svg.createSVGPoint();
    p.x = point.x;
    p.y = point.y;
    const screen = p.matrixTransform(svg.getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  }, point);
  await p.mouse.click(location.x, location.y);
}
async function save(p: Page) {
  await p.clock.runFor(5500);
  const button = game(p).getByRole("button", {
    name: "Сохранить кампанию",
    exact: true,
  });
  if (await button.isVisible()) await button.click();
  return await p.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);
}
async function fits(p: Page) {
  expect(
    await game(p).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
}

test("catalogue launch, cinematic landing and isolated fullscreen restore site scrolling on exit", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/mini-games");
  await page.locator('a[href="/FrontierCommand"]').click();
  await expect(
    game(page).getByRole("heading", { name: /За пределами/ }),
  ).toBeVisible();
  await fits(page);
  await page.screenshot({ path: ".cache/frontier-desktop-landing.png" });
  expect(
    await page.locator("body").evaluate((el) =>
      Array.from(el.children)
        .filter(
          (c) =>
            c instanceof HTMLElement &&
            c.getAttribute("aria-label") !==
              "Игра Командование Дальний рубеж" &&
            c.tagName !== "SCRIPT",
        )
        .every((c) => (c as HTMLElement).inert),
    ),
  ).toBe(true);
  await game(page)
    .getByRole("link", { name: /Каталог/ })
    .click();
  await expect(page).toHaveURL(/mini-games/);
  expect(
    await page.locator("body").evaluate((el) => el.style.overflow),
  ).not.toBe("hidden");
  expect(errors).toEqual([]);
});

test("construction, income, ship production, commander skills, pause and journal restore work together", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await begin(page);
  await game(page)
    .getByRole("button", { name: "Снабжение", exact: true })
    .click();
  await game(page)
    .getByRole("button", { name: /Добывающий комплекс/ })
    .click();
  await expect(feedback(page)).toContainText("укажите клетку");
  await worldClick(page, "Тактическая карта поверхности", { x: 264, y: 408 });
  await expect(feedback(page)).toContainText("Строительство началось");
  let journal = await save(page);
  expect(journal.paused).toBe(true);
  expect(
    journal.buildings.find((b: { kind: string }) => b.kind === "mine").progress,
  ).toBe(0);
  await game(page)
    .getByRole("button", { name: /Фрегат «Бастион»/ })
    .click();
  await expect(feedback(page)).toContainText("заказ добавлен");
  await game(page)
    .getByRole("button", { name: /Командир/, exact: false })
    .filter({ hasText: "Командир" })
    .first()
    .click();
  await game(page)
    .getByRole("button", { name: /Изучить: Инженерия/ })
    .click();
  await expect(game(page).getByLabel("Очки навыков")).toHaveText("0");
  await resume(page);
  await page.clock.runFor(16000);
  await game(page)
    .getByRole("button", { name: /Ⅱ Пауза/ })
    .click();
  journal = await save(page);
  expect(journal.milestones).toContain("mine");
  expect(
    journal.units.filter(
      (u: { side: string; kind: string }) =>
        u.side === "player" && u.kind === "frigate",
    ),
  ).toHaveLength(2);
  expect(journal.commander.skills.engineering).toBe(1);
  await page.reload();
  await expect(
    game(page).getByRole("button", { name: /▶ Продолжить/ }),
  ).toBeVisible();
  await game(page)
    .getByRole("button", { name: /Командир/ })
    .first()
    .click();
  await expect(game(page).getByText("1 / 3", { exact: true })).toBeVisible();
});

test("real orders select/move ships, hyperspace fleet reaches neighboring system and fights autonomous pirates", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await begin(page);
  await scale(page, "Орбита").click();
  await game(page).getByRole("button", { name: "Выбрать весь отряд" }).click();
  await worldClick(page, "Тактическая карта орбиты", { x: 400, y: 470 });
  await expect(feedback(page)).toContainText("Перемещение");
  await page.clock.runFor(5000);
  let journal = await save(page);
  expect(
    journal.units.find((u: { id: string }) => u.id === "u5").order,
  ).not.toBeNull(); // paused orders do not move
  await scale(page, "Сектор").click();
  await game(page)
    .getByRole("button", { name: "Пояс Кеплера: разведана", exact: true })
    .click();
  await game(page)
    .getByRole("button", { name: /Гиперпереход →/ })
    .click();
  journal = await save(page);
  expect(journal.transit.to).toBe("belt");
  expect(journal.transit.remaining).toBe(8);
  await resume(page);
  await page.clock.runFor(8500);
  await expect(
    game(page)
      .getByRole("region", { name: "Командная проекция" })
      .getByRole("heading", { name: /Пояс Кеплера/ }),
  ).toBeVisible();
  await game(page).getByRole("button", { name: "Выбрать весь отряд" }).click();
  await game(page)
    .getByRole("button", { name: /Атака A|^Атака$/ })
    .click();
  await worldClick(page, "Тактическая карта орбиты", { x: 650, y: 210 });
  await page.clock.runFor(55000);
  await game(page)
    .getByRole("button", { name: /ЭМИ-импульс/ })
    .click();
  await page.clock.runFor(25000);
  await game(page)
    .getByRole("button", { name: /Ⅱ Пауза/ })
    .click();
  journal = await save(page);
  expect(
    journal.events.some((e: { text: string }) => /Уничтожен/.test(e.text)),
  ).toBe(true);
  expect(journal.commander.xp).toBeGreaterThan(0);
  expect(journal.active).toBe("belt");
  await page.screenshot({ path: ".cache/frontier-orbit-battle.png" });
});

test("final assault captured via a real ground order ends campaign and survives reload", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const witness = campaignWitness(true);
  expect(witness.status).toBe("active");
  await page.addInitScript(
    ({ key, witness }) => {
      if (!sessionStorage.getItem("fc-seeded")) {
        localStorage.setItem(key, JSON.stringify(witness));
        sessionStorage.setItem("fc-seeded", "yes");
      }
    },
    { key, witness },
  );
  await page.clock.install();
  await page.goto("/FrontierCommand");
  await expect(
    game(page).getByRole("button", { name: /▶ Продолжить/ }),
  ).toBeVisible();
  await game(page).getByRole("button", { name: "Выбрать весь отряд" }).click();
  await worldClick(page, "Тактическая карта поверхности", { x: 790, y: 120 });
  await resume(page);
  await page.clock.runFor(50000);
  await expect(
    game(page).getByRole("heading", {
      name: "Дальний рубеж под вашим контролем.",
    }),
  ).toBeVisible();
  let journal = await save(page);
  expect(journal.status).toBe("won");
  expect(journal.owners.citadel).toBe("player");
  await page.reload();
  await expect(
    game(page).getByRole("heading", {
      name: "Дальний рубеж под вашим контролем.",
    }),
  ).toBeVisible();
  await page.screenshot({ path: ".cache/frontier-campaign-victory.png" });
});

test("320, 360 and 390px layouts fit, touch build placement auto-scrolls to the map and focus mode remains usable", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.clock.install();
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/FrontierCommand");
    await expect(
      game(page).getByRole("button", { name: /Начать экспедицию/ }),
    ).toBeVisible();
    await fits(page);
  }
  await page.screenshot({ path: ".cache/frontier-mobile-landing.png" });
  await game(page)
    .getByRole("button", { name: /Начать экспедицию/ })
    .click();
  await page.getByRole("button", { name: /Принять командование/ }).click();
  await game(page)
    .getByRole("button", { name: /Ⅱ Пауза/ })
    .click();
  await game(page)
    .getByRole("button", { name: "Снабжение", exact: true })
    .click();
  await game(page)
    .getByRole("button", { name: /Добывающий комплекс/ })
    .click();
  await expect(
    game(page).getByRole("group", {
      name: "Тактическая карта поверхности",
      exact: true,
    }),
  ).toBeInViewport();
  await worldClick(page, "Тактическая карта поверхности", { x: 264, y: 408 });
  await expect(feedback(page)).toContainText("Строительство началось");
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await fits(page);
  }
  await game(page).getByRole("button", { name: "Тактический экран" }).click();
  await game(page)
    .getByRole("button", { name: "Приблизить карту", exact: true })
    .click();
  await expect(
    game(page).getByRole("group", {
      name: "Тактическая карта поверхности",
      exact: true,
    }),
  ).not.toHaveAttribute("viewBox", "0 0 960 672");
  await game(page)
    .getByRole("button", { name: "Сместить карту вправо", exact: true })
    .click();
  await game(page)
    .getByRole("button", { name: "Вся карта", exact: true })
    .click();
  await fits(page);
  await page.screenshot({ path: ".cache/frontier-mobile-tactical.png" });
  await game(page).getByRole("button", { name: "Выбрать весь отряд" }).click();
  await worldClick(page, "Тактическая карта поверхности", { x: 360, y: 470 });
  await expect(feedback(page)).toContainText("Перемещение");
  await game(page).getByRole("button", { name: "Тактический экран" }).click();
  await expect(
    game(page).getByRole("button", { name: "Снабжение", exact: true }),
  ).toBeVisible();
});

test("help traps focus and pauses simulation; restart cancellation preserves campaign and confirmation replaces only this game", async ({
  page,
}) => {
  await begin(page);
  await page.evaluate(() =>
    localStorage.setItem("ed-ring:quiet-step:v1", "sentinel"),
  );
  await resume(page);
  await game(page)
    .getByRole("button", { name: /Инструктаж/ })
    .click();
  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible();
  await page.clock.runFor(60000);
  await page.keyboard.press("Shift+Tab");
  expect(
    await modal.evaluate((el) => el.contains(document.activeElement)),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
  await game(page)
    .getByRole("button", { name: "Новая кампания", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Сохранить текущую кампанию" })
    .click();
  await expect(
    game(page).getByRole("heading", { name: /Карта Дальнего/ }),
  ).toBeVisible();
  await game(page)
    .getByRole("button", { name: "Новая кампания", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Подтвердить новую кампанию" })
    .click();
  await expect(
    game(page).getByRole("button", { name: /Начать экспедицию/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("ed-ring:quiet-step:v1")),
  ).toBe("sentinel");
});

test("corrupt save is preserved until explicit replacement, unavailable writes do not prevent play", async ({
  page,
}) => {
  await page.addInitScript((k) => {
    if (!sessionStorage.getItem("fc-corrupt")) {
      localStorage.setItem(k, "{broken");
      sessionStorage.setItem("fc-corrupt", "yes");
    }
  }, key);
  await page.goto("/FrontierCommand");
  await expect(game(page).getByRole("alert")).toContainText("не перезаписана");
  await game(page)
    .getByRole("button", { name: /Начать экспедицию/ })
    .click();
  await page.getByRole("button", { name: /Принять командование/ }).click();
  await game(page)
    .getByRole("button", { name: "Сохранить кампанию", exact: true })
    .click();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(
    "{broken",
  );
  await game(page)
    .getByRole("button", { name: "Новая кампания", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Подтвердить новую кампанию" })
    .click();
  expect(
    JSON.parse((await page.evaluate((k) => localStorage.getItem(k), key))!)
      .version,
  ).toBe(1);
  await page.addInitScript(() =>
    Object.defineProperty(Storage.prototype, "setItem", {
      value() {
        throw Error("blocked");
      },
    }),
  );
  await page.reload();
  await expect(game(page).getByRole("alert")).toContainText(
    "Не удалось сохранить",
  );
  await scale(page, "Поверхность").click();
  await expect(
    game(page).getByRole("group", {
      name: "Тактическая карта поверхности",
      exact: true,
    }),
  ).toBeVisible();
});

test("page visibility pauses the entire simulation and reload never applies offline progress", async ({
  page,
}) => {
  await begin(page);
  await resume(page);
  await page.clock.runFor(3000);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(
    game(page).getByRole("button", { name: /▶ Продолжить/ }),
  ).toBeVisible();
  const before = await save(page);
  await page.clock.runFor(120000);
  const after = await save(page);
  expect(after.tick).toBe(before.tick);
  expect(after.resources).toEqual(before.resources);
  await page.reload();
  await expect(
    game(page).getByRole("button", { name: /▶ Продолжить/ }),
  ).toBeVisible();
});

test("production cancellation, market recovery and keyboard-accessible map orders perform real state changes", async ({
  page,
}) => {
  await begin(page);
  await game(page)
    .getByRole("button", { name: "Снабжение", exact: true })
    .click();
  await game(page)
    .getByRole("button", { name: /Купить 50 сплава/ })
    .click();
  await expect(feedback(page)).toContainText("50 сплава");
  await game(page)
    .getByRole("button", { name: /Разведчик «Искра»/ })
    .click();
  await game(page)
    .getByRole("button", { name: /Отменить заказ/ })
    .click();
  await expect(feedback(page)).toContainText("75%");
  await scale(page, "Орбита").click();
  await game(page).getByRole("button", { name: "Выбрать весь отряд" }).click();
  const board = game(page).getByRole("group", {
    name: "Тактическая карта орбиты",
    exact: true,
  });
  await board.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(feedback(page)).toContainText("Перемещение");
});

test("automatic journal records paused orders without manual save and blocked reads leave a playable memory-only campaign", async ({
  page,
}) => {
  await begin(page);
  await game(page)
    .getByRole("button", { name: "Снабжение", exact: true })
    .click();
  await game(page)
    .getByRole("button", { name: /Разведчик «Искра»/ })
    .click();
  await page.clock.runFor(6000);
  const stored = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!),
    key,
  );
  expect(stored.queue).toHaveLength(1);
  expect(stored.paused).toBe(true);
  await page.addInitScript((key) => {
    const original = Storage.prototype.getItem;
    Object.defineProperty(Storage.prototype, "getItem", {
      value(k: string) {
        if (k === key) throw Error("read-blocked");
        return original.call(this, k);
      },
    });
  }, key);
  await page.reload();
  await expect(game(page).getByRole("alert")).toContainText("недоступно");
  await game(page)
    .getByRole("button", { name: /Начать экспедицию/ })
    .click();
  await page.getByRole("button", { name: /Принять командование/ }).click();
  await scale(page, "Орбита").click();
  await expect(
    game(page).getByRole("group", {
      name: "Тактическая карта орбиты",
      exact: true,
    }),
  ).toBeVisible();
});
