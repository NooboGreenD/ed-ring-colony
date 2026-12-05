import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  circuits,
  rotateMask,
  rotatable,
} from "../../src/lib/emergency-circuit/engine";
import type {
  Action,
  Campaign,
  Circuit,
} from "../../src/lib/emergency-circuit/engine";
const key = "ed-ring:emergency-circuit:v1";
const game = (p: Page) =>
  p.getByLabel("Игра Аварийный контур", { exact: true });
function solution(c: Circuit): Action[] {
  const a: Action[] = [];
  for (const m of c.modules)
    if (rotatable(m)) {
      let r = m.initialRotation;
      while (m.kind === "diode" ? r !== 0 : rotateMask(m.mask, r) !== m.mask) {
        a.push({ type: "rotate", id: m.id, direction: 1 });
        r = (r + 1) % 4;
      }
    }
  for (const m of c.modules)
    if (m.kind === "breaker") a.push({ type: "isolate", id: m.id });
    else if (m.kind === "relay") a.push({ type: "toggle", id: m.id });
  a.push({ type: "test" });
  return a;
}
async function seed(p: Page, index: number, actions: Action[] = []) {
  const save: Campaign = {
    version: 1,
    circuitId: circuits[index].id,
    actions,
    completions: Object.fromEntries(
      circuits.slice(0, index).map((c) => [c.id, solution(c)]),
    ),
    tutorialRead: true,
  };
  await p.addInitScript(
    ({ key, save }) => {
      if (!sessionStorage.getItem("expansion-seeded")) {
        localStorage.setItem(key, JSON.stringify(save));
        sessionStorage.setItem("expansion-seeded", "yes");
      }
    },
    { key, save },
  );
  await p.goto("/EmergencyCircuit");
  if (!actions.length)
    await game(p)
      .getByRole("button", { name: /Принять аварийный вызов/ })
      .click();
  await expect(
    game(p).getByRole("heading", { name: circuits[index].name, exact: true }),
  ).toBeVisible();
}
async function play(p: Page, actions: Action[]) {
  for (const a of actions) {
    if (a.type === "rotate")
      await game(p).locator(`[data-module-id="${a.id}"]`).click();
    else if (a.type === "isolate" || a.type === "toggle") {
      await game(p).locator(`[data-module-id="${a.id}"]`).click();
      await game(p)
        .getByRole("button", { name: /Поворот −90°/ })
        .click();
      await game(p)
        .getByRole("button", {
          name: a.type === "isolate" ? /Изолировать ветвь/ : /Включить реле/,
        })
        .click();
    } else if (a.type === "test")
      await game(p)
        .getByRole("button", { name: /Подать питание/ })
        .click();
  }
  await expect(
    game(p).getByRole("heading", { name: "Питание восстановлено." }),
  ).toBeVisible();
}
async function fits(p: Page) {
  expect(
    await game(p).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
}

test("legacy four-level win continues into expansion, sectors browse without granting access, first diode level completes", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await seed(page, 3, solution(circuits[3]));
  await game(page)
    .getByRole("button", { name: /Следующий отсек/ })
    .click();
  await expect(game(page).getByLabel("Выбор сектора")).toHaveValue("1");
  await expect(
    game(page).getByRole("heading", { name: circuits[4].name, exact: true }),
  ).toBeVisible();
  await expect(
    game(page)
      .getByRole("navigation", { name: "Отсеки станции" })
      .getByRole("button"),
  ).toHaveCount(10);
  await game(page).getByLabel("Выбор сектора").selectOption("10");
  await expect(
    game(page).getByRole("button", { name: /104 Ядро станции/ }),
  ).toBeDisabled();
  await game(page)
    .getByRole("button", { name: /К текущему уровню/ })
    .click();
  await expect(game(page).getByLabel("Выбор сектора")).toHaveValue("1");
  await play(page, solution(circuits[4]));
  await page.reload();
  await expect(
    game(page).getByRole("heading", { name: "Питание восстановлено." }),
  ).toBeVisible();
  expect(
    Object.keys(
      await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)!).completions,
        key,
      ),
    ),
  ).toHaveLength(5);
  expect(errors).toEqual([]);
  await page.screenshot({ path: ".cache/ec-expansion-diode-win.png" });
});

test("new relay stays off until deliberately enabled, scanner finds it, undo and reload preserve its state", async ({
  page,
}) => {
  const c = circuits[14],
    prefix = solution(c).filter(
      (a) => a.type !== "toggle" && a.type !== "test",
    );
  await seed(page, 14, prefix);
  await game(page).getByRole("button", { name: "Сканер разрывов" }).click();
  await expect(game(page).getByRole("status")).toContainText("реле");
  const relay = c.modules.find((m) => m.kind === "relay")!;
  await game(page).locator(`[data-module-id="${relay.id}"]`).click();
  await game(page)
    .getByRole("button", { name: /Поворот −90°/ })
    .click();
  await game(page)
    .getByRole("button", { name: /Включить реле/ })
    .click();
  await page.reload();
  await expect(
    game(page).locator(`[data-module-id="${relay.id}"]`),
  ).toHaveAttribute("aria-label", /включено/);
  await game(page)
    .getByRole("button", { name: /Подать питание/ })
    .click();
  await expect(
    game(page).getByRole("heading", { name: "Питание восстановлено." }),
  ).toBeVisible();
  await game(page)
    .getByRole("button", { name: /Отменить/ })
    .click();
  await game(page)
    .getByRole("button", { name: /Отменить/ })
    .click();
  await expect(
    game(page).locator(`[data-module-id="${relay.id}"]`),
  ).toHaveAttribute("aria-label", /выключено/);
});

test("paired transmitters bridge the gap and rotated external contacts still produce a diagnostic break", async ({
  page,
}) => {
  const c = circuits[34];
  await seed(page, 34, solution(c).slice(0, -1));
  const link = c.modules.find((m) => m.kind === "link")!;
  await game(page).getByRole("button", { name: "Сканер разрывов" }).click();
  await expect(game(page).getByRole("status")).toContainText(
    "все линии готовы",
  );
  await game(page).locator(`[data-module-id="${link.id}"]`).click();
  await game(page).getByRole("button", { name: "Сканер разрывов" }).click();
  await expect(game(page).getByRole("status")).toContainText("Сканер:");
  await game(page)
    .getByRole("button", { name: /Отменить/ })
    .click();
  await game(page)
    .getByRole("button", { name: /Подать питание/ })
    .click();
  await expect(
    game(page).getByRole("heading", { name: "Питание восстановлено." }),
  ).toBeVisible();
});

test("level 104 is touch-playable at 320px, large schematic scrolls inside its panel and full campaign persists", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 320, height: 844 });
  await seed(page, 103);
  await expect(game(page).getByLabel("Выбор сектора")).toHaveValue("10");
  await fits(page);
  const viewport = game(page).getByRole("region", {
    name: "Прокручиваемая силовая схема",
  });
  expect(await viewport.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );
  await viewport.scrollIntoViewIfNeeded();
  await viewport.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  await expect(viewport).toBeInViewport();
  await page.screenshot({ path: ".cache/ec-expansion-mobile-104.png" });
  await play(page, solution(circuits[103]));
  await expect(
    game(page).getByRole("link", { name: /Станция спасена/ }),
  ).toBeVisible();
  await fits(page);
  await page.reload();
  await expect(
    game(page).getByRole("link", { name: /Станция спасена/ }),
  ).toBeVisible();
  expect(
    Object.keys(
      await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)!).completions,
        key,
      ),
    ),
  ).toHaveLength(104);
});
