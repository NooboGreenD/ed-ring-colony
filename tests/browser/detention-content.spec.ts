import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const data = JSON.parse(readFileSync("public/data/outfitting.json", "utf8"));
const seed = JSON.parse(
  readFileSync("src/data/detention-centres.json", "utf8"),
).facilities.map((p: any) => ({
  ...p,
  key: `${p.system.toLowerCase()}|${p.name.toLowerCase()}`,
  historical: true,
  source: "ED Wiki / EDSM",
  observedAt: null,
}));
async function mock(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("ed-ring-locale", "ru"));
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  let requests = 0;
  let fail = false;
  await page.route("**/api/atlas/detention", (route) => {
    requests++;
    return fail
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            directory: "ready",
            facilities: [
              ...seed,
              {
                key: "test-system|test-prison",
                name: "Test Prison",
                system: "Test System",
                position: { x: 250, y: 0, z: 120 },
                historical: false,
                source: "eddn",
                observedAt: "2026-01-01T00:00:00Z",
              },
              {
                key: "test-system|no-coordinates",
                name: "No Coordinates",
                system: "Test System",
                position: null,
                historical: false,
                source: "spansh",
                observedAt: null,
              },
            ],
          },
        });
  });
  return {
    errors,
    requests: () => requests,
    fail: () => {
      fail = true;
    },
  };
}
test("Atlas loads prisons only on demand, filters both eras, focuses a real marker and retains data after refresh failure", async ({
  page,
}) => {
  test.setTimeout(90000);
  const app = await mock(page);
  await page.goto("/atlas");
  await expect(
    page.getByRole("tab", { name: "Тюрьмы", exact: true }),
  ).toBeVisible();
  expect(app.requests()).toBe(0);
  await page.getByRole("tab", { name: "Тюрьмы", exact: true }).click();
  const panel = page.locator(".detention-panel");
  await expect(panel.getByRole("status").last()).toContainText(
    "На карте: 38 · в списке: 39",
  );
  await panel
    .getByRole("combobox", { name: "Все известные", exact: true })
    .selectOption("historical");
  await expect(panel.locator("li")).toHaveCount(37);
  await panel.getByRole("combobox").selectOption("additional");
  await expect(panel.locator("li")).toHaveCount(2);
  await panel
    .getByRole("button", {
      name: "Показать на карте: No Coordinates",
      exact: true,
    })
    .isDisabled()
    .then((value) => expect(value).toBe(true));
  await panel
    .getByRole("button", {
      name: "Показать на карте: Test Prison",
      exact: true,
    })
    .click();
  const card = page.locator("[data-detention-card]");
  await expect(card).toContainText("Test Prison");
  await expect(card).toContainText("250.00 / 0.00 / 120.00");
  await expect(
    card.getByRole("link", { name: "Открыть систему" }),
  ).toHaveAttribute("href", /Test%20System/);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(
    page.locator('[data-detention-marker="test-system|test-prison"]'),
  ).toBeInViewport({ timeout: 15000 });
  await page.screenshot({ path: ".cache/detention-atlas-desktop.png" });
  await panel.getByRole("checkbox", { name: "Показывать на карте" }).uncheck();
  await expect(card).toHaveCount(0);
  await panel.getByRole("checkbox").check();
  await panel.getByRole("combobox").selectOption("all");
  await panel
    .getByRole("textbox", { name: "Поиск тюрьмы или системы" })
    .fill("Grim Pioneer");
  await expect(panel.locator("li")).toHaveCount(1);
  await expect(panel.locator("li")).toContainText("Stuemeae BA-A d955");
  app.fail();
  await panel.getByRole("button", { name: "Обновить реестр" }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel.locator("li")).toHaveCount(1);
  expect(app.errors).toEqual([]);
});
test("historical prisons are usable on narrow screens with an unavailable directory", async ({
  page,
}) => {
  test.setTimeout(90000);
  await mock(page);
  await page.route("**/api/atlas/detention", (route) =>
    route.fulfill({ json: { facilities: seed, directory: "unavailable" } }),
  );
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/atlas?tab=detention");
    const panel = page.locator(".detention-panel");
    await expect(panel.locator("li")).toHaveCount(37);
    await expect(panel).toContainText("Реестр станций недоступен");
    expect(
      await page
        .locator(".atlas-sidebar-body")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    await panel.getByRole("textbox").fill("The Penitent");
    await expect(panel.locator("li")).toHaveCount(1);
    await panel
      .getByRole("button", { name: "Показать на карте: The Penitent" })
      .click();
    await expect(page.locator("[data-detention-card]")).toContainText(
      "Pleiades Sector HR-W d1-79",
    );
  }
  await page.screenshot({ path: ".cache/detention-atlas-mobile.png" });
});
test("Copperhead can be selected and fitted in the real shipyard, including share-link build roundtrip", async ({
  page,
}) => {
  test.setTimeout(90000);
  await mock(page);
  await page.route("**/api/outfitting/catalog", (route) =>
    route.fulfill({ json: data }),
  );
  await page.goto("/outfitting?ship=copperhead");
  await expect(page.locator("main select").first()).toHaveValue("copperhead");
  await expect(
    page.getByRole("option", { name: "Copperhead · Faulcon DeLacy" }),
  ).toBeAttached();
  const before = new URL(page.url()).searchParams.get("b");
  expect(before).toBeTruthy();
  await page
    .getByRole("button", { name: "очистить слот", exact: true })
    .first()
    .click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("b"))
    .not.toBe(before);
  const edited = new URL(page.url()).searchParams.get("b");
  await page.reload();
  await expect(page.locator("main select").first()).toHaveValue("copperhead");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("b"))
    .toBe(edited);
  await page.getByRole("button", { name: "заводская", exact: true }).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("b"))
    .toBe(before);
  await page.screenshot({ path: ".cache/copperhead-shipyard.png" });
});

