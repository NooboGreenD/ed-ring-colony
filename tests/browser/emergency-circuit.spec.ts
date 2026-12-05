import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import solutions from "../../scripts/tests/fixtures/emergency-circuit-solutions.json";
const key = "ed-ring:emergency-circuit:v1";
const game = (page: Page) =>
  page.getByLabel("Игра Аварийный контур", { exact: true });
async function begin(page: Page) {
  await page.goto("/EmergencyCircuit");
  await game(page)
    .getByRole("button", { name: /Принять аварийный вызов/ })
    .click();
  await game(page)
    .getByRole("button", { name: /Понятно, к ремонту/ })
    .click();
}
async function solve(
  page: Page,
  actions: { type: string; id?: number; direction?: number }[],
) {
  for (const a of actions) {
    if (a.type === "rotate")
      await game(page).locator(`[data-module-id="${a.id}"]`).click();
    if (a.type === "isolate") {
      await game(page).locator(`[data-module-id="${a.id}"]`).click();
      await game(page)
        .getByRole("button", { name: /Поворот −90°/ })
        .click();
      await game(page)
        .getByRole("button", { name: /Изолировать ветвь/ })
        .click();
    }
    if (a.type === "test")
      await game(page)
        .getByRole("button", { name: /Подать питание/ })
        .click();
  }
  await expect(
    game(page).getByRole("heading", { name: "Питание восстановлено." }),
  ).toBeVisible();
}
async function noOverflow(page: Page) {
  expect(
    await game(page).evaluate((el) => ({
      width: el.clientWidth,
      scroll: el.scrollWidth,
    })),
  ).toEqual(
    expect.objectContaining({
      width: await game(page).evaluate((el) => el.scrollWidth),
    }),
  );
}