test("public detention API serves historical locations without requiring a user session", async ({
  request,
}) => {
  const response = await request.get("/api/atlas/detention");
  expect(response.status()).toBe(200);
  const payload = await response.json();
  expect(payload.facilities.length).toBeGreaterThanOrEqual(37);
  expect(
    payload.facilities.find((p: any) => p.name === "Grim Pioneer").position.z,
  ).toBe(25894.59375);
  expect(["ready", "partial", "unavailable"]).toContain(payload.directory);
});

test("player-reported prison systems show explicit uncertainty, known positions and unplotted entries", async ({
  page,
}) => {
  const app = await mock(page);
  const reports = JSON.parse(
    readFileSync("src/data/detention-system-reports.json", "utf8"),
  ).systems.map((p: any) => ({
    ...p,
    key: `${p.system.toLowerCase()}|@reported-system`,
    name: p.system,
    allegiance: null,
    source: "player-report",
    observedAt: null,
    historical: false,
    reportedSystem: true,
  }));
  await page.route("**/api/atlas/detention", (route) =>
    route.fulfill({
      json: { facilities: [...seed, ...reports], directory: "unavailable" },
    }),
  );
  await page.goto("/atlas?tab=detention");
  const panel = page.locator(".detention-panel");
  await expect(panel.locator("li")).toHaveCount(48);
  await expect(panel.getByRole("status").last()).toContainText(
    "На карте: 40 · в списке: 48",
  );
  await panel.getByRole("combobox").selectOption("additional");
  await expect(panel.locator("li")).toHaveCount(11);
  await panel.getByRole("textbox").fill("Traikaae");
  await expect(panel.locator("li")).toHaveCount(1);
  await expect(panel.locator("li")).toContainText(
    "название объекта не подтверждено",
  );
  await expect(
    panel.getByRole("button", {
      name: "Показать на карте: Traikaae KV-Z b13-0",
      exact: true,
    }),
  ).toBeDisabled();
  await expect(panel.locator("li")).toContainText("Координаты пока неизвестны");
  await panel.getByRole("textbox").fill("Sifi");
  await panel
    .getByRole("button", {
      name: "Показать на карте: Sifi RG-F c11-24",
      exact: true,
    })
    .click();
  const card = page.locator("[data-detention-card]");
  await expect(card).toContainText("название объекта не подтверждено");
  await expect(card).toContainText("-1607.50 / 79.91 / 728.34");
  await expect(card).toContainText("Источник: Сообщение игрока");
  await expect(
    page.locator('[data-detention-marker="sifi rg-f c11-24|@reported-system"]'),
  ).toBeInViewport({ timeout: 15000 });
  await page.screenshot({ path: ".cache/detention-reported-systems.png" });
  expect(app.errors).toEqual([]);
});