test("four compartments solved with real module clicks and isolators, results survive reload", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await begin(page);
  await expect(
    game(page).getByRole("button", { name: /02 Карантин шины/ }),
  ).toBeDisabled();
  const entries = Object.entries(solutions);
  for (let i = 0; i < entries.length; i++) {
    await solve(page, entries[i][1]);
    if (i < entries.length - 1)
      await game(page)
        .getByRole("button", { name: /Следующий отсек/ })
        .click();
  }
  await expect(
    game(page).getByRole("button", { name: /Следующий отсек/ }),
  ).toBeVisible();
  await page.reload();
  await expect(
    game(page).getByRole("button", { name: /Следующий отсек/ }),
  ).toBeVisible();
  const save = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!),
    key,
  );
  expect(Object.keys(save.completions)).toHaveLength(4);
  expect(errors).toEqual([]);
  await page.screenshot({ path: ".cache/emergency-victory.png" });
});
test("trip, reset, scanner, rotation keyboard, undo and autosave continue in place", async ({
  page,
}) => {
  await begin(page);
  await page.keyboard.press("KeyP");
  await expect(
    game(page).getByRole("button", { name: /Сбросить защиту/ }),
  ).toBeVisible();
  await game(page)
    .getByRole("button", { name: /Сбросить защиту/ })
    .click();
  await game(page).getByRole("button", { name: "Сканер разрывов" }).click();
  await expect(game(page).getByRole("status")).toContainText("Сканер:");
  await game(page).locator('[data-module-id="1"]').click();
  await page.keyboard.press("KeyR");
  await page.keyboard.press("KeyZ");
  await expect(
    game(page).getByLabel("Число действий", { exact: true }),
  ).toHaveText("03");
  await page.reload();
  await expect(
    game(page).getByLabel("Число действий", { exact: true }),
  ).toHaveText("03");
  await expect(
    game(page).getByText("Бортовой журнал сохранён в браузере", {
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("KeyZ");
  await expect(
    game(page).getByLabel("Число действий", { exact: true }),
  ).toHaveText("02");
});
test("tutorial traps focus and pauses shortcuts; confirmed restart resets only current run", async ({
  page,
}) => {
  await begin(page);
  await solve(page, solutions.airlock);
  await game(page)
    .getByRole("button", { name: /Следующий отсек/ })
    .click();
  await game(page).locator('[data-module-id="1"]').click();
  await game(page)
    .getByRole("button", { name: /Инструктаж/ })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("KeyP");
  await page.keyboard.press("Shift+Tab");
  expect(
    await dialog.evaluate((el) => el.contains(document.activeElement)),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await game(page)
    .getByRole("button", { name: "Перезапустить отсек", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Продолжить ремонт", exact: true })
    .click();
  await expect(
    game(page).getByLabel("Число действий", { exact: true }),
  ).toHaveText("01");
  await game(page)
    .getByRole("button", { name: "Перезапустить отсек", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Подтвердить сброс схемы", exact: true })
    .click();
  await expect(
    game(page).getByLabel("Число действий", { exact: true }),
  ).toHaveText("00");
  const save = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!),
    key,
  );
  expect(Object.keys(save.completions)).toEqual(["airlock"]);
});
test("corrupt journal stays untouched until explicit confirmed restart", async ({
  page,
}) => {
  await page.addInitScript((k) => localStorage.setItem(k, "{broken"), key);
  await page.goto("/EmergencyCircuit");
  await expect(game(page).getByRole("alert")).toContainText("не перезаписано");
  await game(page)
    .getByRole("button", { name: /Принять аварийный вызов/ })
    .click();
  await page.keyboard.press("Escape");
  await game(page).locator('[data-module-id="1"]').click();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(
    "{broken",
  );
  await game(page)
    .getByRole("button", { name: "Перезапустить отсек", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Подтвердить сброс схемы", exact: true })
    .click();
  expect(
    JSON.parse((await page.evaluate((k) => localStorage.getItem(k), key))!)
      .version,
  ).toBe(1);
});
test("blocked storage allows a complete local repair and reports the limitation", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Storage.prototype, "setItem", {
      value() {
        throw new Error("blocked");
      },
    }),
  );
  await begin(page);
  await expect(game(page).getByRole("alert")).toContainText(
    "Не удалось записать",
  );
  await solve(page, solutions.airlock);
});
test("landing and board fit 320, 360 and 390px, touch controls solve first compartment", async ({
  page,
}) => {
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/EmergencyCircuit");
    await expect(
      game(page).getByRole("button", { name: /Принять аварийный вызов/ }),
    ).toBeVisible();
    await noOverflow(page);
  }
  await page.screenshot({ path: ".cache/emergency-mobile-landing.png" });
  await game(page)
    .getByRole("button", { name: /Принять аварийный вызов/ })
    .click();
  await page.keyboard.press("Escape");
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await noOverflow(page);
  }
  await page.screenshot({ path: ".cache/emergency-mobile-board.png" });
  await solve(page, solutions.airlock);
});
test("desktop landing, catalogue launch and fullscreen isolate site chrome", async ({
  page,
}) => {
  await page.goto("/mini-games");
  await page.locator('a[href="/EmergencyCircuit"]').click();
  await expect(
    game(page).getByRole("heading", { name: /Верните станции/ }),
  ).toBeVisible();
  await noOverflow(page);
  expect(
    await page.locator("body").evaluate((el) =>
      Array.from(el.children)
        .filter(
          (c) =>
            c instanceof HTMLElement &&
            c.getAttribute("aria-label") !== "Игра Аварийный контур" &&
            c.tagName !== "SCRIPT",
        )
        .every((c) => (c as HTMLElement).inert),
    ),
  ).toBe(true);
  await page.screenshot({ path: ".cache/emergency-desktop-landing.png" });
  await game(page)
    .getByRole("button", { name: /Принять аварийный вызов/ })
    .click();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: ".cache/emergency-desktop-board.png" });
  await game(page)
    .getByRole("link", { name: /Мини-игры/ })
    .click();
  await expect(page).toHaveURL(/mini-games/);
  expect(
    await page.locator("body").evaluate((el) => el.style.overflow),
  ).not.toBe("hidden");
});

test("final 6 by 6 circuit fits a 320px phone and can be repaired entirely with touch controls", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.addInitScript(
    ({ key, solutions }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          circuitId: "evacuation",
          actions: [],
          tutorialRead: true,
          completions: {
            airlock: solutions.airlock,
            quarantine: solutions.quarantine,
            balance: solutions.balance,
          },
        }),
      ),
    { key, solutions },
  );
  await page.goto("/EmergencyCircuit");
  await game(page)
    .getByRole("button", { name: /Принять аварийный вызов/ })
    .click();
  await noOverflow(page);
  await game(page)
    .getByRole("group", { name: /Силовая схема/ })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: ".cache/emergency-mobile-final-circuit.png" });
  await solve(page, solutions.evacuation);
  await noOverflow(page);
});
