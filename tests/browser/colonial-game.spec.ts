import { POLITICAL_NODES, politicalNodePosition } from '../../src/lib/colonialPoliticsCatalog';
import { TECH } from '../../src/lib/colonialGalaxy';
import { EMPIRE_SKILLS } from '../../src/lib/colonialEmpireSkills';
import {startCombat,advanceCombat,type CombatState} from '../../src/lib/colonialFleetCombat';
import { nextEvent, type Resource } from '../../src/lib/colonialGame';
import { freshFleet } from '../../src/lib/colonialFleet';
import { fleetMapPose } from '../../src/lib/colonialFleetManeuvers';
import { freshLabSide, runBattleScenario } from '../../src/lib/colonialBattleLab';
import { DYSON_REQUIRED, DYSON_STAGES } from '../../src/lib/colonialMegastructures';
import { NEUTRAL_COLOR } from '../../src/lib/colonialGalaxyPalette';
import { galaxyVisibility } from '../../src/lib/colonialGalaxyVisibility';
import { ownershipOverview, ownershipCameraPose } from '../../src/lib/colonialGalaxyCamera';
import { GALAXY_NEIGHBORS, STARTER_IDS } from '../../src/lib/colonialGalaxyMap';
import { PerspectiveCamera, Vector3 } from 'three';
import { test, expect, type Page } from '@playwright/test';
import {
  freshEmpire,
  empireProduction,
  applyEmpire,
  advanceDueEmpire,
  GALAXY,
  GALAXY_SIZE,
  systemPosition,
  GALAXY_SAVE_KEY,
  SHIFT_MS,
  type EmpireAccount,
  type EmpireCommand,
  type GalaxyWorld,
  type SectorState,
} from '../../src/lib/colonialGalaxy';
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
  await page
    .context()
    .addCookies([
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
  await page.route('**/auth/v1/**', (r) => r.fulfill({ json: r.request().url().includes('/token') ? { access_token: token, refresh_token: 'fixture', token_type: 'bearer', expires_in:3600, expires_at: expires, user } : user }));
  await page.route('**/rest/v1/**', (r) => r.fulfill({ json: [], headers: {'content-range':'0-0/0'} }));
  return userId;
}

const makeRows = (): SectorState[] =>
  GALAXY.map((s) => ({ id: s.id, owner: null, garrison: 0, development: 1, shieldUntil: 0, version: 1 }));
async function fixture(
  page: Page,
  baseURL: string,
  options: {
    guest?: boolean;
    unjoined?: boolean;
    profile?: ReturnType<typeof freshEmpire>;
    noWebgl?: boolean;
    realClock?: boolean;
    outage?: boolean;
    defender?: ReturnType<typeof freshEmpire>;
    names?: Record<number, string>;
    owned?: number[];
  } = {},
) {
  if (!options.realClock) await page.clock.install();
  const user = options.guest ? 'spectator' : await session(page, baseURL);
  if (options.guest) await page.route('**/api/**', (r) => r.fulfill({ json: {} }));
  if (options.noWebgl)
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
  const worlds = new Map<
    number,
    { account: EmpireAccount | null; rows: SectorState[]; revision: number; players: number }
  >([
    [
      1,
      {
        account:
          options.guest || options.unjoined
            ? null
            : { version: 1, profile: options.profile ?? freshEmpire(), nextShiftAt: Date.now() + 600000 },
        rows: makeRows(),
        revision: 1,
        players: 1,
      },
    ],
    [2, { account: null, rows: makeRows(), revision: 1, players: 15 }],
  ]);
  for (const id of options.owned ?? []) worlds.get(1)!.rows[id].owner = user;
  worlds.get(2)!.rows[0] = { ...worlds.get(2)!.rows[0], owner: 'rival', garrison: 3, development: 2 };
  let defender = options.defender;
  const combats=new Map<number,CombatState>();
  let writes = 0,
    conflict = false,
    available = !options.outage;
  let reads = 0;
  const readTimes: number[] = [];
  const commands: Record<string, unknown>[] = [];
  const palettes = new Map<number, Map<string, number>>();
  const palette = (world: number, owner: string) => {
    const slots = palettes.get(world) ?? new Map([[user, 0]]);
    palettes.set(world, slots);
    if (!slots.has(owner)) slots.set(owner, slots.size);
    return slots.get(owner)!;
  };
  const publicWorld = (id: number, serverTime = Date.now()): GalaxyWorld & { size: number } => {
    const w = worlds.get(id)!;
    return {
      revision: w.revision,
      size: GALAXY_SIZE,
      serverTime,
      sectors: w.rows
        .filter((s) => s.owner || s.version !== 1)
        .map((s) => ({
          ...s,
          relation: !s.owner ? 'neutral' : s.owner === user ? 'own' : 'rival',
          name: !s.owner
            ? 'Свободная система'
            : s.owner === user
              ? 'Ваше владение'
              : s.owner.startsWith('pilot-')
                ? `Тестовый пилот ${s.owner.slice(6)}`
                : 'Пилот другого мира',
          color: s.owner ? palette(id, s.owner) : NEUTRAL_COLOR,
          ...(s.owner === user && w.account?.profile.politics ? {realm:{slot:palette(id,user),identity:w.account.profile.politics.identity,capital:w.account.profile.politics.capital}} : {}),
        })),
      leaderboard:
        id === 2
          ? [
              {
                rank: 1,
                name: 'Пилот другого мира',
                score: 900,
                territories: 1,
                level: 3,
                isYou: false,
                color: 2,
              },
            ]
          : w.account?.profile.visible
            ? [
                {
                  rank: 1,
                  name: 'Fixture Commander',
                  score: 500,
                  territories: w.rows.filter((s) => s.owner === user).length,
                  level: 2,
                  isYou: true,
                  color: 0,
                },
              ]
            : [],
      events: [],
    };
  };
  await page.route('**/api/colonial-galaxy*', async (route) => {
    if (!available) {
      if (route.request().method() === 'GET') {
        reads++;
        readTimes.push(await page.evaluate(() => Date.now()));
      }
      return route.fulfill({ status: 503, headers: { 'Retry-After': '30' }, json: { error: 'Нет подключения к галактике' } });
    }
    let now: number;
    try { now = await page.evaluate(() => Date.now()); } catch { return route.abort().catch(() => {}); }
    if (route.request().method() === 'GET') {
      reads++;
      readTimes.push(now);
      const id = Number(new URL(route.request().url()).searchParams.get('world') ?? 1),
        w = worlds.get(id)!;
      let combat=combats.get(id);
      while(combat&&!combat.duel.result&&combat.nextAt<=now&&w.account){
        const step=advanceCombat(w.account.profile,defender,combat,w.rows,user,now);
        combat=step.state;combats.set(id,combat);defender=step.defender;
        w.account={...w.account,profile:step.profile,version:w.account.version+1};if(step.sector)w.rows[step.sector.id]=step.sector;w.revision++;
      }
      if (w.account?.nextShiftAt) {
        const next = advanceDueEmpire(w.account.profile, w.account.nextShiftAt, now, {
          user,
          sectors: w.rows,
        });
        if (next.profile !== w.account.profile || next.shifts)
          w.account = {
            version: w.account.version + 1,
            profile: next.profile,
            nextShiftAt: next.nextShiftAt,
          };
        for (const s of next.sectors) w.rows[s.id] = s;
        if (next.sectors.length) w.revision++;
      }
      return route.fulfill({
        json: {
          worldId: id,
          worlds: [...worlds].map(([id, w]) => ({
            id,
            players: w.players,
            occupied: w.rows.filter((s) => s.owner).length,
            cycle: id === 2 ? 80 : (w.account?.profile.colony.cycle ?? 0),
            joined: !!w.account,
          })),
          account: w.account,
          world: publicWorld(id, now),
        },
      });
    }
    writes++;
    const raw = route.request().postDataJSON();
    commands.push(raw);
    const w = worlds.get(raw.worldId)!;
    if (raw.op === 'join') {
      let id = raw.worldId;
      if (w.players >= 15) {
        id = 3;
        worlds.set(id, { account: null, rows: makeRows(), revision: 1, players: 0 });
      }
      const target = worlds.get(id)!;
      target.account ??= { version: 1, profile: freshEmpire(), nextShiftAt: now + 600000 };
      target.players++;
      return route.fulfill({ json: { worldId: id, joined: true } });
    }
    if (conflict) return route.fulfill({ status: 409, json: { error: 'Conflict' } });
    const { worldId, version, worldVersion, ...command } = raw;
    expect(version).toBe(w.account!.version);
    expect(worldVersion).toBe(w.revision);
    try {
      if(command.op==='flotillaBattle'){
        const started=startCombat(w.account!.profile,defender,w.rows,user,command.id,command.sector,now,`fixture-combat-${writes}`);
        combats.set(worldId,started.state);defender=started.defender;w.account={...w.account!,profile:started.profile,version:version+1};w.revision++;
        return route.fulfill({json:{account:w.account,message:'Бой начался',worldChanged:true}});
      }
      const next = applyEmpire(w.account!.profile, command as EmpireCommand, {
        user,
        sectors: w.rows,
        now,
        defender,
      });
      if (next.defender) defender = next.defender;
      w.account = { ...w.account!, version: version + 1, profile: next.profile };
      if (next.sector) {
        w.rows[next.sector.id] = next.sector;
        w.revision++;
      }
      return route.fulfill({
        json: { account: w.account, message: next.message, worldChanged: !!next.sector },
      });
    } catch (e) {
      return route.fulfill({ status: 400, json: { error: String(e) } });
    }
  });
  await page.route('**/api/colonial-galaxy/names', (r) =>
    r.fulfill({ json: { names: options.names ?? {} } }),
  );
  await page.goto('/ColonialGame');
  // First hydration includes the dense galaxy and cold WebGL setup in dev/CI.
  if (options.outage)
    await expect(page.getByRole('alert').filter({ hasText: 'Нет подключения к галактике' })).toContainText('Нет подключения к галактике');
  else
    await expect(page.getByRole('group', { name: 'Стратегическая карта галактики' })).toBeVisible({
      timeout: 15_000,
    });
  return {
    worlds,
    get reads() { return reads; },
    readTimes,
    get defender() {
      return defender;
    },
    commands,
    user,
    get writes() {
      return writes;
    },
    set conflict(v: boolean) {
      conflict = v;
    },
    set available(v: boolean) {
      available = v;
    },
  };
}
const openWorldMenu = async (page: Page) => {
  const summary = page.getByLabel('Информация о мире', { exact: true });
  if (!(await summary.evaluate((el) => el.parentElement!.hasAttribute('open')))) await summary.click();
};
const selectSystem = async (page: Page, id: number) => {
  const details = page.locator('details').filter({ has: page.locator('input[aria-label="Поиск системы"]') });
  if (!(await details.evaluate((el) => el.hasAttribute('open')))) await details.locator('summary').click();
  await page.getByRole('searchbox', { name: 'Поиск системы' }).fill(GALAXY[id].name);
  await details.getByRole('button', { name: new RegExp(`^${String(id + 1).padStart(3, '0')} · `) }).click();
};

for (const width of [360, 390, 1440])
  test(`Public worlds: responsive real spectator map at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 1000 });
    const f = await fixture(page, baseURL!, { guest: true });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByText('26110 систем · 10 рукавов', { exact: false })).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    if (width === 1440) {
      await page.clock.runFor(1500);
      await page.screenshot({ path: '.cache/galaxy-spiral-worlds.png', fullPage: true });
    }
    await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toHaveCount(0);
    await openWorldMenu(page);
    await page.getByRole('combobox', { name: 'Зеркало мира' }).selectOption('2');
    await expect(page.locator('aside').getByText('Пилот другого мира', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Влияние', exact: true }).click();
    await expect(page.getByText(/Пилот другого мира · влияние 900/)).toBeVisible();
    expect(f.writes).toBe(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), GALAXY_SAVE_KEY)).toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
for (const width of [390, 1440])
  test(`Independent enrollment and overflow mirror at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 1000 });
    const f = await fixture(page, baseURL!, { unjoined: true });
    await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toHaveCount(0);
    await openWorldMenu(page);
    await page.getByRole('button', { name: 'Вступить в этот мир', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.rows[0].owner).toBe(f.user);
    const before = structuredClone(f.worlds.get(1)!.account);
    await openWorldMenu(page);
    await page.getByRole('combobox', { name: 'Зеркало мира' }).selectOption('2');
    await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toHaveCount(0);
    await openWorldMenu(page);
    await page.getByRole('button', { name: 'Вступить в этот мир', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Зеркало мира' })).toHaveValue('3');
    expect(f.worlds.get(3)!.account!.profile.colony.stock.credits).toBe(380);
    expect(f.worlds.get(1)!.account).toEqual(before);
    await openWorldMenu(page);
    await page.getByRole('combobox', { name: 'Зеркало мира' }).selectOption('1');
    await expect(page.getByRole('button', { name: 'Укрепить гарнизон', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });

test('Connected conquest rejects remote gateways and exposes bonus sites in 2D and the navigator', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!);
  await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
  await expect.poll(() => f.worlds.get(1)!.rows[0].owner).toBe(f.user);
  const nav = page.locator('details').filter({ has: page.locator('input[aria-label="Поиск системы"]') });
  await nav.locator('summary').click();
  await page.getByRole('searchbox', { name: 'Поиск системы' }).fill(GALAXY[1].name);
  await expect(nav.getByRole('button', { name: /^002 · / })).toHaveCount(0);
  await selectSystem(page, 4);
  await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toBeDisabled(); // cooldown/resources still apply
  f.worlds.get(1)!.rows[40].owner = f.user;
  await page.getByRole('button', { name: 'Обновить галактику' }).click();
  await selectSystem(page, 40);
  await expect(page.getByText(/Торговый узел: \+15 кредитов/)).toBeVisible();
  await page.getByRole('button', { name: '2D-схема', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Резервная схема галактики' })).toBeVisible();
  expect(await page.locator('svg[aria-label="Резервная схема галактики"] g title').count()).toBeLessThan(
    1000,
  );
});

test('Conquest, research and public influence are intent-only requests scoped to the selected world', async ({
  page,
  baseURL,
}) => {
  const p = freshEmpire();
  p.tech.fleet = 3;
  p.colony.stock = { credits: 5000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 100 };
  const f = await fixture(page, baseURL!, { profile: p });
  f.worlds.get(1)!.rows[0].owner = 'rival';
  f.worlds.get(1)!.rows[0].garrison = 2;
  f.worlds.get(1)!.rows[4].owner = f.user;
  await page.getByRole('button', { name: 'Обновить галактику' }).click();
  await expect(page.getByRole('button', { name: 'Отправить флот', exact: true })).toBeEnabled();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('combobox', { name: 'Сила атаки' }).selectOption('3');
  await page.getByRole('button', { name: 'Отправить флот', exact: true }).click();
  await expect.poll(() => f.worlds.get(1)!.rows[0].owner).toBe(f.user);
  await page.getByRole('button', { name: 'Технологии', exact: true }).click();
  await page.getByRole('button', { name: 'Исследовать', exact: true }).first().click();
  await expect.poll(() => p === f.worlds.get(1)!.account!.profile).toBe(false);
  await page.getByRole('button', { name: 'Влияние', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Публиковать мой CMDR/ }).check();
  await expect(page.getByRole('cell', { name: 'Fixture Commander · вы', exact: true })).toBeVisible();
  expect(f.commands.every((c) => c.worldId === 1)).toBe(true);
  expect(f.commands.some((c) => 'document' in c || 'owner' in c || 'stock' in c)).toBe(false);
});

test('Eight colonies enable unlimited expansion research and a server-side pause toggle', async ({
  page,
  baseURL,
}) => {
  const p = freshEmpire();
  p.colony.stock.data = 100;
  p.colony.stock.credits = 1000;
  const f = await fixture(page, baseURL!, { profile: p });
  for (let i = 0; i < 8; i++) f.worlds.get(1)!.rows[i].owner = f.user;
  await page.getByRole('button', { name: 'Обновить галактику' }).click();
  await page.getByRole('button', { name: 'Технологии', exact: true }).click();
  await page.locator('[data-development-select="expansion"]').click();
  const card = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: 'Автономная экспансия', exact: true }) });
  await card.getByRole('button', { name: 'Исследовать', exact: true }).click();
  const toggle = page.getByRole('checkbox', { name: /^Автоэкспансия ·/ });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect.poll(() => f.worlds.get(1)!.account!.profile.expansionPaused).toBe(true);
});

for (const width of [390, 1440])
  test(`Repair dock construction and economics remain usable at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 1000 });
    const p = freshEmpire();
    p.colony.integrity = 25;
    const f = await fixture(page, baseURL!, { profile: p });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await page.getByRole('button', { name: 'Строить: Ремонтный док', exact: true }).click();
    await expect
      .poll(() => f.worlds.get(1)!.account!.profile.colony.construction[0]?.building)
      .toBe('repairDock');
    await expect(page.locator('progress').first()).toHaveJSProperty('value', 0);
    await page.clock.fastForward(3 * 600000 + 1000);
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.colony.sites[0]).toBe('repairDock');
    await expect(page.getByRole('region', { name: 'Экономика колонии' })).toContainText('Авторемонт');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });

test('WebGL-free authenticated colony still supports construction and real map browsing', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!, { noWebgl: true });
  await expect(page.getByRole('img', { name: 'Резервная схема галактики' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Включить 3D', exact: true })).toBeDisabled();
  await selectSystem(page, 2610);
  await expect(page.getByRole('heading', { name: 'Рубеж 2611', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Колония', exact: true }).click();
  await page.getByRole('button', { name: 'Строить: Энергия', exact: true }).click();
  await expect.poll(() => f.worlds.get(1)!.account!.profile.colony.construction[0]?.building).toBe('solar');
});

test('3D galaxy, edge keyboard search, fallback and full-screen controls do not mutate a profile', async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /THREE|shader|WebGL|GL_INVALID/i.test(m.text())) errors.push(m.text());
  });
  const f = await fixture(page, baseURL!);
  await expect(page.locator('canvas')).toBeVisible();
  const before = structuredClone(f.worlds.get(1)!.account);
  await selectSystem(page, 2610);
  await expect(page.getByRole('heading', { name: 'Рубеж 2611', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Обзор галактики' }).click();
  await page.getByRole('button', { name: '2D-схема', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Резервная схема галактики' })).toBeVisible();
  await page.getByRole('button', { name: 'Включить 3D', exact: true }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('main[data-expanded="true"]')).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('main', { name: 'Галактический штаб', exact: true }).getByRole('link', { name: 'Мини-игры', exact: true })).toBeVisible();
  await expect(page.locator('main[data-expanded="true"]')).toBeVisible();
  expect(f.worlds.get(1)!.account).toEqual(before);
  expect(errors).toEqual([]);
});

test('3D orbit and construction inspector preserve existing colony controls', async ({ page, baseURL }) => {
  const f = await fixture(page, baseURL!);
  await page.getByRole('button', { name: 'Колония', exact: true }).click();
  await page.getByRole('button', { name: 'Открыть 3D-орбиту', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Трёхмерная орбитальная карта колонии' }).getByRole('button'),
  ).toHaveCount(12);
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Скрыть 3D', exact: true }).click();
  await page.getByRole('button', { name: 'Строить: Компоненты', exact: true }).click();
  await expect.poll(() => f.worlds.get(1)!.account!.profile.colony.construction[0]?.building).toBe('factory');
});

test('Conflicting commands refresh without replay; unavailable backend never invents a playable profile', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!);
  f.conflict = true;
  await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
  await expect(page.getByText(/Приказ не повторялся/)).toBeVisible();
  expect(f.writes).toBe(1);
  f.available = false;
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Нет подключения к галактике' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Основать форпост', exact: true })).toHaveCount(0);
});

test('Legacy local saves are neither played nor imported by spectators', async ({ page, baseURL }) => {
  const p = freshEmpire();
  p.colony.stock.credits = 99999;
  const raw = JSON.stringify({ profile: p });
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), { key: GALAXY_SAVE_KEY, raw });
  const f = await fixture(page, baseURL!, { guest: true });
  await expect(page.getByText('99999', { exact: true })).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), GALAXY_SAVE_KEY)).toBe(raw);
  expect(f.writes).toBe(0);
});

test('Expanded spiral: clicking a point-cloud star selects its real sector', async ({ page, baseURL }) => {
  await fixture(page, baseURL!, { owned: [0, 30] });
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await expect(
    page
      .getByRole('group', { name: 'Стратегическая карта галактики' })
      .getByText('Сол · ⌂ Старт', { exact: true }),
  ).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const camera = new PerspectiveCamera(50, box.width / box.height, 0.1, 3000);
  const pose = ownershipCameraPose([0,30],0,box.width/box.height);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  const point = new Vector3(...systemPosition(30)).project(camera);
  await page.mouse.click(box.x + ((point.x + 1) * box.width) / 2, box.y + ((1 - point.y) * box.height) / 2);
  await expect(page.getByRole('heading', { name: GALAXY[30].name, exact: true })).toBeVisible();
});

test('Actual WebGL context loss falls back without changing ownership or spending resources', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!);
  await expect(page.locator('canvas')).toBeVisible();
  // Canvas visibility precedes R3F scene initialization on a busy renderer.
  await expect(page.getByText('Сол · ⌂ Старт', { exact: true })).toBeVisible();
  const before = structuredClone(f.worlds.get(1)!.account);
  await page.locator('canvas').evaluate((c) => c.dispatchEvent(new Event('webglcontextlost')));
  await expect(page.getByRole('img', { name: 'Резервная схема галактики' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Включить 3D', exact: true })).toBeDisabled();
  expect(f.worlds.get(1)!.account).toEqual(before);
  expect(f.writes).toBe(0);
});

test('Server clock polling pauses in a hidden tab and catches up construction on visibility without posting turns', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!);
  await page.getByRole('button', { name: 'Колония', exact: true }).click();
  await page.getByRole('button', { name: 'Строить: Компоненты', exact: true }).click();
  await expect(page.getByRole('progressbar', { name: /^Строительство:/ }).first()).toHaveJSProperty('value', 0);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await page.evaluate(() =>
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }),
  );
  const before = structuredClone(f.worlds.get(1)!.account);
  await page.clock.fastForward(2 * 600000);
  expect(f.worlds.get(1)!.account).toEqual(before);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('progressbar', { name: /^Строительство:/ }).first()).toHaveJSProperty('value', 2);
  expect(f.writes).toBe(1);
  await expect(page.getByRole('button', { name: 'Завершить смену →', exact: true })).toHaveCount(0);
});

function advancedColony() {
  const p = freshEmpire();
  for (const k of Object.keys(p.colony.stock) as (keyof typeof p.colony.stock)[]) p.colony.stock[k] = 10000;
  DYSON_REQUIRED.forEach((b, i) => {
    p.colony.sites[i] = b;
    p.colony.levels[i] = 5;
  });
  p.colony.sites[5] = 'solar';
  p.colony.sites[6] = 'solar';
  p.colony.levels[5] = 5;
  p.colony.levels[6] = 5;
  return p;
}
for (const width of [390, 1440])
  test(`Dyson project: distinct building icons, staged funding and persisted energy at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    const f = await fixture(page, baseURL!, { profile: advancedColony(), realClock: true });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(page.getByRole('img', { name: 'Значок: Добывающий комплекс' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Сфера Дайсона', exact: true }).click();
    await page
      .getByRole('button', {
        name: 'Исследовать звёздную инженерию · 80 кредитов / 20 исследований',
        exact: true,
      })
      .click();
    for (const [resource, total] of Object.entries(DYSON_STAGES[0].cost)) {
      await page.getByRole('combobox', { name: 'Ресурс для Сферы' }).selectOption(resource);
      await page.getByRole('spinbutton', { name: 'Размер вклада' }).fill(String(total));
      await page.getByRole('button', { name: 'Внести ресурсы', exact: true }).click();
      if (resource !== 'data')
        await expect
          .poll(() => f.worlds.get(1)!.account!.profile.colony.dyson?.invested[resource as Resource])
          .toBe(total);
    }
    await expect(page.getByRole('img', { name: 'Сфера Дайсона: завершено этапов 1 из 5' })).toBeVisible();
    await expect(page.getByText('1 000 энергии · +50% производства', { exact: true })).toBeVisible();
    expect(f.worlds.get(1)!.account!.profile.colony.dyson!.stage).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    if (width === 1440) await page.screenshot({ path: '.cache/dyson-project.png', fullPage: true });
    await page.reload();
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', { exact: true })).toBeAttached({ timeout: 45000 });
    await page.getByRole('button', { name: 'Сфера Дайсона', exact: true }).click();
    await expect(page.getByRole('img', { name: 'Сфера Дайсона: завершено этапов 1 из 5' })).toBeVisible();
    await expect(page.getByText('1 000 энергии · +50% производства', { exact: true })).toBeVisible();
  });
for (const width of [390, 1440])
  test(`Fleet HQ: ship construction, commander recruitment and training at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const p = advancedColony();
    p.tech.shipyard = 1;
    const f = await fixture(page, baseURL!, { profile: p });
    await page.getByRole('button', { name: 'Флот', exact: true }).click();
    await page.getByRole('spinbutton', { name: 'Количество кораблей' }).fill('2');
    await page.getByRole('button', { name: 'Построить: Фрегат «Страж»', exact: true }).click();
    await expect(page.getByRole('progressbar', { name: 'Постройка: Фрегат «Страж»' })).toBeVisible();
    await page
      .getByRole('button', { name: 'Нанять командира · 500 кредитов / 30 исследований', exact: true })
      .click();
    await page.getByRole('button', { name: 'Обучить командира 1', exact: true }).click();
    await expect(page.getByText('Уровень 2 · опыт 100 / 900', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Построить: Мегакорабль «Титан»', exact: true }),
    ).toBeDisabled();
    await page.clock.fastForward(2 * 600000 + 1000);
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.fleet!.ships.frigate).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    if (width === 1440) await page.screenshot({ path: '.cache/fleet-headquarters.png', fullPage: true });
  });
for (const width of [390, 1440])
  test(`Dense map and abandon confirmation preserve the home at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 1000 });
    const f = await fixture(page, baseURL!, { noWebgl: width === 390 });
    await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.rows[0].owner).toBe(f.user);
    await page.getByRole('button', { name: 'К моим владениям', exact: true }).click();
    const before = structuredClone(f.worlds.get(1)!.account!.profile);
    const writes = f.writes;
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Отказаться от форпоста', exact: true }).click();
    expect(f.writes).toBe(writes);
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Отказаться от форпоста', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.rows[0].owner).toBeNull();
    await expect(page.getByRole('button', { name: 'Отказаться от форпоста', exact: true })).toHaveCount(0);
    const after = f.worlds.get(1)!.account!.profile;
    expect(after.colony.stock).toEqual(before.colony.stock);
    expect(after.colony.sites).toEqual(before.colony.sites);
    expect(after.fleet).toEqual(before.fleet);
    expect(after.expansionPaused).toBe(true);
    expect(f.commands.at(-1)).toMatchObject({
      op: 'sector',
      mode: 'abandon',
      sector: 0,
      strength: 1,
      worldId: 1,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });

test('Catalogue names and frontier filters respect fog without a giant SVG tree', async ({ page, baseURL }) => {
  const f = await fixture(page, baseURL!, { noWebgl: true, names: { 26109: 'Каталожная звезда' } });
  const nav = page.locator('details').filter({ has: page.locator('input[aria-label="Поиск системы"]') });
  await nav.locator('summary').click();
  await page.getByRole('searchbox', { name: 'Поиск системы' }).fill('Каталожная звезда');
  await expect(nav.getByRole('button', { name: /26110 · Каталожная звезда/ })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Поиск системы' }).fill('');
  await page.getByRole('combobox', { name: 'Фильтр систем' }).selectOption('starts');
  await nav.getByRole('button', { name: /^001 · Сол/ }).click();
  await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
  await expect.poll(() => f.worlds.get(1)!.rows[0].owner).toBe(f.user);
  await page.getByRole('combobox', { name: 'Фильтр систем' }).selectOption('frontier');
  await expect(nav.getByRole('button', { name: /^005 · Эридан/ })).toBeVisible();
  await nav.getByRole('button', { name: /^005 · Эридан/ }).click();
  await expect(page.getByRole('heading', { name: 'Эридан', exact: true })).toBeVisible();
  f.worlds.get(1)!.rows[26109].owner = f.user;
  await page.getByRole('button', { name: 'Обновить галактику' }).click();
  await page.getByRole('combobox', { name: 'Фильтр систем' }).selectOption('all');
  await page.getByRole('searchbox', { name: 'Поиск системы' }).fill('Каталожная звезда');
  await nav.getByRole('button', { name: /26110 · Каталожная звезда/ }).click();
  await expect(page.getByRole('heading', { name: 'Каталожная звезда', exact: true })).toBeVisible();
  expect(await page.locator('svg[aria-label="Резервная схема галактики"] g').count()).toBeLessThan(1000);
});

for (const width of [390, 1440])
  test(`Organic territory shows only visible players, names and borders at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /shader|WebGLProgram|VALIDATE_STATUS/i.test(message.text()))
        errors.push(message.text());
    });
    const f = await fixture(page, baseURL!, { noWebgl: width === 390 });
    const w = f.worlds.get(1)!;
    for (let i = 0; i < 15; i++) {
      const queue = [STARTER_IDS[i]],
        seen = new Set(queue);
      let claimed = 0;
      for (let j = 0; j < queue.length && claimed < 100; j++) {
        const id = queue[j];
        if (!w.rows[id].owner) {
          w.rows[id].owner = i === 0 ? f.user : `pilot-${i}`;
          w.rows[id].garrison = 1;
          claimed++;
        }
        for (const n of GALAXY_NEIGHBORS[id])
          if (!seen.has(n)) {
            seen.add(n);
            queue.push(n);
          }
      }
    }
    w.players = 15;
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    const legend = page.getByLabel('Владельцы территорий');
    const sight = galaxyVisibility(w.rows.filter((r) => r.owner === f.user).map((r) => r.id));
    const owners = new Set(w.rows.filter((r) => sight.has(r.id) && r.owner).map((r) => r.owner));
    await expect(legend.locator('[data-owner-color]')).toHaveCount(owners.size);
    await openWorldMenu(page);
    await expect(page.getByRole('combobox', { name: 'Зеркало мира' })).toHaveValue('1');
    expect(
      await page.getByRole('combobox', { name: 'Зеркало мира' }).locator('option:checked').textContent(),
    ).toContain('15/15 пилотов');
    await page.keyboard.press('Escape');
    await page.clock.runFor(3200);
    if (width === 1440) {
      await page.screenshot({ path: '.cache/galaxy-territories-3d.png', fullPage: true });
      await page.getByRole('button', { name: '2D-схема', exact: true }).click();
    }
    const svg = page.getByRole('img', { name: 'Резервная схема галактики' });
    await expect(svg.locator('g[data-owner-color][data-influence-shape="organic"]')).toHaveCount(owners.size);
    const colors = await svg
      .locator('g[data-owner-color]>path:first-child')
      .evaluateAll((paths) => paths.map((p) => p.getAttribute('fill')));
    expect(new Set(colors).size).toBe(owners.size);
    expect(
      await svg
        .locator('g[data-owner-color]>path:first-child')
        .evaluateAll((paths) =>
          paths.every((p) => /Q/.test(p.getAttribute('d') ?? '') && !/[aA]/.test(p.getAttribute('d') ?? '')),
        ),
    ).toBe(true);
    expect(
      await svg
        .locator('g[data-owner-color]>path:last-child')
        .evaluateAll((paths) => paths.every((p) => (p.getAttribute('d')?.length ?? 0) > 0)),
    ).toBe(true);
    await page.getByRole('button', { name: 'К моим владениям', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    expect(f.writes).toBe(0);
  });

test('Sphere around a colony remains usable while orbiting and zooming into its volume', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /shader|WebGLProgram|VALIDATE_STATUS/i.test(message.text()))
      errors.push(message.text());
  });
  const f = await fixture(page, baseURL!);
  await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
  await expect.poll(() => f.worlds.get(1)!.rows[0].owner).toBe(f.user);
  await page.getByRole('button', { name: 'К моим владениям', exact: true }).click();
  await page.clock.runFor(1000);
  await page.screenshot({ path: '.cache/influence-sphere-focus.png', fullPage: true });
  const before = structuredClone(f.worlds.get(1)!.account);
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.65, bounds.y + bounds.height * 0.6, { steps: 8 });
  await page.mouse.up();
  for (let i = 0; i < 10; i++)
    await page.getByRole('button', { name: 'Приблизить карту', exact: true }).click();
  await expect(canvas).toBeVisible();
  await page.getByRole('button', { name: '2D-схема', exact: true }).click();
  const zone = page
    .getByRole('img', { name: 'Резервная схема галактики' })
    .locator('g[data-influence-shape="organic"]>path:first-child');
  await expect(zone).toHaveCount(1);
  await page.clock.runFor(3200);
  await expect(zone).toHaveAttribute('d', /M.+Q.+Z/);
  expect(f.worlds.get(1)!.account).toEqual(before);
  expect(errors).toEqual([]);
});

for (const noWebgl of [true, false]) {
  test(`Special place icons identify and select sites in ${noWebgl ? '2D' : '3D'}`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: noWebgl ? 390 : 1440, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await fixture(page, baseURL!, { noWebgl, owned: [40] });
    const legend = page.getByLabel('Условные обозначения особых мест');
    for (const name of ['Торговый узел', 'Древний архив', 'Промышленный реликт', 'Биосферный заповедник'])
      await expect(legend).toContainText(name);
    const markers = page.locator('[data-special-marker]');
    await expect.poll(() => markers.count()).toBeGreaterThan(0);
    expect(await markers.count()).toBeLessThanOrEqual(64);
    const site = markers.first();
    const id = Number(await site.getAttribute('data-system-id'));
    expect(GALAXY[id].special).not.toBeNull();
    await expect(site).toHaveAttribute('aria-label', new RegExp(GALAXY[id].name));
    await site.click();
    await expect(page.getByRole('heading', { name: GALAXY[id].name, exact: true })).toBeVisible();
    // Names can be hidden without losing special-place navigation.
    await page.getByRole('button', { name: 'Имена', exact: true }).click();
    await expect(page.locator(`[data-special-marker][data-system-id="${id}"]`)).toBeVisible();
    if (noWebgl) {
      await page.locator(`[data-special-marker][data-system-id="${id}"]`).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { name: GALAXY[id].name, exact: true })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: `.cache/galaxy-special-icons-${noWebgl ? '2d' : '3d'}.png`,
      fullPage: true,
    });
  });
}

test('New colony inflates the shared territory gradually and polling does not restart growth', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!, { noWebgl: true });
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
  await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
  const territory = page
    .getByRole('img', { name: 'Резервная схема галактики' })
    .locator('g[data-influence-shape="organic"]>path:first-child');
  await expect(territory).toHaveCount(1);
  await expect(territory).toHaveAttribute('d', '');
  await page.clock.runFor(1400);
  const middle = await territory.getAttribute('d');
  expect(middle).toMatch(/Q/);
  await page.getByRole('button', { name: 'Обновить галактику' }).click();
  // Wait for the snapshot to render before moving the paused animation clock.
  await expect(page.getByRole('button', { name: 'Обновить галактику' })).toBeEnabled();
  expect(await territory.getAttribute('d')).toBe(middle);
  await page.clock.runFor(1600);
  const full = await territory.getAttribute('d');
  expect(full).not.toBe(middle);
  await page.clock.runFor(4000);
  expect(await territory.getAttribute('d')).toBe(full);
  const w = f.worlds.get(1)!;
  const next = GALAXY_NEIGHBORS[0].find((id) => !GALAXY[id].gateway)!;
  w.rows[next].owner = f.user;
  w.rows[next].garrison = 1;
  await page.getByRole('button', { name: 'Обновить галактику' }).click();
  // Wait for the snapshot to render before moving the paused animation clock.
  await expect(page.getByRole('button', { name: 'Обновить галактику' })).toBeEnabled();
  expect(await territory.getAttribute('d'), 'established territory stays intact at the start').toBe(full);
  await page.clock.runFor(1400);
  const growing = await territory.getAttribute('d');
  expect(growing).not.toBe(full);
  await page.clock.runFor(1600);
  expect(await territory.getAttribute('d')).not.toBe(growing);
  await page.getByRole('button', { name: 'К моим владениям', exact: true }).click();
  expect(f.writes).toBe(1);
});

for (const width of [390, 1440]) {
  test(`Computer administration researches, builds a data center and develops owned infrastructure at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const p = freshEmpire();
    p.colony.sites[1] = 'solar';
    p.colony.levels[1] = 2;
    p.colony.sites[2] = 'farm';
    p.colony.stock = { credits: 5000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 100 };
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: width === 390 });
    const w = f.worlds.get(1)!;
    w.rows[0].owner = f.user;
    w.rows[0].garrison = 1;
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Строить: Дата-центр', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    await page.locator('[data-development-select="administration"]').click();
    const research = page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: 'Компьютерное администрирование', exact: true }) });
    await expect(research).toContainText('240');
    await expect(research).toContainText('60');
    await research.getByRole('button', { name: 'Исследовать', exact: true }).click();
    await expect.poll(() => w.account!.profile.tech.administration).toBe(1);
    const panel = page.getByRole('region', { name: 'Компьютерный администратор' });
    await expect(panel).toContainText('Постройте дата-центр');
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await page.getByRole('button', { name: 'Строить: Дата-центр', exact: true }).click();
    await expect.poll(() => w.account!.profile.colony.construction[0]?.building).toBe('dataCenter');
    await page.clock.fastForward(3 * 600000 + 1000);
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    await expect.poll(() => w.account!.profile.colony.sites[0]).toBe('dataCenter');
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    await expect(panel).toContainText('0 / 6');
    await expect(panel).toContainText('10 энергии');
    await page.clock.fastForward(6 * 600000 + 1000);
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    await expect.poll(() => w.rows[0].development).toBe(2);
    await expect(panel).toContainText('2 → 3/3');
    await panel.getByRole('button', { name: 'Отключить дата-центр', exact: true }).click();
    await expect.poll(() => w.account!.profile.colony.enabled[0]).toBe(false);
    await page.clock.fastForward(6 * 600000 + 1000);
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    expect(w.rows[0].development).toBe(2);
    await expect(panel).toContainText('Дата-центр отключён');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(f.writes).toBe(3);
    expect(
      f.commands.every((c) => !('document' in c || 'administrationProgress' in c || 'development' in c)),
    ).toBe(true);
  });
}

for (const width of [390, 1440]) {
  test(`Satellite bonuses and three readable colony orbits preserve selection at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /THREE|shader|WebGL|GL_INVALID/i.test(message.text()))
        errors.push(message.text());
    });
    const p = freshEmpire();
    p.tech.administration = 1;
    p.colony.sites = [
      'solar',
      'mine',
      'refinery',
      'farm',
      'lab',
      'factory',
      'port',
      'repairDock',
      null,
      'relay',
      'relay',
      null,
    ];
    p.colony.levels[0] = 5;
    p.colony.levels[3] = 2;
    p.colony.levels[9] = 2;
    p.colony.enabled[7] = false;
    p.colony.construction = [{ site: 8, building: 'dataCenter', eta: 2 }];
    p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
    p.relayRemainder = { ore: 25 };
    const f = await fixture(page, baseURL!, { profile: p });
    const w = f.worlds.get(1)!;
    w.rows[0].owner = f.user;
    w.rows[0].garrison = 1;
    w.rows[4].owner = f.user;
    w.rows[4].garrison = 1;
    w.rows[4].development = 2;
    await page.getByRole('button', { name: 'Обновить галактику' }).click();
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    const network = page.getByLabel('Спутниковая сеть');
    await expect(network).toContainText('+15%');
    await expect(network).toContainText('Руда +1');
    await page.getByRole('button', { name: 'Открыть 3D-орбиту', exact: true }).click();
    const scene = page.getByRole('region', { name: 'Трёхмерная орбитальная карта колонии' });
    await expect(scene.locator('canvas')).toBeVisible();
    await expect(scene.locator('[data-colony-orbit="inner"]')).toHaveCount(3);
    await expect(scene.locator('[data-colony-orbit="industry"]')).toHaveCount(6);
    await expect(scene.locator('[data-colony-orbit="satellites"]')).toHaveCount(3);
    await expect(scene.getByLabel('Орбиты колонии')).toContainText('Спутниковая орбита');
    await page.clock.runFor(1000);
    await scene.screenshot({ path: `.cache/colony-orbits-${width}.png` });
    await scene.locator('[data-colony-site="9"]').click();
    await expect(page.getByRole('button', { name: 'Законсервировать', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Законсервировать', exact: true }).click();
    await expect.poll(() => w.account!.profile.colony.enabled[9]).toBe(false);
    await expect(network).toContainText('+5%');
    expect(w.account!.profile.relayRemainder?.ore).toBe(25);
    await scene.locator('[data-colony-site="8"]').click();
    await expect(page.getByRole('progressbar', { name: 'Строительство: Эгида' })).toHaveCount(2);
    await page.getByRole('button', { name: 'Скрыть 3D', exact: true }).click();
    await page.getByRole('button', { name: 'Открыть 3D-орбиту', exact: true }).click();
    await expect(scene.locator('[data-colony-site]')).toHaveCount(12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(f.writes).toBe(1);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Branching research tree has semantic icons, real ranks and safe purchases at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire();
    p.tech.economy = 4;
    p.tech.logistics = 2;
    p.tech.fleet = 2;
    p.tech.shipyard = 3;
    p.tech.armor = 1;
    p.colony.stock.credits = 5000;
    p.colony.stock.data = 0;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    const tree = page.getByRole('region', { name: 'Дерево технологий', exact: true });
    await expect(tree.locator('[data-tree-rank]')).toHaveCount(195);
    await expect(tree.locator('[data-development-select]')).toHaveCount(54);
    expect(await tree.locator('[data-tree-rank][data-state="learned"]').count()).toBe(12);
    expect(
      await tree
        .locator('[data-development-icon]')
        .evaluateAll((els) => new Set(els.map((el) => el.getAttribute('data-development-icon'))).size),
    ).toBe(54);
    await expect(tree.getByRole('button', { name: 'Исследовать', exact: true })).toBeDisabled();
    await expect(tree).toContainText('Недостаточно ресурсов');
    const expansion = tree.locator('[data-tree-rank="expansion-1"]');
    await expansion.focus();
    await expansion.press('Enter');
    await expect(tree.getByRole('heading', { name: 'Автономная экспансия', exact: true })).toBeVisible();
    await expect(tree).toContainText('Освоить 8 систем');
    await expect(tree.getByRole('button', { name: 'Исследовать', exact: true })).toBeDisabled();
    await tree.locator('[data-development-select="dyson"]').click();
    await expect(tree.getByLabel('Условия исследования')).toContainText('уровня V');
    await tree.locator('[data-development-select="shipyard"]').click();
    await expect(tree).toContainText('Доступны фрегаты и крейсеры');
    expect(f.writes).toBe(0);
    await tree.getByRole('button', { name: 'Увеличить дерево', exact: true }).click();
    const viewport = tree.getByRole('region', {
      name: 'Карта развития: прокрутка при увеличении',
    });
    expect(await viewport.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await tree.getByRole('button', { name: 'Обзор', exact: true }).click();
    await tree.screenshot({ path: `.cache/research-tree-${width}.png` });
    f.worlds.get(1)!.account!.profile.colony.stock.data = 1000;
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await tree.locator('[data-development-select="economy"]').click();
    const button = tree.getByRole('button', { name: 'Исследовать', exact: true });
    await expect(button).toBeEnabled();
    await button.click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.tech.economy).toBe(5);
    expect(f.writes).toBe(1);
    expect(f.worlds.get(1)!.account!.profile.colony.stock.data).toBe(900);
    expect(f.worlds.get(1)!.account!.profile.colony.stock.credits).toBe(4600);
    expect(f.commands[0]).toMatchObject({ op: 'research', tech: 'economy' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Advanced research dependencies and galaxy coordinator skills work at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(800);
    p.tech.economy = 1;
    p.colony.sites[0] = 'solar';
    p.colony.levels[0] = 5;
    p.colony.sites[1] = 'mine';
    p.colony.levels[1] = 2;
    p.colony.sites[2] = 'refinery';
    p.colony.stock = { credits: 5000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    let tree = page.getByRole('region', { name: 'Дерево технологий', exact: true });
    await tree.locator('[data-development-select="extraction"]').click();
    await expect(tree.getByRole('button', { name: 'Исследовать', exact: true })).toBeDisabled();
    await expect(tree.getByLabel('Условия исследования')).toContainText('Экономика · ранг 2');
    await expect(tree.locator('[data-tree-dependency="economy-extraction"]')).toHaveCount(1);
    await tree.getByRole('button', { name: 'Открыть направление ↗', exact: true }).click();
    await expect(tree.getByRole('heading', { name: 'Экономика', exact: true })).toBeVisible();
    expect(f.writes).toBe(0);
    f.worlds.get(1)!.account!.profile.tech.economy = 2;
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await tree.locator('[data-development-select="extraction"]').click();
    await tree.getByRole('button', { name: 'Исследовать', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.tech.extraction).toBe(1);
    await expect(tree.getByLabel('Условия исследования')).toContainText('Экономика · ранг 3');
    await expect(tree.getByRole('button', { name: 'Исследовать', exact: true })).toBeDisabled();
    await tree.screenshot({ path: `.cache/advanced-research-${width}.png` });
    await page
      .getByRole('group', { name: 'Вид развития' })
      .getByRole('button', { name: /^Навыки координатора/ })
      .click();
    tree = page.getByRole('region', { name: 'Навыки координатора', exact: true });
    await expect(tree.locator('[data-tree-rank]')).toHaveCount(86);
    await tree.locator('[data-development-select="scientist"]').click();
    await expect(tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true })).toBeDisabled();
    await expect(tree.getByLabel('Условия навыка')).toContainText('Интендант · ранг 1');
    for (const skill of ['quartermaster', 'metallurgist', 'navigator', 'tactician']) {
      await tree.locator(`[data-development-select="${skill}"]`).click();
      await tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true }).click();
      await expect.poll(() => f.worlds.get(1)!.account!.profile.skills?.[skill as 'quartermaster']).toBe(1);
    }
    await expect(tree).toContainText('Очков навыков: 0');
    await expect(tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true })).toBeDisabled();
    await tree.screenshot({ path: `.cache/galaxy-skills-${width}.png` });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(page.getByLabel('Эффекты развития')).toContainText('Руда +2');
    await expect(page.getByLabel('Эффекты развития')).toContainText('Сплавы +1');
    await expect(page.getByLabel('Эффекты развития')).toContainText('Снабжение +2');
    expect(f.writes).toBe(5);
    expect(f.worlds.get(1)!.account!.profile.colony.stock.credits).toBe(4840);
    expect(f.worlds.get(1)!.account!.profile.colony.stock.data).toBe(960);
    expect(
      f.commands
        .filter((c) => c.op === 'skill')
        .every((c) => Object.keys(c).sort().join(',') === 'op,skill,version,worldId,worldVersion'),
    ).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [1280, 390]) {
  test(`visual colony and timed resource expeditions dispatch, reload and return once at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire();
    p.colony.stock.supplies = 1000;
    p.colony.sites[0] = 'solar';
    p.colony.levels[0] = 3;
    p.colony.sites[1] = 'mine';
    p.colony.sites[2] = 'farm';
    p.colony.enabled[2] = false;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    const economy = page.getByRole('region', { name: 'Экономика колонии' }),
      panel = page.getByRole('region', { name: 'Ресурсные экспедиции' });
    await expect(economy.getByRole('meter', { name: 'Целостность колонии' })).toBeVisible();
    await expect(economy.getByRole('meter', { name: 'Запас: Снабжение' })).toHaveAttribute(
      'aria-valuenow',
      '1000',
    );
    await expect(panel).toHaveCount(0);
    await page.getByRole('button', { name: 'Гражданские операции', exact: true }).click();
    await expect(panel.getByRole('button', { name: /Отправить:/ })).toHaveCount(20);
    await expect(panel.getByRole('button', { name: 'Отправить: Астероидная разработка' })).toBeDisabled();
    await expect(panel.getByText('Требуется развитие технологий').first()).toBeVisible();
    await panel.getByRole('button', { name: 'Отправить: Разведка обломков' }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.expeditions?.active.length).toBe(1);
    const stored = f.worlds.get(1)!.account!.profile,
      flight = stored.expeditions!.active[0],
      credits = stored.colony.stock.credits,
      xp = stored.xp;
    expect(stored.colony.stock.supplies).toBe(988);
    expect(f.writes).toBe(1);
    const progress = panel.getByRole('progressbar', { name: 'Разведка обломков: полёт' });
    await expect(progress).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Отправить: Разведка обломков' })).toBeDisabled();
    await page.clock.fastForward(150000);
    await expect(progress).toHaveAttribute('aria-valuenow', /^(49|50|51)$/);
    expect(f.worlds.get(1)!.account!.profile.colony.stock.credits).toBe(credits);
    await page.reload();
    await page.getByRole('button', { name: 'Гражданские операции', exact: true }).click();
    await expect(progress).toBeVisible();
    expect(f.worlds.get(1)!.account!.profile.expeditions!.active[0]).toEqual(flight);
    await page.screenshot({ path: `.cache/colony-expedition-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.clock.fastForward(160000);
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect(progress).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Отправить: Разведка обломков' })).toBeEnabled();
    const saved = f.worlds.get(1)!.account!.profile;
    expect(saved.colony.stock.credits).toBe(credits + 60);
    expect(saved.xp).toBe(xp + 5);
    expect(saved.expeditions!.reports).toHaveLength(1);
    await panel.getByText('Журнал возвращений').click();
    await expect(panel.getByText('✓ Разведка обломков')).toBeVisible();
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    expect(f.worlds.get(1)!.account!.profile.colony.stock.credits).toBe(credits + 60);
    expect(f.writes).toBe(1);
    expect(Object.keys(f.commands[0]).sort()).toEqual([
      'mission',
      'op',
      'version',
      'worldId',
      'worldVersion',
    ]);
    expect(errors).toEqual([]);
  });
}

test('expedition skill tree buys functional dispatch bonuses and preserves active mission quotes', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const p = freshEmpire(2400);
  p.skills = { quartermaster: 1 };
  p.colony.stock.supplies = 1000;
  const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
  await page.getByRole('button', { name: 'Технологии', exact: true }).click();
  await page
    .getByRole('group', { name: 'Вид развития' })
    .getByRole('button', { name: /^Навыки координатора/ })
    .click();
  const tree = page.getByRole('region', { name: 'Навыки координатора', exact: true });
  for (const skill of ['pathfinder', 'provisioner', 'scientist', 'scavenger', 'dispatcher']) {
    await tree.locator(`[data-development-select="${skill}"]`).click();
    await tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.skills?.[skill as 'pathfinder']).toBe(1);
  }
  await tree.screenshot({ path: '.cache/expedition-skills.png' });
  await page.getByRole('button', { name: 'Колония', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Ресурсные экспедиции' });
  await expect(panel.getByLabel('Занято групп: 0 из 2')).toBeVisible();
  await panel.getByRole('button', { name: 'Отправить: Разведка обломков' }).click();
  await expect.poll(() => f.worlds.get(1)!.account!.profile.expeditions?.active.length).toBe(1);
  const flight = f.worlds.get(1)!.account!.profile.expeditions!.active[0];
  expect(flight.returnsAt - flight.sentAt).toBe(270000);
  expect(flight.supplies).toBe(11);
  expect(flight.rewards.credits).toBe(66);
  await expect(panel.getByLabel('Занято групп: 1 из 2')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Отправить: Разведка обломков' })).toBeEnabled();
});

for (const width of [390, 1440]) {
  test(`ranked achievement gallery has graphic medals, safe filters and persistent progress at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(800);
    p.badges = ['foundation', 'scientist', 'pioneer'];
    p.achievementProgress = {
      foundation: 6,
      scientist: 20,
      pioneer: 9,
      wealth: 100000,
      armada: 20,
      expeditions: 24,
    };
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Достижения', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Зал достижений' }),
      gallery = panel.getByLabel('Медали колонии'),
      inspector = panel.getByRole('complementary', { name: 'Выбранное достижение' });
    await expect(panel.getByRole('heading', { name: 'Зал достижений', exact: true })).toBeVisible();
    await expect(gallery.locator('[data-achievement]')).toHaveCount(26);
    await expect(gallery.locator('[data-achievement-medal]')).toHaveCount(26);
    await expect(gallery.locator('[data-achievement="wealth"]')).toHaveAttribute('data-rank', '3');
    await gallery.getByRole('button', { name: 'Достижение: Первая колония · Серебро', exact: true }).click();
    await expect(inspector.getByRole('heading', { name: 'Первая колония', exact: true })).toBeVisible();
    await expect(inspector.getByLabel('Ранги: Первая колония')).toContainText('12 объектов');
    await expect(inspector).toContainText('+75 XP уже получена');
    await panel
      .getByRole('group', { name: 'Категории достижений' })
      .getByRole('button', { name: /Флот/ })
      .click();
    await expect(gallery.locator('[data-achievement]')).toHaveCount(5);
    await panel.getByRole('combobox', { name: 'Состояние достижений' }).selectOption('gold');
    await expect(gallery.getByText('Медали не найдены')).toBeVisible();
    await gallery.getByRole('button', { name: 'Сбросить фильтры' }).click();
    await panel.getByRole('searchbox', { name: 'Поиск достижений' }).fill('горизонт');
    await expect(gallery.locator('[data-achievement]')).toHaveCount(1);
    await gallery.getByRole('button', { name: 'Достижение: За горизонт · Бронза', exact: true }).click();
    await expect(inspector.getByLabel('Ранги: За горизонт')).toContainText('25 возвращений');
    await panel.getByRole('searchbox', { name: 'Поиск достижений' }).fill('');
    await expect(gallery.locator('[data-achievement]')).toHaveCount(26);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await panel.screenshot({ path: `.cache/achievements-${width}.png` });
    expect(f.writes).toBe(0);
    expect(f.worlds.get(1)!.account!.profile.xp).toBe(800);
    await page.reload();
    await page.getByRole('button', { name: 'Достижения', exact: true }).click();
    await expect(gallery.locator('[data-achievement="foundation"]')).toHaveAttribute('data-rank', '2');
    expect(f.writes).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('fully completed collection shows all seventy-eight ranks and no false next reward', async ({
  page,
  baseURL,
}) => {
  const { ACHIEVEMENTS, ACHIEVEMENT_IDS } = await import('../../src/lib/colonialAchievements');
  const p = freshEmpire();
  p.achievementProgress = Object.fromEntries(
    ACHIEVEMENT_IDS.map((id) => [id, ACHIEVEMENTS[id].thresholds[2]]),
  );
  const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
  await page.getByRole('button', { name: 'Достижения', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Зал достижений' });
  await expect(panel.getByText('Хранитель галактики', { exact: true })).toBeVisible();
  await expect(panel.getByText('Коллекция завершена · все 78 рангов')).toBeVisible();
  await expect(panel.getByLabel('Ближайшие награды')).toHaveCount(0);
  await expect(panel.locator('[data-achievement][data-rank="3"]')).toHaveCount(26);
  expect(f.writes).toBe(0);
});

for (const width of [390, 1440]) {
  test(`Efficiency research powers real colony production and survives refresh at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire();
    p.tech.economy = 1;
    p.colony.sites = [
      'solar',
      'mine',
      'refinery',
      'factory',
      'farm',
      'lab',
      'repairDock',
      'port',
      null,
      'relay',
      null,
      null,
    ];
    p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
    while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    const economy = page.getByRole('region', { name: 'Экономика колонии' });
    await expect(economy).toContainText('Дефицит энергии:');
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    const tree = page.getByRole('region', { name: 'Дерево технологий', exact: true });
    await tree.locator('[data-development-select="photovoltaics"]').click();
    await expect(tree).toContainText('+2 энергии с каждого включённого уровня');
    await tree.getByRole('button', { name: 'Исследовать', exact: true }).click();
    const world = f.worlds.get(1)!;
    await expect.poll(() => world.account!.profile.tech.photovoltaics).toBe(1);
    await expect(tree.getByRole('button', { name: 'Исследовать', exact: true })).toBeDisabled();
    await expect(tree.getByLabel('Условия исследования')).toContainText('Экономика · ранг 2');
    for (const tech of ['superconductors', 'hydroponics', 'recycling', 'maintenance']) {
      await tree.locator(`[data-development-select="${tech}"]`).click();
      await expect(tree.locator(`[data-development-icon="${tech}"]`).first()).toBeVisible();
    }
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(economy).not.toContainText('Дефицит энергии:');
    await economy.getByText('Энергосистема и ресурсосбережение', { exact: true }).click();
    await expect(economy.getByLabel('Эффективность инфраструктуры')).toContainText(
      'Фотовольтаика: +2 энергии',
    );
    const before = structuredClone(world.account!.profile),
      forecast = empireProduction(before, []);
    expect(forecast.idle).toEqual([]);
    world.account!.nextShiftAt = await page.evaluate(() => Date.now());
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect.poll(() => world.account!.profile.colony.cycle).toBe(before.colony.cycle + 1);
    for (const k of Object.keys(before.colony.stock) as Resource[])
      expect(world.account!.profile.colony.stock[k]).toBe(before.colony.stock[k] + forecast.net[k]);
    expect(world.account!.profile.colony.efficiency).toBeUndefined();
    await page.reload();
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(economy).not.toContainText('Дефицит энергии:');
    await economy.getByText('Энергосистема и ресурсосбережение', { exact: true }).click();
    await expect(economy.getByLabel('Эффективность инфраструктуры')).toContainText(
      'Фотовольтаика: +2 энергии',
    );
    await economy.screenshot({ path: `.cache/industry-economy-${width}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(f.writes).toBe(1);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Financial coordinator skill increases real shift income and persists at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(800);
    p.colony.stock.supplies = 1000;
    while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    await page
      .getByRole('group', { name: 'Вид развития' })
      .getByRole('button', { name: /^Навыки координатора/ })
      .click();
    const tree = page.getByRole('region', { name: 'Навыки координатора', exact: true });
    await expect(tree.locator('[data-tree-rank]')).toHaveCount(86);
    await tree.locator('[data-development-select="financier"]').click();
    await expect(tree.getByRole('heading', { name: 'Финансовый управляющий', exact: true })).toBeVisible();
    await expect(tree.getByLabel('Условия навыка')).toContainText('Интендант · ранг 1');
    const learn = tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true });
    await expect(learn).toBeDisabled();
    await tree.locator('[data-development-select="quartermaster"]').click();
    await learn.click();
    await tree.locator('[data-development-select="financier"]').click();
    const world = f.worlds.get(1)!;
    for (let rank = 1; rank <= 3; rank++) {
      await learn.click();
      await expect.poll(() => world.account!.profile.skills?.financier).toBe(rank);
      await expect(tree).toContainText(`+${50 * rank} кредитов за смену`);
    }
    await expect(tree.getByRole('button', { name: 'Максимальный ранг', exact: true })).toBeDisabled();
    await expect(tree).toContainText('Очков навыков: 0');
    expect(world.account!.profile.colony.stock.credits).toBe(p.colony.stock.credits);
    await tree.screenshot({ path: `.cache/financier-skill-${width}.png` });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(page.getByLabel('Эффекты развития')).toContainText('Кредиты +150');
    const before = structuredClone(world.account!.profile),
      forecast = empireProduction(before, []);
    expect(forecast.development.gain.credits).toBe(150);
    world.account!.nextShiftAt = await page.evaluate(() => Date.now());
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect.poll(() => world.account!.profile.colony.cycle).toBe(before.colony.cycle + 1);
    expect(world.account!.profile.colony.stock.credits).toBe(
      before.colony.stock.credits + forecast.net.credits,
    );
    await page.reload();
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(page.getByLabel('Эффекты развития')).toContainText('Кредиты +150');
    expect(world.account!.profile.skills?.financier).toBe(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(f.writes).toBe(4);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Colonial governor skill scales credit income with owned colonies at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(1000);
    p.skills = { quartermaster: 1, financier: 1 };
    p.colony.stock.supplies = 1000;
    while (nextEvent(p.colony).title !== 'Спокойный сектор') p.colony.seed++;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true, realClock: true });
    const world = f.worlds.get(1)!;
    world.rows[0].owner = f.user;
    world.rows[1].owner = f.user;
    world.rows[1].development = 3;
    world.rows[2].owner = 'rival';
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    await page
      .getByRole('group', { name: 'Вид развития' })
      .getByRole('button', { name: /^Навыки координатора/ })
      .click();
    const tree = page.getByRole('region', { name: 'Навыки координатора', exact: true });
    await expect(tree.locator('[data-tree-rank]')).toHaveCount(86);
    await tree.locator('[data-development-select="governor"]').click();
    await expect(tree.getByRole('heading', { name: 'Колониальный управляющий', exact: true })).toBeVisible();
    await expect(tree.getByLabel('Условия навыка')).toContainText('Финансовый управляющий · ранг 1');
    for (let rank = 1; rank <= 3; rank++) {
      await tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true }).click();
      await expect.poll(() => world.account!.profile.skills?.governor).toBe(rank);
      await expect(tree).toContainText(`+${10 * rank} кредитов за смену с каждого своего форпоста`);
    }
    await expect(tree.getByRole('button', { name: 'Максимальный ранг', exact: true })).toBeDisabled();
    expect(world.account!.profile.colony.stock.credits).toBe(p.colony.stock.credits);
    await tree.screenshot({ path: `.cache/governor-skill-${width}.png` });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    const hint = page.getByLabel('Доход колониального управляющего');
    await expect(hint).toContainText('Форпостов: 2 × 30 кредитов = +60');
    const before = structuredClone(world.account!.profile),
      forecast = empireProduction(
        before,
        world.rows.filter((s) => s.owner === f.user),
      );
    expect(forecast.colonialRevenue.credits).toBe(60);
    world.account!.nextShiftAt = await page.evaluate(() => Date.now());
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect.poll(() => world.account!.profile.colony.cycle).toBe(before.colony.cycle + 1);
    expect(world.account!.profile.colony.stock.credits).toBe(
      before.colony.stock.credits + forecast.net.credits,
    );
    await page.reload();
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', { exact: true })).toBeAttached({ timeout: 45000 });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(hint).toContainText('Форпостов: 2 × 30 кредитов = +60');
    // Ownership changes are authoritative: neither a former nor a rival colony keeps paying.
    world.rows[0].owner = null;
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect(hint).toContainText('Форпостов: 1 × 30 кредитов = +30');
    expect(world.account!.profile.skills?.governor).toBe(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(f.writes).toBe(3);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`New colony awards coordinator XP once and blocks reclaim farming at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(150);
    p.badges = ['pioneer'];
    p.colony.stock.credits = 5000;
    p.colony.stock.alloy = p.colony.stock.parts = 1000;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    const world = f.worlds.get(1)!;
    await expect(page.getByLabel('Бонус за новую колонию')).toContainText('+50 XP');
    await page.getByRole('button', { name: 'Основать форпост', exact: true }).click();
    await expect.poll(() => world.account!.profile.xp).toBe(200);
    expect(world.account!.profile.colonizationRewards).toEqual([0]);
    expect(world.account!.profile.colony.journal[0].text).toContain('Бонус новой колонии: +50 XP');
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    await expect(
      page.getByRole('progressbar', { name: 'Опыт координатора до следующего уровня' }),
    ).toHaveAttribute('aria-valuetext', 'Уровень 2. 0 из 200 XP. До уровня 3 осталось 200 XP.');
    await page
      .getByRole('group', { name: 'Вид развития' })
      .getByRole('button', { name: /^Навыки координатора/ })
      .click();
    const tree = page.getByRole('region', { name: 'Навыки координатора', exact: true });
    await expect(tree).toContainText('Очков навыков: 1');
    await tree.locator('[data-development-select="quartermaster"]').click();
    await expect(tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true })).toBeEnabled();
    await page.reload();
    expect(world.account!.profile.xp).toBe(200);
    await page.getByRole('button', { name: 'К моим владениям', exact: true }).click();
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Отказаться от форпоста', exact: true }).click();
    await expect.poll(() => world.rows[0].owner).toBeNull();
    await expect(page.getByLabel('Бонус за новую колонию')).toContainText('повторное присоединение не даёт');
    await page.clock.fastForward(61000);
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    const button = page.getByRole('button', { name: 'Основать форпост', exact: true });
    await expect(button).toBeEnabled();
    await button.click();
    await expect.poll(() => world.rows[0].owner).toBe(f.user);
    expect(world.account!.profile.xp).toBe(200);
    expect(world.account!.profile.colonizationRewards).toEqual([0]);
    await expect(page.getByRole('button', { name: 'Отказаться от форпоста', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Обновить галактику', exact: true })).toBeEnabled();
    await page.unrouteAll({ behavior: 'wait' });
    expect(f.writes).toBe(3);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Coordinator career bar shows exact level progress and skill points at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(199);
    p.badges = ['scientist'];
    p.colony.stock.data = 100;
    p.colony.stock.credits = 1000;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true, realClock: true });
    await page.getByRole('button', { name: /^Уровень 1\. 199 из 200 XP/ }).click();
    const card = page.getByRole('region', { name: 'Прогресс координатора' });
    const bar = card.getByRole('progressbar', { name: 'Опыт координатора до следующего уровня' });
    await expect(bar).toHaveAttribute('aria-valuenow', '199');
    await expect(bar).toHaveAttribute('aria-valuemax', '200');
    await expect(card).toContainText('До уровня 2: 1 XP');
    await expect(card).toContainText('99,5%');
    await expect(card).toContainText('0доступно');
    const tree = page.getByRole('region', { name: 'Навыки координатора', exact: true });
    await expect(tree).toBeVisible();
    expect(f.writes).toBe(0);
    await card.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -90));
    await card.screenshot({ path: `.cache/coordinator-career-${width}.png` });
    await page
      .getByRole('group', { name: 'Вид развития' })
      .getByRole('button', { name: /^Исследования/ })
      .click();
    const research = page.getByRole('region', { name: 'Дерево технологий', exact: true });
    await research.locator('[data-development-select="fleet"]').click();
    await research.getByRole('button', { name: 'Исследовать', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.xp).toBe(239);
    await expect(bar).toHaveAttribute('aria-valuenow', '39');
    await expect(card).toContainText('Уровень 2 → 3');
    await expect(card).toContainText('До уровня 3: 161 XP');
    await expect(card).toContainText('1доступно');
    await card.getByRole('button', { name: 'Открыть навыки', exact: false }).click();
    await expect(tree).toBeVisible();
    await tree.locator('[data-development-select="quartermaster"]').click();
    await tree.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true }).click();
    await expect(card).toContainText('0доступно');
    await expect(bar).toHaveAttribute('aria-valuenow', '39');
    await page.reload();
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', { exact: true })).toBeAttached({ timeout: 45000 });
    await page.getByRole('button', { name: /^Уровень 2\. 39 из 200 XP/ }).click();
    await expect(bar).toHaveAttribute('aria-valuenow', '39');
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(bar).toHaveAttribute('aria-valuenow', '39');
    await expect(card).toContainText('До уровня 3: 161 XP');
    expect(f.writes).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Graphical command deck and constellation upgrades persist safely at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(4000);
    for (const id of Object.keys(p.tech) as (keyof typeof p.tech)[])
      p.tech[id] =
        id === 'expansionDrive' ||
        id === 'colonyLogistics' ||
        id === 'colonyFabrication' ||
        id.endsWith('Nexus')
          ? 0
          : 1;
    Object.assign(p.tech, {
      economy: 6,
      logistics: 5,
      extraction: 3,
      automation: 2,
      computation: 2,
      recovery: 2,
      armor: 3,
    });
    p.skills = { quartermaster: 1, metallurgist: 2, governor: 2, financier: 1, provisioner: 2 };
    p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 10000 };
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true, realClock: true });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    const deck = page.getByRole('region', { name: 'Пульт колонии', exact: true });
    await expect(deck).toBeVisible();
    await expect(deck.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '6');
    await deck.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -95));
    await page.screenshot({ path: `.cache/command-deck-${width}.png` });
    await deck.getByRole('button', { name: 'Настроить автоэкспансию', exact: true }).click();
    const tree = page.getByRole('region', { name: 'Дерево технологий', exact: true });
    await expect(tree.locator('[data-tree-layout="radial-geometric"]')).toHaveCount(1);
    const search = tree.getByRole('textbox', { name: 'Поиск направления' });
    await search.fill('маршрутизаторы');
    await expect(tree.locator('[data-development-select]')).toHaveCount(1);
    await tree.locator('[data-development-select="expansionDrive"]').click();
    expect(f.writes).toBe(0);
    await search.fill('');
    for (const tech of [
      'expansionDrive',
      'colonyLogistics',
      'colonyLogistics',
      'colonyFabrication',
      'tradeNexus',
      'industryNexus',
      'scienceNexus',
      'repairNexus',
    ]) {
      const expectedRank = (f.worlds.get(1)!.account!.profile.tech[tech as keyof typeof p.tech] ?? 0) + 1;
      await tree.locator(`[data-development-select="${tech}"]`).click();
      await tree.getByRole('button', { name: 'Исследовать', exact: true }).click();
      await expect.poll(() => f.worlds.get(1)!.account!.profile.tech[tech as keyof typeof p.tech]).toBe(expectedRank);
      await expect(
        tree.getByRole('button', { name: /Исследовать|Максимальный уровень/, exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Обновить галактику', exact: true })).toBeEnabled();
    }
    await expect.poll(() => f.writes).toBe(8);
    await expect(tree.locator('[data-tree-dependency="recovery-repairNexus"]')).toHaveCount(1);
    await page
      .getByRole('group', { name: 'Вид развития' })
      .getByRole('button', { name: /^Навыки координатора/ })
      .click();
    const skills = page.getByRole('region', { name: 'Навыки координатора', exact: true });
    for (const skill of ['magnate', 'fabricator', 'logistician']) {
      await skills.locator(`[data-development-select="${skill}"]`).click();
      await expect(skills).toContainText('ПАССИВНАЯ СПЕЦИАЛИЗАЦИЯ');
      await skills.getByRole('button', { name: 'Изучить навык · 1 очко', exact: true }).click();
      await expect(skills.getByRole('button', { name: 'Максимальный ранг', exact: true })).toBeDisabled();
    }
    // Persistence uses native timers throughout and waits for the interactive tree after reload.
    await page.reload();
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', { exact: true })).toBeAttached({timeout:45000});
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    await expect(tree).toBeVisible();
    await expect(tree.locator('[data-tree-rank="tradeNexus-1"]')).toHaveAttribute('data-state', 'learned');
    await tree.getByRole('button', { name: 'Обзор', exact: true }).click();
    await tree.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -95));
    await tree.screenshot({ path: `.cache/constellation-final-${width}.png` });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(deck.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '5');
    expect(f.writes).toBe(11);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.unrouteAll({ behavior: 'wait' });
  });
}


for (const width of [390, 1440]) {
  test(`Geometric development sectors filter safely and expose cross-branch requirements at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire(1200);
    p.colony.stock.credits = 5000;
    p.colony.stock.data = 1000;
    const before = structuredClone(p);
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Технологии', exact: true }).click();
    const tree = page.getByRole('region', { name: 'Дерево технологий', exact: true });
    const diagram = tree.getByRole('group', { name: 'Связи и ранги развития', exact: true });
    await expect(tree.locator('[data-tree-branch]')).toHaveCount(5);
    await expect(tree.locator('[data-tree-path]')).toHaveCount(54);
    await expect(diagram.locator('[data-tree-dependency="economy-extraction"]')).toHaveCount(0);
    await tree.getByRole('button', { name: 'Инженерия', exact: true }).click();
    await expect(tree.locator('[data-tree-branch]')).toHaveCount(1);
    await expect(tree.locator('[data-tree-branch="industry"]')).toHaveCount(1);
    await expect(tree.locator('[data-tree-path="economy"]')).toHaveCount(0);
    await tree.locator('[data-development-select="extraction"]').click();
    const strip = tree.getByLabel('Межветвевые условия выбранного узла');
    await expect(strip).toContainText('Экономика');
    await expect(strip.locator('[data-tree-dependency="economy-extraction"]')).toHaveCount(1);
    await strip.getByRole('button', { name: 'Перейти к условию: Экономика, ранг 2', exact: true }).click();
    await expect(tree.locator('[data-tree-branch="civil"]')).toHaveCount(1);
    await expect(tree.getByRole('heading', { name: 'Экономика', exact: true })).toBeVisible();
    await tree.getByRole('button', { name: 'Все ветви', exact: true }).click();
    await tree.locator('[data-development-select="colonyFabrication"]').click();
    await tree.getByRole('button', { name: 'К выбранному узлу', exact: true }).click();
    await expect(tree.locator('[data-tree-dependency="administration-colonyFabrication"]')).toHaveAttribute(
      'data-active',
      'true',
    );
    await tree.getByRole('button', { name: 'Обзор', exact: true }).click();
    await tree.getByRole('region',{name:'Карта развития: прокрутка при увеличении',exact:true}).screenshot({ path: `.cache/structured-research-${width}.png` });
    await page
      .getByRole('group', { name: 'Вид развития' })
      .getByRole('button', { name: /^Навыки координатора/ })
      .click();
    const skills = page.getByRole('region', { name: 'Навыки координатора', exact: true });
    await expect(skills.locator('[data-tree-branch]')).toHaveCount(6);
    await skills.getByRole('button', { name: 'Инженерия', exact: true }).click();
    await skills.locator('[data-development-select="fabricator"]').click();
    await expect(skills.locator('[data-tree-dependency="metallurgist-fabricator"]')).toHaveAttribute(
      'data-active',
      'true',
    );
    await skills.getByRole('button', { name: 'Обзор', exact: true }).click();
    await skills
      .getByRole('region', { name: 'Карта развития: прокрутка при увеличении', exact: true })
      .screenshot({ path: `.cache/structured-skills-${width}.png` });
    expect(f.writes).toBe(0);
    expect(f.worlds.get(1)!.account!.profile).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    await page.unrouteAll({ behavior: 'wait' });
  });
}

for (const width of [390, 1440]) {
  test(`Galaxy outage retries with backoff without pretending the member is a spectator at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const f = await fixture(page, baseURL!, { outage: true, noWebgl: true });
    const settled = () =>
      expect(page.getByRole('button', { name: 'Обновить галактику', exact: true })).toBeEnabled();
    await settled();
    expect(f.reads).toBe(1);
    await expect(
      page.getByText('НЕТ СВЯЗИ · ПОВТОРНОЕ ПОДКЛЮЧЕНИЕ', { exact: true }),
    ).toBeAttached();
    await expect(
      page.getByRole('button', { name: 'Вступить в этот мир', exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Найти свободный мир', exact: true }),
    ).toHaveCount(0);
    await page.clock.runFor(15000);
    expect(f.reads).toBe(1);
    await page.clock.runFor(30000);
    await expect.poll(() => f.reads).toBe(2);
    await settled();
    await page.clock.runFor(45000);
    await expect.poll(() => f.reads).toBe(3);
    await settled();
    f.available = true;
    await page.clock.runFor(90000);
    await expect.poll(() => f.reads).toBeGreaterThanOrEqual(4);
    expect(f.readTimes[1] - f.readTimes[0]).toBeGreaterThanOrEqual(30000);
    expect(f.readTimes[2] - f.readTimes[1]).toBeGreaterThanOrEqual(30000);
    expect(f.readTimes[3] - f.readTimes[2]).toBeGreaterThanOrEqual(60000);
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', { exact: true })).toBeAttached();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Нет подключения к галактике' }),
    ).toHaveCount(0);
    expect(f.writes).toBe(0);
    await page.unrouteAll({ behavior: 'wait' });
  });
  test(`Transient galaxy 503 keeps the last colony visible and blocks stale orders until recovery at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const f = await fixture(page, baseURL!, { noWebgl: true });
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    const before = structuredClone(f.worlds.get(1)!.account);
    f.available = false;
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Нет подключения к галактике' }),
    ).toContainText('Показаны последние полученные данные');
    const build = page.getByRole('button', {
      name: 'Строить: Энергия',
      exact: true,
    });
    await expect(build).toBeDisabled();
    await expect(page.getByRole('region', { name: 'Пульт колонии', exact: true })).toBeVisible();
    expect(f.worlds.get(1)!.account).toEqual(before);
    expect(f.writes).toBe(0);
    await page.screenshot({ path: `.cache/galaxy-outage-${width}.png` });
    f.available = true;
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Нет подключения к галактике' }),
    ).toHaveCount(0);
    await expect(build).toBeEnabled();
    expect(f.worlds.get(1)!.account).toEqual(before);
    expect(f.writes).toBe(0);
    await page.unrouteAll({ behavior: 'wait' });
  });
}

for (const width of [390, 1440]) {
  test(`Fullscreen headquarters owns scroll outside transformed parents at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    const f = await fixture(page, baseURL!, { noWebgl: true });
    await page.getByRole('button', { name: 'Справочник', exact: true }).click();
    await page.locator('.site-content').evaluate((el) => {
      (el as HTMLElement).style.transform = 'translateZ(0)';
      (el as HTMLElement).style.contain = 'paint';
    });
    const shell = page.locator('main[data-expanded="true"]');
    await expect(shell).toBeVisible();
    expect(await shell.evaluate((el) => el.parentElement === document.body)).toBe(true);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    const dimensions = await shell.evaluate((el) => ({ height: el.clientHeight, full: el.scrollHeight, top: el.getBoundingClientRect().top }));
    expect(dimensions.height).toBeLessThanOrEqual(850);
    expect(dimensions.top).toBe(0);
    expect(dimensions.full).toBeGreaterThan(dimensions.height + 100);
    await page.mouse.move(width / 2, 430);
    await page.mouse.wheel(0, 640);
    await expect.poll(() => shell.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await page.keyboard.press('Escape');
    await expect(shell).toBeVisible();
    await page.getByRole('main', { name: 'Галактический штаб', exact: true }).getByRole('link', { name: 'Мини-игры', exact: true }).click();
    await expect(page).toHaveURL(/\/mini-games$/);
    await expect(shell).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    expect(await page.locator('.site-content').evaluate((el) => (el as HTMLElement).inert)).toBe(false);
    expect(f.writes).toBe(0);
  });
  test(`Individual colony districts and fleet plan remain isolated and persist at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    const p = freshEmpire(4000);
    p.colony.stock = { credits:10000,ore:1000,alloy:1000,parts:1000,supplies:1000,data:1000 };
    p.fleet = freshFleet(); p.fleet.ships.frigate = 12; p.fleet.ships.cruiser = 2;
    const f = await fixture(page, baseURL!, { profile:p, noWebgl:true, realClock:true });
    for (const id of [0,4]) f.worlds.get(1)!.rows[id] = { ...f.worlds.get(1)!.rows[id], owner:f.user, development:2, garrison:1 };
    await page.getByRole('button', { name:'Обновить галактику', exact:true }).click();
    await page.getByRole('button', { name:'Колонии', exact:true }).click();
    const panel = page.getByRole('region', { name:'Управление колониями', exact:true });
    await expect(panel).toBeVisible();
    await panel.getByRole('article', { name:'Научная станция', exact:true }).getByRole('button', { name:'Развить район · 1 / 3', exact:true }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.outposts?.[0]?.science).toBe(1);
    expect(f.worlds.get(1)!.account!.profile.outposts?.[4]).toBeUndefined();
    await panel.getByRole('navigation', { name:'Ваши колонии' }).getByRole('button', { name:/Эридан/ }).click();
    await expect(panel.getByRole('article', { name:'Научная станция', exact:true }).getByRole('button')).toHaveText('Развить район · 1 / 3');
    await page.getByRole('button', { name:'Флот', exact:true }).click();
    const orders = page.getByRole('region', { name:'Управление боевой группой', exact:true });
    await orders.getByRole('spinbutton', { name:'В боевую группу: Фрегат «Страж»', exact:true }).fill('4');
    await orders.getByRole('spinbutton', { name:'В боевую группу: Крейсер «Рубеж»', exact:true }).fill('1');
    await orders.getByRole('group', { name:'Построение боевой группы', exact:true }).getByRole('button', { name:/Сфера/ }).click();
    await orders.getByRole('combobox', { name:'Опорная база флота' }).selectOption('0');
    await orders.getByRole('button', { name:'Сохранить боевой состав', exact:true }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.fleet!.plan?.formation).toBe('screen');
    expect(f.worlds.get(1)!.account!.profile.fleet!.plan?.ships.frigate).toBe(4);
    expect(f.worlds.get(1)!.account!.profile.fleet!.ships.frigate).toBe(12);
    await page.screenshot({path:`.cache/frontier-fleet-${width}.png`});
    await page.reload();
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ', {exact:true})).toBeAttached({timeout:45000});
    await page.getByRole('button', { name:'Колонии', exact:true }).click();
    await expect(panel.getByRole('article', { name:'Научная станция', exact:true }).getByRole('button')).toHaveText('Развить район · 2 / 3');
    await page.screenshot({path:`.cache/frontier-colony-${width}.png`});
    expect(f.writes).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
  test(`Expanded research and skill atlas has radial geometry and real purchases at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(90000);
    await page.setViewportSize({width,height:1000});
    const p = freshEmpire(4000);p.tech.computation=1;p.skills={quartermaster:1,scientist:1};p.colony.stock.credits=10000;p.colony.stock.data=1000;
    const f=await fixture(page,baseURL!,{profile:p,noWebgl:true});
    await page.getByRole('button',{name:'Технологии',exact:true}).click();
    const tree=page.getByRole('region',{name:'Дерево технологий',exact:true});
    await expect(tree.locator('[data-tree-layout="radial-geometric"]')).toHaveCount(1);
    await expect(tree.locator('[data-tree-rank]')).toHaveCount(195);
    await tree.locator('[data-development-select="sensorArrays"]').click();
    await tree.getByRole('button',{name:'Исследовать',exact:true}).click();
    await expect.poll(()=>f.worlds.get(1)!.account!.profile.tech.sensorArrays).toBe(1);
    await tree.getByRole('button',{name:'Увеличить дерево',exact:true}).click();
    await tree.getByRole('button',{name:'К выбранному узлу',exact:true}).click();
    await page.screenshot({path:`.cache/frontier-tree-${width}.png`});
    await page.getByRole('group',{name:'Вид развития'}).getByRole('button',{name:/^Навыки координатора/}).click();
    const skills=page.getByRole('region',{name:'Навыки координатора',exact:true});
    await expect(skills.locator('[data-development-select]')).toHaveCount(Object.keys(EMPIRE_SKILLS).length);
    await skills.locator('[data-development-select="observer"]').click();
    await skills.getByRole('button',{name:'Изучить навык · 1 очко',exact:true}).click();
    await expect.poll(()=>f.worlds.get(1)!.account!.profile.skills?.observer).toBe(1);
    expect(f.writes).toBe(2);
  });
}

test('Sector threshold paints influence without changing owners; one rival immediately revokes it', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  const { GALACTIC_REGIONS } = await import('../../src/lib/colonialSectors');
  const region = GALACTIC_REGIONS.find((s) => s.systems.length >= 10)!;
  const f = await fixture(page, baseURL!, { noWebgl:true });
  const ids = region.systems.slice(0,Math.ceil(region.systems.length*.8));
  ids.forEach((id) => f.worlds.get(1)!.rows[id].owner = f.user);
  const refresh = page.getByRole('button',{name:'Обновить галактику',exact:true});
  await refresh.click();
  const cell = page.locator(`[data-galactic-sector="${region.id}"]`);
  await expect(cell).not.toHaveAttribute('fill','none');
  expect(f.worlds.get(1)!.rows.filter((s)=>s.owner===f.user)).toHaveLength(ids.length);
  const neutral = region.systems.find((id)=>!ids.includes(id))!;
  f.worlds.get(1)!.rows[neutral].owner='rival';
  await refresh.click();
  await expect(cell).toHaveAttribute('fill','none');
  await page.getByRole('button',{name:'Влияние',exact:true}).click();
  const panel=page.getByRole('region',{name:'Секторное влияние',exact:true});
  await expect(panel.getByRole('button',{name:new RegExp(`^${region.name}:`)})).toContainText('Оспаривается');
  expect(f.writes).toBe(0);
  await page.screenshot({path:'.cache/frontier-sectors.png'});
});

for (const width of [390, 1440]) {
  test(`Graphical automation panels upgrade administration to every shift and develop colony districts at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const p=freshEmpire(4000);
    p.tech.administration=1;p.tech.administrationSpeed=4;p.tech.expansion=1;p.tech.logistics=2;p.expansionUnlocked=true;
    p.colony.sites[0]='dataCenter';p.colony.sites[1]='solar';p.colony.levels[1]=3;
    p.colony.sites[2]='farm';p.colony.levels[2]=3;
    p.colony.stock={credits:30000,ore:2000,alloy:2000,parts:2000,supplies:2000,data:8000};
    const f=await fixture(page,baseURL!,{profile:p,noWebgl:true,realClock:true});
    const world=f.worlds.get(1)!;world.rows[0].owner=f.user;world.rows[0].development=3;
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await page.getByRole('button',{name:'Технологии',exact:true}).click();
    const admin=page.getByRole('region',{name:'Компьютерный администратор',exact:true});
    const expansion=page.getByRole('region',{name:'Автономная экспансия',exact:true});
    await expect(admin.getByRole('img',{name:'Администратор: 0 из 2 рабочих смен',exact:true})).toBeVisible();
    await admin.getByRole('button',{name:'Улучшить: Вычислительные протоколы',exact:true}).click();
    await expect.poll(()=>world.account!.profile.tech.administrationSpeed).toBe(5);
    await expect(admin.getByRole('button',{name:'Завершено: Вычислительные протоколы',exact:true})).toBeDisabled();
    await expect(admin.getByRole('progressbar',{name:'Прогресс администратора'})).toHaveAttribute('max','1');
    await admin.getByRole('button',{name:'Улучшить: Автоматизированное строительство',exact:true}).click();
    await expect.poll(()=>world.account!.profile.tech.administrationBuilding).toBe(1);
    const parts=world.account!.profile.colony.stock.parts;
    world.account!.nextShiftAt=await page.evaluate(()=>Date.now());
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await expect.poll(()=>Object.values(world.account!.profile.outposts?.[0] ?? {}).reduce((a,b)=>a+(b ?? 0),0)).toBe(1);
    expect(world.account!.profile.colony.stock.parts).toBe(parts-15);
    await expansion.getByRole('button',{name:'Улучшить: Колониальные маршрутизаторы',exact:true}).click();
    await expect.poll(()=>world.account!.profile.tech.expansionDrive).toBe(1);
    await expansion.getByRole('checkbox',{name:/^Автоэкспансия/}).uncheck();
    await expect.poll(()=>world.account!.profile.expansionPaused).toBe(true);
    await admin.getByRole('button',{name:'Отключить дата-центр',exact:true}).click();
    await expect.poll(()=>world.account!.profile.colony.enabled[0]).toBe(false);
    const districts=structuredClone(world.account!.profile.outposts);
    world.account!.nextShiftAt=await page.evaluate(()=>Date.now());
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    expect(world.account!.profile.outposts).toEqual(districts);
    await expect(admin.getByRole('status')).toHaveText('Дата-центр отключён');
    await page.reload();
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ',{exact:true})).toBeAttached({timeout:45000});
    await page.getByRole('button',{name:'Технологии',exact:true}).click();
    await expect(admin.getByRole('button',{name:'Завершено: Вычислительные протоколы',exact:true})).toBeDisabled();
    await expect(admin.getByRole('status')).toHaveText('Дата-центр отключён');
    await expect(expansion.getByRole('checkbox',{name:/^Автоэкспансия/})).not.toBeChecked();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.screenshot({path:`.cache/automation-${width}.png`,fullPage:true});
    expect(f.commands.filter(c=>c.op==='research')).toHaveLength(3);
    expect(f.commands.every(c=>!('document' in c || 'stock' in c))).toBe(true);
  });
}

for (const width of [390, 1440]) {
  test(`Colonial routers IV and V unlock one paid automatic system per shift at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await page.setViewportSize({width,height:1000});
    const p=freshEmpire();
    Object.assign(p.tech,{expansion:1,expansionDrive:3,logistics:5});
    p.expansionUnlocked=true;
    p.colony.stock={credits:10000,ore:1000,alloy:1000,parts:1000,supplies:1000,data:2000};
    const f=await fixture(page,baseURL!,{profile:p,noWebgl:true,realClock:true});
    const world=f.worlds.get(1)!;world.rows[0].owner=f.user;
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await page.getByRole('button',{name:'Технологии',exact:true}).click();
    const panel=page.getByRole('region',{name:'Автономная экспансия',exact:true});
    const card=panel.getByRole('article',{name:'Модернизация: Колониальные маршрутизаторы',exact:true});
    const upgrade=card.getByRole('button',{name:'Улучшить: Колониальные маршрутизаторы',exact:true});
    await expect(card.getByRole('img',{name:'Ранг 3 из 5',exact:true})).toBeVisible();
    await upgrade.click();
    await expect.poll(()=>world.account!.profile.tech.expansionDrive).toBe(4);
    await expect(panel.getByRole('img',{name:'Автоэкспансия: 0 из 2 рабочих смен',exact:true})).toBeVisible();
    await expect(upgrade).toBeDisabled();
    world.account!.profile.tech.logistics=6;
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await upgrade.click();
    await expect.poll(()=>world.account!.profile.tech.expansionDrive).toBe(5);
    await expect(card.getByRole('button',{name:'Завершено: Колониальные маршрутизаторы',exact:true})).toBeDisabled();
    expect(world.account!.profile.colony.stock.data).toBe(1280);
    const before=world.rows.filter(s=>s.owner===f.user).length;
    world.account!.nextShiftAt=await page.evaluate(()=>Date.now());
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await expect.poll(()=>world.rows.filter(s=>s.owner===f.user).length).toBe(before+1);
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    expect(world.rows.filter(s=>s.owner===f.user)).toHaveLength(before+1);
    await page.reload();
    await expect(page.getByText('ОБЩИЙ МИР · КОМАНДИР В СЕТИ',{exact:true})).toBeAttached({timeout:45000});
    await page.getByRole('button',{name:'Технологии',exact:true}).click();
    await expect(card.getByRole('img',{name:'Ранг 5 из 5',exact:true})).toBeVisible();
    await expect(panel.getByRole('img',{name:'Автоэкспансия: 0 из 1 рабочих смен',exact:true})).toBeVisible();
    expect(f.commands.filter(c=>c.op==='research')).toHaveLength(2);
  });
}

for (const width of [390, 1440]) {
  test(`Galaxy 429 cooldown preserves progress and blocks manual, navigation and polling retries at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(90000);
    await page.setViewportSize({width,height:1000});
    const f=await fixture(page,baseURL!,{noWebgl:true});
    const before=structuredClone(f.worlds.get(1)!.account);
    await page.clock.pauseAt((await page.evaluate(()=>Date.now()))+1000);
    let limited=true, reads=0;
    await page.route('**/api/colonial-galaxy?**',async route=>{
      if(route.request().method()!=='GET') return route.fallback();
      reads++;
      if(limited) return route.fulfill({status:429,headers:{'Retry-After':'60'},json:{error:'Слишком много запросов.'}});
      return route.fallback();
    });
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    const alert=page.getByRole('alert').filter({hasText:'Слишком много запросов.'});
    await expect(alert).toBeVisible();
    await expect(alert.getByRole('status')).toContainText('Повторное подключение через');
    await expect(alert.getByRole('button',{name:'Обновить',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Обновить галактику',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Основать форпост',exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'Влияние',exact:true}).click();
    await page.getByRole('button',{name:'Галактика',exact:true}).click();
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await page.clock.fastForward(59000);
    expect(reads).toBe(1);
    expect(f.worlds.get(1)!.account).toEqual(before);
    limited=false;
    await page.clock.fastForward(16000);
    await expect.poll(()=>reads).toBe(2);
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Основать форпост',exact:true})).toBeEnabled();
    expect(f.worlds.get(1)!.account).toEqual(before);
    expect(f.writes).toBe(0);
  });
}

for (const width of [1440, 390]) {
  test(`civil operations catalog filters, dispatches new missions and preserves flights across tabs at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const p = freshEmpire();
    p.colony.stock.supplies = 1000;
    p.tech.logistics = 3;
    p.tech.economy = 4;
    p.tech.shipyard = 3;
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Гражданские операции', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Ресурсные экспедиции' });
    const cards = panel.getByRole('button', { name: /Отправить:/ });
    await expect(cards).toHaveCount(20);
    await expect(page.getByText('ВЫБРАННАЯ СИСТЕМА', { exact: false })).not.toBeVisible();
    await panel.getByRole('button', { name: 'Наука · 4', exact: true }).click();
    await expect(cards).toHaveCount(4);
    await panel.getByLabel('Нужная награда').selectOption('ore');
    await expect(cards).toHaveCount(1);
    await expect(panel.getByRole('heading', { name: 'Проба кометного ядра' })).toBeVisible();
    await panel.getByLabel('Поиск миссии').fill('несуществующая');
    await expect(cards).toHaveCount(0);
    await expect(panel.getByText(/Нет подходящих миссий/)).toBeVisible();
    await panel.getByRole('button', { name: 'Сбросить фильтры' }).click();
    await panel.getByLabel('Порядок миссий').selectOption('xp');
    await expect(cards.first()).toHaveAccessibleName('Отправить: Поддержка первопроходцев');
    await panel.getByLabel('Поиск миссии').fill('Ледовый караван');
    await panel.getByRole('button', { name: 'Отправить: Ледовый караван', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.expeditions?.active[0]?.mission).toBe('ice');
    const flight = f.worlds.get(1)!.account!.profile.expeditions!.active[0];
    expect(f.worlds.get(1)!.account!.profile.colony.stock.supplies).toBe(976);
    await panel.getByLabel('Только доступные').check();
    await expect(cards).toHaveCount(0);
    await panel.getByRole('button', { name: 'Сбросить фильтры' }).click();
    await page.getByRole('button', { name: 'Колония', exact: true }).click();
    await expect(panel).toHaveCount(0);
    await page.getByRole('button', { name: 'Гражданские операции', exact: true }).click();
    await expect(panel.getByRole('progressbar', { name: 'Ледовый караван: полёт' })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Гражданские операции', exact: true }).click();
    expect(f.worlds.get(1)!.account!.profile.expeditions!.active[0]).toEqual(flight);
    await page.screenshot({ path: `.cache/civil-operations-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    f.worlds.get(1)!.account!.nextShiftAt = flight.returnsAt + 600000;
    // Jump only wall time: this test verifies a persisted return on reconnect, not 20 minutes of UI timers.
    await page.clock.setSystemTime(new Date(flight.returnsAt + 1));
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect(panel.getByRole('progressbar')).toHaveCount(0);
    expect(f.worlds.get(1)!.account!.profile.colony.stock.supplies).toBe(1030);
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    expect(f.worlds.get(1)!.account!.profile.colony.stock.supplies).toBe(1030);
    expect(f.writes).toBe(1);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Horizontal command deck, world menu and three-hop fog update without orders at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const f = await fixture(page, baseURL!, { noWebgl: true, owned: [0] });
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
    const map = page.getByRole('group', { name: 'Стратегическая карта галактики' });
    const nav = page.getByRole('navigation', { name: 'Разделы стратегии' });
    const menu = page.getByLabel('Информация о мире', { exact: true });
    await expect(map).toHaveAttribute('data-visible-systems', String(galaxyVisibility([0]).size));
    await expect(page.getByRole('combobox', { name: 'Зеркало мира' })).toHaveCount(0);
    const before = structuredClone(f.worlds.get(1)!.account);
    const navBounds = (await nav.boundingBox())!;
    const resourceBounds = (await page.getByTitle(/^Кредиты ·/).boundingBox())!;
    expect(navBounds.y).toBeGreaterThan(resourceBounds.y);
    expect(navBounds.width).toBeGreaterThan(width > 600 ? 700 : 200);
    const galaxy = await nav.getByRole('button', { name: 'Галактика', exact: true }).boundingBox();
    const colony = await nav.getByRole('button', { name: 'Колония', exact: true }).boundingBox();
    expect(Math.abs(galaxy!.y-colony!.y)).toBeLessThan(2);
    await expect(page.locator('main[data-expanded="true"]')).toBeVisible();
    await menu.click();
    await expect(page.getByRole('combobox', { name: 'Зеркало мира' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await expect(page.getByRole('main', { name: 'Галактический штаб', exact: true }).getByRole('link', { name: 'Мини-игры', exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Зеркало мира' })).toHaveCount(0);
    await menu.click();
    await nav.getByRole('button', { name: 'Галактика', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Зеркало мира' })).toHaveCount(0);
    const distances = new Map([[0,0]]), queue = [0];
    for (let i=0;i<queue.length;i++) {
      const id = queue[i], d = distances.get(id)!;
      if(d===4) continue;
      for(const next of GALAXY_NEIGHBORS[id]) if(!distances.has(next)){distances.set(next,d+1);queue.push(next);}
    }
    const edge = [...distances].find(([,d])=>d===3)![0];
    const hidden = [...distances].find(([,d])=>d===4)![0];
    await selectSystem(page, edge);
    await expect(page.getByRole('heading', {name: GALAXY[edge].name, exact:true})).toBeVisible();
    const catalog = page.locator('details').filter({has: page.locator('input[aria-label="Поиск системы"]')});
    await page.getByRole('searchbox', {name:'Поиск системы'}).fill(GALAXY[hidden].name);
    await expect(catalog.getByRole('button', {name:new RegExp(`^${String(hidden+1).padStart(3,'0')} · `)})).toHaveCount(0);
    const svg = page.getByRole('img', {name:'Резервная схема галактики'});
    await expect(svg.locator('[data-fog-layer]')).toHaveCount(1);
    await expect(svg.locator('[data-galaxy-dust] ellipse')).toHaveCount(22);
    const w = f.worlds.get(1)!;
    w.rows[hidden].owner = f.user;
    await page.getByRole('button', { name:'Обновить галактику', exact:true }).click();
    await expect(map).toHaveAttribute('data-visible-systems',String(galaxyVisibility([0,hidden]).size));
    await selectSystem(page, hidden);
    await expect(page.getByRole('heading',{name:GALAXY[hidden].name,exact:true})).toBeVisible();
    w.rows[0].owner = null;
    w.rows[hidden].owner = null;
    w.rows[15000].owner = f.user;
    await page.getByRole('button', { name:'Обновить галактику', exact:true }).click();
    await expect(map).toHaveAttribute('data-visible-systems', String(galaxyVisibility([15000]).size));
    await page.getByRole('searchbox', {name:'Поиск системы'}).fill(GALAXY[edge].name);
    await expect(catalog.getByRole('button', {name:new RegExp(`^${String(edge+1).padStart(3,'0')} · `)})).toHaveCount(0);
    await page.getByRole('button', {name:'Обзор галактики'}).click();
    await page.screenshot({path:`.cache/fog-command-deck-${width}.png`,fullPage:true});
    await openWorldMenu(page);
    await page.getByRole('combobox', {name:'Зеркало мира'}).selectOption('2');
    await expect(map).toHaveAttribute('data-visible-systems',String(STARTER_IDS.length));
    expect(f.writes).toBe(0);
    expect(f.worlds.get(1)!.account).toEqual(before);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [1440, 390]) {
  test(`Volumetric fog and dust render above, edge-on and inside with round stars at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && /THREE|shader|WebGL|GL_INVALID|VALIDATE_STATUS/i.test(m.text())) errors.push(m.text());
    });
    await page.addInitScript(() => {
      const sources: string[] = [];
      (window as unknown as { galaxyShaderSources: string[] }).galaxyShaderSources = sources;
      const original = WebGL2RenderingContext.prototype.shaderSource;
      WebGL2RenderingContext.prototype.shaderSource = function(shader, source) {
        if (source.includes('noiseAtlas') || source.includes('gl_PointCoord') || source.includes('skyDirection')) sources.push(source);
        return original.call(this, shader, source);
      };
    });
    const f = await fixture(page, baseURL!, { owned: [0, 30, 40] });
    const before = structuredClone(f.worlds.get(1)!.account);
    const canvas = page.getByLabel('Трёхмерная карта спиральной галактики', { exact: true });
    await expect(canvas).toBeVisible();
    const sources = () => page.evaluate(() => (window as unknown as { galaxyShaderSources: string[] }).galaxyShaderSources);
    await expect.poll(async () => (await sources()).some((s) => s.includes('const int STEPS=32'))).toBe(true);
    await expect.poll(async () => (await sources()).some((s) => s.includes('const int STEPS=16'))).toBe(true);
    expect((await sources()).some((s) => s.includes('gl_PointCoord') && /#define USE_MAP\b/.test(s))).toBe(true);
    expect((await sources()).some((s) => s.includes('skyDirection') && s.includes('float star='))).toBe(true);
    await canvas.screenshot({path:`.cache/galaxy-ownership-opening-${width}.png`});
    await page.getByRole('button',{name:'Обзор галактики',exact:true}).click();
    const overview = await canvas.screenshot({path:`.cache/galaxy-volume-above-${width}.png`});
    const bounds = (await canvas.boundingBox())!;
    await page.mouse.move(bounds.x+bounds.width*.5, bounds.y+bounds.height*.5);
    await page.mouse.down();
    await page.mouse.move(bounds.x+bounds.width*.57, bounds.y+bounds.height*.22, {steps:4});
    await page.mouse.up();
    const edge = await canvas.screenshot({path:`.cache/galaxy-volume-edge-${width}.png`});
    expect(overview.equals(edge)).toBe(false);
    await selectSystem(page, 0);
    await expect(page.getByRole('heading',{name:'Сол',exact:true})).toBeVisible();
    for(let i=0;i<5;i++) await page.getByRole('button',{name:'Приблизить карту',exact:true}).click();
    await expect(canvas).toBeVisible();
    await canvas.screenshot({path:`.cache/galaxy-volume-inside-${width}.png`});
    await page.getByRole('button',{name:'2D-схема',exact:true}).click();
    await expect(page.getByRole('img',{name:'Резервная схема галактики'})).toBeVisible();
    await expect(page.locator('[data-fog-layer]')).toHaveCount(1);
    await page.getByRole('button',{name:'Включить 3D',exact:true}).click();
    await expect(canvas).toBeVisible();
    await expect(page.getByRole('heading',{name:'Сол',exact:true})).toBeVisible();
    expect(f.writes).toBe(0);
    expect(f.worlds.get(1)!.account).toEqual(before);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [390,1440]) {
  test(`Hex sector scheme opens over holdings, preserves navigation on refresh and restores home at ${width}px`, async ({page,baseURL}) => {
    test.setTimeout(90000);
    await page.setViewportSize({width,height:1000});
    const errors:string[]=[];
    page.on('pageerror',(error)=>errors.push(error.message));
    const f=await fixture(page,baseURL!,{owned:[15000],noWebgl:true});
    const svg=page.getByRole('img',{name:'Резервная схема галактики'});
    const view=ownershipOverview([15000],15000);
    const box=`${-2600/view.zoom+view.target[0]*14} ${-2600/view.zoom+view.target[2]*14} ${5200/view.zoom} ${5200/view.zoom}`;
    await expect(svg).toHaveAttribute('viewBox',box);
    const hexes=svg.locator('[data-galactic-sector]');
    expect(await hexes.count()).toBeGreaterThan(0);
    expect(await hexes.evaluateAll((nodes)=>nodes.every((node)=>node.tagName==='polygon' && node.getAttribute('points')!.split(' ').length===6 && node.getAttribute('data-galactic-sector')!.startsWith('hex:')))).toBe(true);
    await page.getByRole('button',{name:'Обзор галактики',exact:true}).click();
    await expect(svg).toHaveAttribute('viewBox','-2600 -2600 5200 5200');
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await expect(svg).toHaveAttribute('viewBox','-2600 -2600 5200 5200');
    await page.getByRole('button',{name:'К моим владениям',exact:true}).click();
    await expect(svg).toHaveAttribute('viewBox',box);
    await svg.screenshot({path:`.cache/galaxy-hex-home-${width}.png`});
    expect(f.writes).toBe(0);
    expect(errors).toEqual([]);
  });
}

for (const width of [390,1440]) {
  test(`Navy doctrines, commander talent and real map redeployment at ${width}px`,async({page,baseURL})=>{
    test.setTimeout(120000);
    await page.setViewportSize({width,height:1000});
    const errors:string[]=[];page.on('pageerror',(e)=>errors.push(e.message));
    const p=freshEmpire();for(const k of Object.keys(p.colony.stock))p.colony.stock[k as keyof typeof p.colony.stock]=10000;
    p.fleet=freshFleet();p.fleet.ships.frigate=12;p.fleet.commanders=[{id:1,specialty:'assault',xp:100}];p.fleet.assigned=1;
    p.fleet.plan={ships:{frigate:6,cruiser:0,carrier:0,titan:0},formation:'balanced',home:0};
    const f=await fixture(page,baseURL!,{profile:p,owned:[0,4],noWebgl:width===390});
    await page.getByRole('button',{name:'Флот',exact:true}).click();
    await page.getByRole('button',{name:/Доктрины флота ·/}).click();
    const research=page.getByRole('region',{name:'Доктрины адмиралтейства'});
    await expect(research.locator('[data-navy-research]')).toHaveCount(39);
    await research.locator('[data-navy-research="weapons-1"]').click();
    await research.getByRole('button',{name:'Исследовать доктрину',exact:true}).click();
    await expect.poll(()=>f.worlds.get(1)!.account!.profile.fleet!.research).toEqual(['weapons-1']);
    expect(f.worlds.get(1)!.account!.profile.colony.stock.data).toBe(10000);
    await page.screenshot({path:`.cache/navy-doctrines-${width}.png`,fullPage:true});
    await page.getByRole('button',{name:'⋀ Флотилия',exact:true}).click();
    await page.getByRole('button',{name:/^Артиллерист · 0\/3/}).click();
    await expect.poll(()=>f.worlds.get(1)!.account!.profile.fleet!.commanders[0].talent).toBe('gunnery');
    await page.getByRole('combobox',{name:'Манёвр фазы 1'}).selectOption('evasive');
    await page.getByRole('button',{name:'Сохранить тактические приказы',exact:true}).click();
    await expect.poll(()=>f.worlds.get(1)!.account!.profile.fleet!.tactics?.maneuvers[0]).toBe('evasive');
    await page.getByRole('button',{name:'Управлять на карте ↗',exact:true}).click();
    await selectSystem(page,4);
    page.once('dialog',(d)=>d.dismiss());
    await page.getByRole('button',{name:/Переместить флотилию в выбранную систему/}).click();expect(f.writes).toBe(3);
    // A software-rendered screenshot can outlive the real 12-second voyage. Freeze
    // presentation time before dispatch so this assertion cannot race server settlement.
    await page.clock.pauseAt(new Date((await page.evaluate(()=>Date.now()))+1000));
    page.once('dialog',(d)=>d.accept());
    await page.getByRole('button',{name:/Переместить флотилию в выбранную систему/}).click();
    await expect.poll(()=>f.worlds.get(1)!.account!.profile.fleet!.voyage?.route).toEqual([0,4]);
    await page.clock.runFor(1000);
    if(width===390) await expect(page.locator('[data-player-flotilla]')).toHaveCount(1);
    else await expect(page.getByText('⋀ Флотилия · в пути',{exact:true})).toHaveCount(1);
    await page.screenshot({path:`.cache/navy-route-${width}.png`,fullPage:true});
    const eta=f.worlds.get(1)!.account!.profile.fleet!.voyage!.arrivesAt;
    await page.clock.setSystemTime(eta+1000);
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await expect.poll(()=>f.worlds.get(1)!.account!.profile.fleet!.location).toBe(4);
    expect(f.worlds.get(1)!.account!.profile.fleet!.ships.frigate).toBe(12);
    await page.getByRole('button',{name:'Флот',exact:true}).click();
    await page.screenshot({path:`.cache/navy-bridge-${width}.png`,fullPage:true});
    expect(f.commands.map((c)=>c.op)).toEqual(['navyResearch','commanderTalent','fleetTactics','fleetMove']);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(errors).toEqual([]);
  });
  test(`Tactical 3D protocol playback is read-only with context-loss fallback at ${width}px`,async({page,baseURL})=>{
    test.setTimeout(120000);await page.setViewportSize({width,height:1000});
    const errors:string[]=[];page.on('pageerror',(e)=>errors.push(e.message));page.on('console',(m)=>{if(m.type()==='error'&&/shader|THREE|WebGL|GL_INVALID/i.test(m.text()))errors.push(m.text());});
    const p=freshEmpire();p.fleet=freshFleet();p.fleet.lastBattle=runBattleScenario({attacker:freshLabSide(),defender:freshLabSide(),garrison:2}).record;
    const f=await fixture(page,baseURL!,{profile:p,owned:[0]});const before=structuredClone(f.worlds.get(1)!.account!.profile);
    await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:'⚔ Тактический бой',exact:true}).click();
    const stage=page.getByLabel('Трёхмерный тактический бой флотов',{exact:true});await expect(stage).toBeVisible();
    const replay=page.getByRole('region',{name:'Протокол тактического боя'});
    await replay.getByRole('button',{name:'Раунд 1',exact:true}).click();await expect(page.locator('[data-battle-round]')).toHaveAttribute('data-battle-round','1');
    await page.screenshot({path:`.cache/navy-battle-${width}.png`,fullPage:true});
    await replay.getByRole('button',{name:'Воспроизвести',exact:true}).click();await page.clock.runFor(1600);await replay.getByRole('button',{name:'Пауза',exact:true}).click();
    await stage.locator('canvas').evaluate((el)=>el.dispatchEvent(new Event('webglcontextlost')));
    await expect(page.getByRole('img',{name:'Тактическая схема боя без WebGL'})).toBeVisible();
    await replay.getByRole('button',{name:'Исходные силы',exact:true}).click();
    expect(f.writes).toBe(0);expect(f.worlds.get(1)!.account!.profile).toEqual(before);expect(errors).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
}

test('Admin tactical range runs an isolated editable scenario and exposes the shared 3D protocol',async({page,baseURL})=>{
  test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',(e)=>errors.push(e.message));
  await session(page,baseURL!);
  await page.route('**/rest/v1/profiles*',(r)=>r.fulfill({json:{role:'admin',cmdr_name:'Fixture'}}));
  await page.route('**/api/admin/access',(r)=>r.fulfill({json:{role:'admin',staff:true,allowed:true,userId:'aaaaaaaa-1111-4111-8111-111111111111'}}));
  let calls=0;
  await page.route('**/api/admin/colonial-battle',(r)=>{calls++;return r.fulfill({json:{sandbox:true,...runBattleScenario(r.request().postDataJSON())}});});
  await page.goto('/admin?tab=colonial-battle');
  await expect(page.getByRole('heading',{name:'Тактический полигон',exact:true})).toBeVisible();
  await page.getByRole('spinbutton',{name:'attacker: frigate',exact:true}).fill('18');
  await page.getByRole('combobox',{name:'attacker: фаза 1',exact:true}).selectOption('evasive');
  await page.getByRole('button',{name:'Запустить тестовый бой',exact:true}).click();
  await expect(page.getByRole('region',{name:'Протокол тактического боя'})).toBeVisible();
  await expect(page.getByLabel('Трёхмерный тактический бой флотов',{exact:true})).toBeVisible();
  expect(calls).toBe(1);await page.screenshot({path:'.cache/navy-admin-range.png',fullPage:true});expect(errors).toEqual([]);
});

for(const width of [390,1440]) {
  test(`Animated fleet volleys move within a round, pause exactly and preserve the server record at ${width}px`,async({page,baseURL})=>{
    test.setTimeout(180000);await page.setViewportSize({width,height:1000});await page.emulateMedia({reducedMotion:'no-preference'});
    const errors:string[]=[];page.on('pageerror',(e)=>errors.push(e.message));page.on('console',(m)=>{if(m.type()==='error'&&/THREE|shader|WebGL|GL_INVALID/i.test(m.text()))errors.push(m.text());});
    const p=freshEmpire();p.fleet=freshFleet();p.fleet.lastBattle=runBattleScenario({attacker:freshLabSide(),defender:freshLabSide(),garrison:2}).record;
    const f=await fixture(page,baseURL!,{profile:p,owned:[0]});
    const before=structuredClone(f.worlds.get(1)!.account!.profile);
    await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:'⚔ Тактический бой',exact:true}).click();
    const replay=page.getByRole('region',{name:'Протокол тактического боя'}),stage=page.locator('[data-battle-round]');
    const canvas=page.getByLabel('Трёхмерный тактический бой флотов',{exact:true}).locator('canvas');await expect(canvas).toBeVisible();
    await expect(replay.getByRole('checkbox',{name:'Анимация движения и залпов'})).toBeChecked();
    await page.clock.pauseAt(new Date((await page.evaluate(()=>Date.now()))+1000));
    await replay.getByRole('button',{name:'Воспроизвести',exact:true}).click();
    await page.clock.runFor(950);await expect(stage).toHaveAttribute('data-battle-round','1');await expect(stage).toHaveAttribute('data-battle-phase','fire');
    const first=await canvas.screenshot({path:`.cache/fleet-motion-fire-${width}.png`});
    await page.clock.runFor(280);const second=await canvas.screenshot();expect(first.equals(second)).toBe(false);await expect(stage).toHaveAttribute('data-battle-round','1');
    await replay.getByRole('button',{name:'Пауза',exact:true}).click();await page.clock.runFor(100);
    const paused=await canvas.screenshot();await page.clock.runFor(400);expect(paused.equals(await canvas.screenshot())).toBe(true);
    await replay.getByRole('button',{name:'Воспроизвести',exact:true}).click();await page.clock.runFor(950);await replay.getByRole('button',{name:'Пауза',exact:true}).click();
    await expect(stage).toHaveAttribute('data-battle-phase','impact');await canvas.screenshot({path:`.cache/fleet-motion-impact-${width}.png`});
    await replay.getByRole('button',{name:`Раунд ${p.fleet.lastBattle.frames.length}`,exact:true}).click();
    expect(f.writes).toBe(0);expect(f.worlds.get(1)!.account!.profile).toEqual(before);expect(errors).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
  test(`Detailed flotilla symbol follows the current route segment in ${width===390?'SVG':'3D'} at ${width}px`,async({page,baseURL})=>{
    test.setTimeout(120000);await page.setViewportSize({width,height:1000});await page.emulateMedia({reducedMotion:'reduce'});
    const errors:string[]=[];page.on('pageerror',(e)=>errors.push(e.message));
    const a=0,b=GALAXY_NEIGHBORS[a][0],c=GALAXY_NEIGHBORS[b].find((id)=>id!==a)!;
    const p=freshEmpire();p.fleet=freshFleet();p.fleet.ships.frigate=8;p.fleet.location=a;p.fleet.detachment={...p.fleet.ships};
    const start=Date.now()+30000;p.fleet.voyage={route:[a,b,c],startedAt:start,arrivesAt:start+60000,ships:{...p.fleet.ships}};
    const f=await fixture(page,baseURL!,{profile:p,owned:[a,b,c],noWebgl:width===390});
    const marker=page.locator('[data-fleet-bearing]');
    await page.clock.setSystemTime(start+10000);await page.clock.runFor(1000);await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await expect(marker).toHaveAttribute('data-fleet-bearing',fleetMapPose(p.fleet,start+10000)!.bearing.toFixed(2));
    await page.clock.setSystemTime(start+45000);await page.clock.runFor(1000);await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await expect(marker).toHaveAttribute('data-fleet-bearing',fleetMapPose(p.fleet,start+45000)!.bearing.toFixed(2));
    await page.screenshot({path:`.cache/fleet-map-course-${width}.png`,fullPage:true});
    expect(f.writes).toBe(0);expect(f.worlds.get(1)!.account!.profile.fleet!.ships.frigate).toBe(8);expect(errors).toEqual([]);
  });
}

for(const width of [390,1440]) test(`Reduced-motion fleet replay stays static and advances only server snapshots at ${width}px`,async({page,baseURL})=>{
  test.setTimeout(120000);await page.setViewportSize({width,height:1000});await page.emulateMedia({reducedMotion:'reduce'});
  const p=freshEmpire();p.fleet=freshFleet();p.fleet.lastBattle=runBattleScenario({attacker:freshLabSide(),defender:freshLabSide(),garrison:2}).record;
  const f=await fixture(page,baseURL!,{profile:p,owned:[0]});const before=structuredClone(f.worlds.get(1)!.account!.profile);
  await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:'⚔ Тактический бой',exact:true}).click();
  const replay=page.getByRole('region',{name:'Протокол тактического боя'}),stage=page.locator('[data-battle-round]');
  const canvas=page.getByLabel('Трёхмерный тактический бой флотов',{exact:true}).locator('canvas');await expect(canvas).toBeVisible();
  await expect(replay.getByRole('checkbox',{name:'Анимация движения и залпов'})).not.toBeChecked();
  await page.clock.pauseAt(new Date((await page.evaluate(()=>Date.now()))+1000));
  await replay.getByRole('button',{name:'Воспроизвести',exact:true}).click();await page.clock.runFor(100);
  const still=await canvas.screenshot();await page.clock.runFor(900);expect(still.equals(await canvas.screenshot())).toBe(true);
  await expect(stage).toHaveAttribute('data-battle-phase','complete');await expect(stage).toHaveAttribute('data-battle-round','1');
  await page.clock.runFor(2000);await expect(stage).toHaveAttribute('data-battle-round','2');
  await replay.getByRole('button',{name:'Исходные силы',exact:true}).click();await expect(stage).toHaveAttribute('data-battle-playing','false');
  expect(f.writes).toBe(0);expect(f.worlds.get(1)!.account!.profile).toEqual(before);
});

for(const width of [390,1440]) {
 test(`Research corps builds, unlocks capacity, scouts graph edges and persists map markers at ${width}px`,async({page,baseURL})=>{
  test.setTimeout(180000);await page.setViewportSize({width,height:1000});await page.emulateMedia({reducedMotion:'reduce'});
  const errors:string[]=[];page.on('pageerror',(e)=>errors.push(e.message));
  const p=freshEmpire();p.fleet=freshFleet();p.tech.shipyard=1;p.colony.sites[0]='factory';p.colony.sites[1]='solar';p.colony.levels[1]=5;for(const k in p.colony.stock)p.colony.stock[k as Resource]=10000;
  const f=await fixture(page,baseURL!,{profile:p,owned:[0],noWebgl:width===390});
  await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:'⌕ Исследовательские корабли',exact:true}).click();
  const panel=page.getByRole('region',{name:'Исследовательский корпус'});
  await panel.getByRole('button',{name:'Построить исследовательский корабль',exact:true}).click();await expect(panel.locator('[data-scout-id="1"]')).toContainText('Строится');
  await expect(panel.getByRole('button',{name:'Построить исследовательский корабль',exact:true})).toBeDisabled();
  const tick=f.worlds.get(1)!.account!.nextShiftAt!;
  await page.clock.setSystemTime(tick+600001);await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect(panel.locator('[data-scout-id="1"]')).toContainText('Ожидает приказа');
  await panel.getByRole('button',{name:'Исследовать',exact:true}).click();
  await page.clock.setSystemTime(f.worlds.get(1)!.account!.nextShiftAt!+1);await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect.poll(()=>f.worlds.get(1)!.account!.profile.exploration?.surveyed.length).toBe(1);
  const ship=f.worlds.get(1)!.account!.profile.exploration!.ships[0];expect(GALAXY_NEIGHBORS[0]).toContain(ship.location);
  await panel.screenshot({path:`.cache/scout-command-${width}.png`});
  await panel.getByRole('button',{name:'Отслеживать на карте ↗',exact:true}).click();await expect(page.locator('[data-map-scout="1"]')).toHaveCount(1);
  await page.screenshot({path:`.cache/scout-map-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:/Доктрины флота ·/}).click();
  const tree=page.getByRole('region',{name:'Доктрины адмиралтейства'});await tree.locator('[data-navy-research="exploration-1"]').click();await tree.getByRole('button',{name:'Исследовать доктрину',exact:true}).click();
  await page.getByRole('button',{name:'⌕ Исследовательские корабли',exact:true}).click();await expect(panel.getByRole('button',{name:'Построить исследовательский корабль',exact:true})).toBeEnabled();
  await expect(panel).toContainText('1 / 4');await page.reload();await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:'⌕ Исследовательские корабли',exact:true}).click();
  await expect(panel.locator('[data-scout-id="1"]')).toContainText('Исследует карту');expect(f.commands.map((c)=>c.op)).toEqual(['scoutBuild','scoutOrder','navyResearch']);expect(errors).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
 test(`Pirate territory is red, real fleet combat clears it and relic capture expires with cooldown at ${width}px`,async({page,baseURL})=>{
  test.setTimeout(180000);await page.setViewportSize({width,height:1000});await page.emulateMedia({reducedMotion:'reduce'});
  const {PIRATE_GROUPS,RELIC_IDS,freshExploration}=await import('../../src/lib/colonialExploration');
  const pirate=PIRATE_GROUPS[0].systems[0],base=GALAXY_NEIGHBORS[pirate][0],relic=RELIC_IDS[0],relicBase=GALAXY_NEIGHBORS[relic][0];
  const p=freshEmpire();p.fleet=freshFleet();p.operations={nextId:2,flotillas:[{id:1,name:'Охотники',location:base,ships:{frigate:0,cruiser:0,carrier:0,titan:10},formation:'balanced',commander:null}],active:[],history:[]};p.exploration=freshExploration();for(const k in p.colony.stock)p.colony.stock[k as Resource]=10000;
  const f=await fixture(page,baseURL!,{profile:p,owned:[base,relicBase],noWebgl:width===390});
  await selectSystem(page,pirate);await expect(page.getByText('Пиратская база. Сначала доставьте флотилию в систему. Дальний рейд без поддержки колоний получает штрафы.',{exact:true})).toBeVisible();
  await page.screenshot({path:`.cache/pirate-territory-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:/Лететь:/}).first().click();
  const eta=f.worlds.get(1)!.account!.profile.operations!.flotillas[0].voyage!.arrivesAt;
  await page.clock.setSystemTime(eta+1);await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();await page.getByRole('button',{name:'Атаковать выбранную систему',exact:true}).click();await page.clock.fastForward(20000);
  const result=page.getByRole('dialog',{name:'Итоги боя'});await expect(result).toBeVisible();await result.getByRole('button',{name:/Подтвердить/}).click();
  await expect.poll(()=>f.worlds.get(1)!.account!.profile.exploration?.victories).toBe(1);await expect.poll(()=>f.worlds.get(1)!.rows[pirate].version).toBe(2);
  await page.getByRole('button',{name:'Галактика',exact:true}).click();await selectSystem(page,relic);await page.getByRole('button',{name:'Основать форпост',exact:true}).click();await expect.poll(()=>f.worlds.get(1)!.account!.profile.exploration?.relics).toBe(1);
  const until=f.worlds.get(1)!.rows[relic].shieldUntil;
  await page.clock.setSystemTime(until+600001);await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect.poll(()=>f.worlds.get(1)!.rows[relic].owner).toBe(null);await expect(page.getByRole('button',{name:'Основать форпост',exact:true})).toBeDisabled();await expect(page.getByText(/Реликвия нестабильна/)).toBeVisible();
  expect(f.worlds.get(1)!.rows[relic].shieldUntil).toBe(until+144*600000);expect(f.commands.map((c)=>c.op)).toEqual(['flotillaMove','flotillaBattle','sector']);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}

for(const width of [390,1440])test(`Live operation, authoritative rounds, result confirmation and history replay at ${width}px`,async({page,baseURL})=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:1000});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const p=advancedColony(),enemy=freshEmpire();p.fleet=freshFleet();enemy.fleet=freshFleet();enemy.fleet.ships.frigate=10;enemy.fleet.location=0;
 p.operations={nextId:3,flotillas:[{id:1,name:'Альфа',location:0,ships:{frigate:0,cruiser:8,carrier:0,titan:0},formation:'balanced',commander:null},{id:2,name:'Бета',location:4,ships:{frigate:4,cruiser:0,carrier:0,titan:0},formation:'screen',commander:null}],active:[],history:[]};
 const f=await fixture(page,baseURL!,{profile:p,defender:enemy,owned:[4],noWebgl:width===390});f.worlds.get(1)!.rows[0].owner='enemy';f.worlds.get(1)!.rows[0].garrison=2;await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
 await page.getByRole('button',{name:'Флот',exact:true}).click();const operations=page.getByRole('region',{name:'Управление флотилиями'});await expect(operations.getByRole('heading',{name:'Флотилии · 2/8'})).toBeVisible();
 await expect(operations.getByRole('button',{name:'Атаковать выбранную систему'}).nth(1)).toBeDisabled();await operations.getByRole('button',{name:'Атаковать выбранную систему'}).first().click();
 await expect(page.getByRole('region',{name:'Живой тактический бой'})).toBeVisible();expect(f.worlds.get(1)!.account!.profile.operations!.active[0].record.frames).toHaveLength(0);expect(f.worlds.get(1)!.account!.profile.operations!.history).toHaveLength(0);
 await page.screenshot({path:`.cache/live-combat-${width}.png`,fullPage:true});await page.clock.runFor(4000);await expect.poll(()=>f.worlds.get(1)!.account!.profile.operations!.active[0]?.record.frames.length??99).toBeGreaterThanOrEqual(1);
 await page.clock.fastForward(20000);
 const result=page.getByRole('dialog',{name:'Итоги боя'});await expect(result.getByRole('heading',{name:'Победа',exact:true})).toBeVisible();await expect(result.getByRole('table')).toBeVisible();await page.screenshot({path:`.cache/live-result-${width}.png`,fullPage:true});
 await result.getByRole('button',{name:/Подтвердить/}).click();await expect(result).toHaveCount(0);await expect(page.getByRole('group',{name:'Стратегическая карта галактики'})).toBeVisible();
 const count=f.writes;await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByRole('button',{name:'⚔ Тактический бой',exact:true}).click();await page.getByRole('button',{name:'Повтор боя',exact:true}).click();await expect(page.getByRole('region',{name:'Протокол тактического боя'})).toBeVisible();await page.getByRole('button',{name:'Раунд 1',exact:true}).click();expect(f.writes).toBe(count);expect(f.commands.map(c=>c.op)).toEqual(['flotillaBattle']);expect(errors).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Flotilla creation, physical travel and permanent colony links on the compact map',async({page,baseURL})=>{
 test.setTimeout(120000);await page.setViewportSize({width:390,height:1000});const p=advancedColony();p.fleet=freshFleet();p.fleet.location=4;p.fleet.ships.frigate=10;
 const f=await fixture(page,baseURL!,{profile:p,owned:[4,GALAXY_NEIGHBORS[4].find(n=>n!==0)!],noWebgl:true});await page.getByRole('button',{name:'Флот',exact:true}).click();await page.getByText('Сформировать новую флотилию из резерва',{exact:true}).click();
 await page.getByRole('spinbutton',{name:'В новую флотилию: Фрегат «Страж»'}).fill('6');await page.getByRole('button',{name:'Сформировать на базе',exact:true}).click();await expect.poll(()=>f.worlds.get(1)!.account!.profile.operations?.flotillas.length).toBe(1);expect(f.worlds.get(1)!.account!.profile.fleet!.ships.frigate).toBe(4);
 await page.getByRole('button',{name:/Лететь: Сол/}).click();await expect.poll(()=>f.worlds.get(1)!.account!.profile.operations!.flotillas[0].voyage?.route).toEqual([4,0]);const eta=f.worlds.get(1)!.account!.profile.operations!.flotillas[0].voyage!.arrivesAt;
 await expect(page.getByRole('button',{name:'Атаковать выбранную систему'})).toBeDisabled();await page.clock.setSystemTime(eta+1);await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();await page.getByRole('button',{name:'На карте',exact:true}).first().click();
 const links=page.locator('[data-colony-links="always"]');await expect(links).toHaveAttribute('d',/M/);await page.getByRole('button',{name:'Пути',exact:true}).click();await expect(links).toHaveAttribute('d',/M/);expect(f.commands.map(c=>c.op)).toEqual(['flotillaCreate','flotillaMove']);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Destroyed flotilla result focuses the battle system, not another fleet; active battle has a map animation',async({page,baseURL})=>{
 test.setTimeout(120000);await page.setViewportSize({width:390,height:1000});const p=advancedColony(),enemy=freshEmpire();p.fleet=freshFleet();enemy.fleet=freshFleet();enemy.fleet.ships.titan=100;enemy.fleet.location=0;
 p.operations={nextId:3,flotillas:[{id:1,name:'Погибшая',location:0,ships:{frigate:1,cruiser:0,carrier:0,titan:0},formation:'balanced',commander:null},{id:2,name:'Живая',location:4,ships:{frigate:10,cruiser:0,carrier:0,titan:0},formation:'balanced',commander:null}],active:[],history:[]};
 const rows=makeRows();rows[0].owner='enemy';rows[4].owner='fixture';const at=Date.now(),started=startCombat(p,enemy,rows,'fixture',1,0,at,'visual-defeat'),ended=advanceCombat(started.profile,started.defender,started.state,rows,'fixture',at+2800);
 const f=await fixture(page,baseURL!,{profile:ended.profile,owned:[4],noWebgl:true});const result=page.getByRole('dialog',{name:'Итоги боя'});await expect(result.getByRole('heading',{name:'Поражение',exact:true})).toBeVisible();await result.getByRole('button',{name:/Подтвердить/}).click();await expect(page.getByRole('group',{name:'Стратегическая карта галактики'})).toHaveAttribute('data-map-focus','0');await expect(page.locator('[data-flotilla="1"]')).toHaveCount(0);await expect(page.locator('[data-flotilla="2"]')).toHaveCount(1);expect(f.writes).toBe(0);
 // A separately active, not precomputed operation is represented by an animated map badge.
 f.worlds.get(1)!.account!.profile=started.profile;f.worlds.get(1)!.account!.version++;await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();await expect(page.getByLabel('Бой в системе',{exact:true})).toHaveCount(1);await expect(page.getByLabel('Бой в системе',{exact:true}).locator('circle')).toHaveCSS('animation-name',/combatPulse/);
});


function politicalFixture() {
  const p = freshEmpire();
  p.xp = 100000;
  p.expansionPaused = true;
  for (const [k, t] of Object.entries(TECH)) p.tech[k as keyof typeof TECH] = t.max;
  p.skills = Object.fromEntries(Object.entries(EMPIRE_SKILLS).map(([k, s]) => [k, s.max]));
  for (const k of Object.keys(p.colony.stock) as Resource[]) p.colony.stock[k] = 3000000;
  return p;
}
for (const width of [390, 1440])
  test(`Sovereign state: founding, heraldry, reforms and parliament at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    const f = await fixture(page, baseURL!, {
      profile: politicalFixture(),
      owned: Array.from({ length: 400 }, (_, i) => i),
      noWebgl: true,
    });
    await expect(page.getByRole('group', { name: 'Стратегическая карта галактики' })).toBeVisible();
    await expect(page.locator('[data-map-capital]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Держава', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'От колоний — к державе' })).toBeVisible();
    await page.getByLabel('Название державы').fill('Союз Ориона');
    await page.getByLabel('Девиз', { exact: true }).fill('Вместе среди звёзд');
    await page.getByLabel('Цвет территории', { exact: true }).fill('#5699dd');
    await page.getByRole('combobox', { name: 'Эмблема', exact: true }).selectOption('crown');
    await page.getByRole('button', { name: 'Учредить державу', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Союз Ориона', exact: true })).toBeVisible();
    await page.getByRole('button', {name:'Совет и бюджет',exact:true}).click();
    await expect(page.getByRole('heading', { name: 'Палата ста делегатов' })).toBeVisible();
    await page.getByRole('button', { name: 'Дерево реформ · 420', exact: true }).click();
    await expect(page.getByLabel('Список политических реформ')).toBeVisible({ timeout: 30000 });
    await page.getByRole('button', { name: 'Принять реформу', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Реформа принята', exact: true })).toBeDisabled();
    await expect(page.getByText('1/420', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Совет и бюджет', exact: true }).click();
    await page.getByRole('button', { name: 'Символы державы', exact: true }).click();
    await page.getByLabel('Название державы').fill('Федерация Ориона');
    await page.getByLabel('Цвет территории', { exact: true }).fill('#8ec78a');
    await page.getByRole('button', { name: 'Сохранить символы', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Федерация Ориона', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Галактика', exact: true }).click();
    await expect(page.locator('svg[aria-label="Герб: Федерация Ориона"]').first()).toBeVisible();
    await expect(page.locator('[data-map-capital="0"]')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    ).toBeTruthy();
    expect(f.commands.filter((c) => c.op === 'realmFound')).toHaveLength(1);
    expect(f.commands.filter((c) => c.op === 'politicalLearn')).toHaveLength(1);
    await page.screenshot({ path: `.cache/politics-map-${width}.png` });
  });
test('Sovereign state: real 3D branching tree and keyboard selection', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  const p = politicalFixture(),
    r = makeRows();
  for (let i = 0; i < 400; i++) r[i].owner = 'fixture';
  const identity = {
    name: 'Конвент колоний',
    motto: 'Общий путь',
    color: '#85bbcc',
    crest: {
      shape: 'shield' as const,
      division: 'cross' as const,
      symbol: 'star' as const,
      accent: '#dec591',
    },
  };
  const founded = applyEmpire(
    p,
    { op: 'realmFound', identity, capital: 0, constitution: 'federation' },
    { user: 'fixture', sectors: r, now: Date.now() },
  ).profile;
  await fixture(page, baseURL!, {
    profile: founded,
    owned: Array.from({ length: 400 }, (_, i) => i),
    realClock: true,
  });
  await expect(page.getByRole('img', { name: 'Герб: Конвент колоний', exact: true }).first()).toBeVisible();
  await page.screenshot({ path: '.cache/politics-map-3d.png' });
  await page.getByRole('button', { name: 'Держава', exact: true }).click();
  await page.getByRole('button', { name: 'Дерево реформ · 420', exact: true }).click();
  await expect(page.locator('[data-politics-scene] canvas')).toBeVisible({ timeout: 45000 });
  await page
    .getByLabel('Выбрать политическую реформу', { exact: true })
    .selectOption('science-1-1');
  await expect(
    page.getByRole('heading', { name: 'Академический совет: учредительная хартия', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Принять реформу', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Реформа принята', exact: true })).toBeDisabled();
  await page.locator('[data-politics-scene]').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-politics-scene] [data-parliament-section="constitution"]')).toBeVisible({
    timeout: 20000,
  });
  await page.screenshot({ path: '.cache/politics-tree-3d.png' });
  await page.getByRole('button', {name:'◆ Мегастроительство', exact:true}).click();
  await page.getByLabel('Выбрать политическую реформу', {exact:true}).selectOption('logistics-1-1');
  await expect(page.locator('[data-reform-mega-detail]')).toContainText('Государственный склад');
  await page.locator('[data-politics-scene]').evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.screenshot({path:'.cache/reform-graphics-3d.png'});
  await page.getByRole('button', {name:'К выбранной реформе', exact:true}).click();
  await page.screenshot({path:'.cache/reform-graphics-3d-focus.png'});
  await page.getByRole('button', {name:'Обзор дерева', exact:true}).click();
  await page.getByRole('button', {name:'◆ Мегастроительство', exact:true}).click();
  await page
    .locator('[data-politics-scene] canvas')
    .evaluate((c) =>
      (c as HTMLCanvasElement)
        .getContext('webgl2')
        ?.getExtension('WEBGL_lose_context')
        ?.loseContext(),
    );
  await expect(page.getByLabel('Список политических реформ')).toBeVisible();
});
test('Sovereign state: locked founding shows exact unfulfilled prerequisites without a write', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!, { owned: [0] });
  await page.getByRole('button', { name: 'Держава', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Учредить державу', exact: true })).toBeDisabled();
  await expect(page.getByText('1 / 200', { exact: true })).toBeVisible();
  expect(f.commands).toHaveLength(0);
});


for (const width of [390,1440]) test(`Sovereign megaconstructions: build, 50-skill tree, bank and private map icon at ${width}px`,async({page,baseURL})=>{
 test.setTimeout(120000);await page.setViewportSize({width,height:1000});
 const {POLITICAL_NODES}=await import('../../src/lib/colonialPoliticsCatalog');
 const p=politicalFixture(),r=makeRows(),id=GALAXY.find(s=>!s.special)!.id;
 for(let i=0;i<400;i++)r[i]={...r[i],owner:'fixture',garrison:5,development:3};
 const founded=applyEmpire(p,{op:'realmFound',capital:id,constitution:'republic',identity:{name:'Звёздная республика',motto:'',color:'#8db8cc',crest:{shape:'shield',division:'cross',symbol:'star',accent:'#dec591'}}},{user:'fixture',sectors:r,now:Date.now()}).profile;
 founded.politics!.learned=POLITICAL_NODES.map(n=>n.id);founded.outposts={[id]:{extraction:3,logistics:3,science:3,bastion:3}};
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const f=await fixture(page,baseURL!,{profile:founded,owned:Array.from({length:400},(_,i)=>i),noWebgl:width===390});
 for(let i=0;i<400;i++){f.worlds.get(1)!.rows[i].development=3;f.worlds.get(1)!.rows[i].garrison=5;}
 await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
 await page.getByRole('button',{name:'Колонии',exact:true}).click();
 const panel=page.getByRole('region',{name:'Государственные мегаконструкции'});await expect(panel).toBeVisible();
 const bank=panel.locator('article').filter({has:page.getByRole('heading',{name:'Государственный банк',exact:true})});
 await expect(bank.getByRole('button',{name:'Преобразовать колонию'})).toBeEnabled();await bank.getByRole('button',{name:'Преобразовать колонию'}).click();
 await expect.poll(()=>f.worlds.get(1)!.account!.profile.megaprojects?.sites[id]?.type).toBe('bank');
 await expect(panel).toContainText('Стройка 0 / 8');
 await page.getByRole('button',{name:'Галактика',exact:true}).click();
 await expect(page.locator(`[data-map-mega="${id}"]`)).toBeVisible({timeout:45000});
 if(width===1440){await expect(page.locator('[data-map-mega] svg').first()).toBeVisible();await expect(page.getByRole('group',{name:'Стратегическая карта галактики'}).locator('canvas')).toBeVisible();}
 await page.screenshot({path:`.cache/state-mega-map-${width}.png`});
 f.worlds.get(1)!.account!.nextShiftAt=await page.evaluate(()=>Date.now())-7*SHIFT_MS;
 await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
 await expect.poll(()=>f.worlds.get(1)!.account!.profile.megaprojects!.sites[id].ready).toBe(true);
 await page.getByRole('button',{name:'Колонии',exact:true}).click();
 await expect(panel.locator('[data-mega-skill]')).toHaveCount(50);
 await expect(panel.locator('[data-mega-skill="bank-output-2"]')).toBeDisabled();
 await panel.locator('[data-mega-skill="bank-output-1"]').click();
 await expect.poll(()=>f.worlds.get(1)!.account!.profile.megaprojects!.sites[id].learned).toEqual(['bank-output-1']);
 await expect(panel.locator('[data-mega-skill="bank-capacity-1"]')).toBeEnabled();
 await panel.getByLabel('Сумма',{exact:true}).fill('10000');
 await panel.getByRole('button',{name:'Внести кредитный вклад',exact:true}).click();
 await expect.poll(()=>f.worlds.get(1)!.account!.profile.megaprojects!.sites[id].principal).toBe(10000);
 await expect(panel.getByRole('button',{name:'Вернуть капитал',exact:true})).toBeDisabled();
 await panel.screenshot({path:`.cache/state-mega-bank-${width}.png`});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.commands.filter(c=>c.op==='megaBuild')).toHaveLength(1);expect(f.commands.filter(c=>c.op==='megaLearn')).toHaveLength(1);
 await page.reload();await page.getByRole('button',{name:'Колонии',exact:true}).click();await expect(panel).toContainText('Капитал: 10');
 await page.getByRole('button',{name:'Галактика',exact:true}).click();
 await expect(page.getByText('Преобразована',{exact:true})).toBeVisible();
 f.worlds.get(1)!.rows[id].owner='enemy';await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
 await expect(page.locator(`[data-map-mega="${id}"]`)).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('Sovereign megaconstructions remain completely absent before founding a state',async({page,baseURL})=>{
 await fixture(page,baseURL!,{profile:politicalFixture(),owned:Array.from({length:400},(_,i)=>i),noWebgl:true});
 await page.getByRole('button',{name:'Колонии',exact:true}).click();
 await expect(page.getByRole('region',{name:'Государственные мегаконструкции'})).toHaveCount(0);
 await expect(page.getByText('Мегаконструкции',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Галактика',exact:true}).click();await expect(page.locator('[data-map-mega]')).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`Development threads never cross and keep their routes on branch filters at ${width}px`, async ({page,baseURL}) => {
    test.setTimeout(120000);
    await page.setViewportSize({width,height:1000});
    const errors: string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    const p=freshEmpire(4000), before=structuredClone(p);
    const f=await fixture(page,baseURL!,{profile:p,noWebgl:true});
    await page.getByRole('button',{name:'Технологии',exact:true}).click();
    for(const [title,count,nodes] of [['Дерево технологий',46,Object.keys(TECH).length],['Навыки координатора',32,Object.keys(EMPIRE_SKILLS).length]] as const){
      const tree=page.getByRole('region',{name:title,exact:true});
      const diagram=tree.getByRole('group',{name:'Связи и ранги развития',exact:true});
      await expect(diagram.locator('path[data-tree-dependency]')).toHaveCount(count);
      await expect(diagram.locator('[data-tree-path]')).toHaveCount(nodes);
      const paths=await diagram.locator('path[data-tree-dependency]').evaluateAll(elements=>elements.map(el=>({id:el.getAttribute('data-tree-dependency'),d:el.getAttribute('d')!})));
      const geometry=paths.map(r=>({...r,points:[...r.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m=>({x:Number(m[1]),y:Number(m[2])}))}));
      type Point={x:number;y:number};
      const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      const distance=(p:Point,a:Point,b:Point)=>{
        const dx=b.x-a.x,dy=b.y-a.y,n=dx*dx+dy*dy;
        const t=n?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/n)):0;
        return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
      };
      for(let i=0;i<geometry.length;i++)for(let j=i+1;j<geometry.length;j++){
        const first=geometry[i],second=geometry[j];
        for(let a=1;a<first.points.length;a++)for(let b=1;b<second.points.length;b++){
          const p=first.points[a-1],q=first.points[a],r=second.points[b-1],s=second.points[b];
          const crossing=cross(p,q,r)*cross(p,q,s)<0&&cross(r,s,p)*cross(r,s,q)<0;
          const gap=crossing?0:Math.min(distance(p,r,s),distance(q,r,s),distance(r,p,q),distance(s,p,q));
          expect(gap,`${first.id} vs ${second.id}`).toBeGreaterThanOrEqual(8.99);
        }
      }
      await tree.getByRole('button',{name:'Колониальная сеть',exact:true}).click();
      const filtered=await diagram.locator('path[data-tree-dependency]').evaluateAll(elements=>elements.map(el=>({id:el.getAttribute('data-tree-dependency'),d:el.getAttribute('d')!})));
      expect(filtered.length).toBeGreaterThan(0);
      for(const path of filtered)expect(paths.find(p=>p.id===path.id)?.d).toBe(path.d);
      await tree.getByRole('button',{name:'Все ветви',exact:true}).click();
      await expect(diagram.locator('path[data-tree-dependency]')).toHaveCount(count);
      await tree.getByRole('region',{name:'Карта развития: прокрутка при увеличении',exact:true}).screenshot({path:`.cache/uncrossed-${title==='Дерево технологий'?'research':'skills'}-${width}.png`});
      if(title==='Дерево технологий')await page.getByRole('group',{name:'Вид развития'}).getByRole('button',{name:/^Навыки координатора/}).click();
    }
    expect(f.writes).toBe(0);
    expect(f.worlds.get(1)!.account!.profile).toEqual(before);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`Capital marker floats above its system in ${width === 390 ? '2D' : 'real 3D'} and disappears on occupation`, async ({page,baseURL}) => {
    test.setTimeout(120000);
    await page.setViewportSize({width,height:1000});
    const p=politicalFixture(),r=makeRows();
    for(let i=0;i<400;i++)r[i].owner='fixture';
    const identity={name:'Держава столицы',motto:'',color:'#8db8cc',crest:{shape:'shield' as const,division:'cross' as const,symbol:'star' as const,accent:'#dec591'}};
    const founded=applyEmpire(p,{op:'realmFound',identity,capital:0,constitution:'republic'},{user:'fixture',sectors:r,now:Date.now()}).profile;
    const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    const f=await fixture(page,baseURL!,{profile:founded,owned:Array.from({length:400},(_,i)=>i),noWebgl:width===390});
    const marker=page.locator('[data-map-capital="0"]');
    await expect(marker).toBeVisible({timeout:45000});
    await expect(page.locator('[data-map-capital]')).toHaveCount(1);
    await expect(marker.getByRole('img',{name:'Столица: Сол · Держава столицы',exact:true})).toBeVisible();
    if(width===1440)await expect(page.getByRole('group',{name:'Стратегическая карта галактики'}).locator('canvas')).toBeVisible();
    await page.getByRole('button',{name:'Имена',exact:true}).click();
    await expect(marker).toBeVisible();
    await marker.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
    await expect(marker).toBeInViewport();
    await page.screenshot({path:`.cache/capital-marker-${width}.png`});
    await page.reload();await expect(marker).toBeVisible();
    f.worlds.get(1)!.rows[0].owner='enemy';
    await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
    await expect(page.locator('[data-map-capital]')).toHaveCount(0);
    expect(f.writes).toBe(0);expect(errors).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
}

for (const width of [390, 1440]) {
  test(`Reform graphics: badges, mega contribution and exact unlock progress at ${width}px`, async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await page.setViewportSize({width, height:1000});
    const p = politicalFixture(), r = makeRows();
    for (let i = 0; i < 400; i++) r[i].owner = 'fixture';
    const founded = applyEmpire(p, {op:'realmFound', capital:0, constitution:'republic',
      identity:{name:'Конвент реформ', motto:'', color:'#8db8cc', crest:{shape:'shield', division:'cross', symbol:'star', accent:'#dec591'}}
    }, {user:'fixture', sectors:r, now:Date.now()}).profile;
    founded.politics!.learned = POLITICAL_NODES.filter(n =>
      (n.branch === 'logistics' || n.branch === 'constitution') && n.program === 0).map(n => n.id);
    const f = await fixture(page, baseURL!, {profile:founded, owned:Array.from({length:400},(_,i)=>i), noWebgl:true});
    const errors:string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.getByRole('button',{name:'Держава',exact:true}).click();
    await page.getByRole('button',{name:'Дерево реформ · 420',exact:true}).click();
    const list = page.getByLabel('Список политических реформ');
    await expect(list).toBeVisible();
    await expect(list.locator('[data-reform-node]')).toHaveCount(420);
    await expect(list.locator('[data-reform-node="constitution-1-1"]')).toHaveAttribute('data-state','learned');
    await expect(list.locator('[data-reform-node="constitution-2-1"]')).toHaveAttribute('data-state','available');
    await expect(list.locator('[data-reform-node="constitution-2-2"]')).toHaveAttribute('data-state','locked');
    await expect(list.locator('[data-mega-reform="true"]')).toHaveCount(210);
    await page.getByRole('button',{name:'◆ Мегастроительство',exact:true}).click();
    await expect(list.locator('[data-reform-node]')).toHaveCount(210);
    await list.locator('[data-reform-node="logistics-1-1"]').click();
    await expect(page.locator('[data-reform-mega-detail]')).toContainText('Ветка: 5/5 · Всего: 10/10');
    await expect(page.locator('[data-reform-mega-detail]')).toContainText('Ветка: 5/15 · Всего: 10/80');
    await page.getByText('◆ Мегастроительство · условия открытия 8 типов', {exact:true}).click();
    await expect(page.locator('[data-mega-unlock="warehouse"]')).toHaveAttribute('data-ready','true');
    await expect(page.locator('[data-mega-unlock="bank"]')).toHaveAttribute('data-ready','false');
    await page.getByLabel('Поиск реформ',{exact:true}).fill('нет такой реформы');
    await expect(list.locator('[data-reform-node]')).toHaveCount(0);
    await expect(page.getByRole('status').filter({hasText:'По этим фильтрам реформ нет'})).toBeVisible();
    await page.getByLabel('Поиск реформ',{exact:true}).fill('');
    await page.getByText('◆ Мегастроительство · условия открытия 8 типов', {exact:true}).click();
    await list.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.screenshot({path:`.cache/reform-graphics-${width}.png`});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
    expect(f.commands).toHaveLength(0);
    expect(f.writes).toBe(0);
    expect(errors).toEqual([]);
  });
}


for (const width of [390,1440]) test(`Research complex and territorial reform capacity at ${width}px`, async ({page,baseURL}) => {
  test.setTimeout(180000); await page.setViewportSize({width,height:1000});
  const p=politicalFixture(), r=makeRows(), id=GALAXY.find(s=>!s.special)!.id;
  for(let i=0;i<400;i++)r[i]={...r[i],owner:'fixture',garrison:5,development:3};
  const founded=applyEmpire(p,{op:'realmFound',capital:id,constitution:'republic',identity:{name:'Научная держава',motto:'',color:'#8db8cc',crest:{shape:'shield',division:'cross',symbol:'star',accent:'#dec591'}}},{user:'fixture',sectors:r,now:Date.now()}).profile;
  const science=POLITICAL_NODES.filter(n=>n.branch==='science').slice(0,20), other=POLITICAL_NODES.filter(n=>n.branch!=='science').slice(0,100);
  founded.politics!.learned=[...science,...other].map(n=>n.id);
  founded.outposts={[id]:{extraction:3,logistics:3,science:3,bastion:3}};
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const f=await fixture(page,baseURL!,{profile:founded,owned:Array.from({length:400},(_,i)=>i),noWebgl:width===390});
  for(let i=0;i<400;i++){f.worlds.get(1)!.rows[i].development=3;f.worlds.get(1)!.rows[i].garrison=5;}
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await page.getByRole('button',{name:'Держава',exact:true}).click();
  await expect(page.locator('[data-political-capacity]')).toHaveText('400/2190');
  await page.locator('[data-capacity-guide] summary').click();
  await expect(page.locator('[data-capacity-guide]')).toContainText('700% × 0');
  for(let i=400;i<450;i++) f.worlds.get(1)!.rows[i].owner=f.worlds.get(1)!.rows[0].owner;
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect(page.locator('[data-political-capacity]')).toHaveText('450/2540');
  for(let i=400;i<450;i++) f.worlds.get(1)!.rows[i].owner=null;
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect(page.locator('[data-political-capacity]')).toHaveText('400/2190');
  await page.getByRole('button',{name:'Реформы: Государственное устройство',exact:true}).click();
  await expect(page.locator('[data-capacity-reform]')).toContainText('+20%');
  await page.getByRole('combobox',{name:'Направление',exact:true}).selectOption('science');
  if(width===390) await page.locator('[data-reform-node="science-1-1"]').click();
  else await page.getByLabel('Выбрать политическую реформу',{exact:true}).selectOption('science-1-1');
  await expect(page.locator('[data-reform-limits]')).toContainText('усилены ×10');
  await expect(page.locator('[data-reform-limits]')).toContainText('≤95%');
  await expect(page.getByRole('button',{name:'Реформа принята',exact:true})).toBeDisabled();
  await expect(page.getByText('Прямой эффект: +2%. Содержание растёт с каждой принятой реформой.', {exact:true})).toBeVisible();
  await expect(page.locator('[data-reform-mega-detail]')).toContainText('Исследовательский комплекс');
  await expect(page.locator('[data-reform-mega-detail]')).toContainText('Ветка: 20/20 · Всего: 120/120');
  await expect(page.locator('[data-reform-mega-detail]')).toContainText('Исследовательский допуск открыт');
  await page.screenshot({path:`.cache/research-reform-${width}.png`});
  expect(f.commands).toHaveLength(0);expect(f.writes).toBe(0);
  await page.getByRole('button',{name:'Колонии',exact:true}).click();
  const panel=page.getByRole('region',{name:'Государственные мегаконструкции'});
  const card=panel.locator('article').filter({has:page.getByRole('heading',{name:'Исследовательский комплекс',exact:true})});
  await expect(card.getByRole('button',{name:'Преобразовать колонию',exact:true})).toBeEnabled();
  await card.getByRole('button',{name:'Преобразовать колонию',exact:true}).click();
  await expect(panel).toContainText('Стройка 0 / 12');
  await page.getByRole('button',{name:'Галактика',exact:true}).click();
  await expect(page.locator(`[data-map-mega="${id}"]`)).toBeVisible({timeout:45000});
  if(width===1440) await expect(page.getByRole('group',{name:'Стратегическая карта галактики'}).locator('canvas')).toBeVisible();
  f.worlds.get(1)!.account!.nextShiftAt=await page.evaluate(()=>Date.now())-11*SHIFT_MS;
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect.poll(()=>f.worlds.get(1)!.account!.profile.megaprojects!.sites[id].ready).toBe(true);
  await page.getByRole('button',{name:'Колонии',exact:true}).click();
  await expect(panel.locator('[data-mega-skill]')).toHaveCount(50);
  await expect(panel.locator('[data-research-experiment]')).toContainText('Оплачено этапов: 0/4');
  expect(await panel.locator('h4').evaluateAll(headers=>headers.every(h=>h.scrollWidth<=h.clientWidth+1))).toBe(true);
  f.worlds.get(1)!.account!.nextShiftAt=await page.evaluate(()=>Date.now());
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect(panel.locator('[data-research-experiment]')).toContainText('Оплачено этапов: 1/4');
  await panel.locator('[data-mega-skill="research-output-1"]').click();
  await expect.poll(()=>f.worlds.get(1)!.account!.profile.megaprojects!.sites[id].learned).toEqual(['research-output-1']);
  f.worlds.get(1)!.account!.nextShiftAt=await page.evaluate(()=>Date.now())-2*SHIFT_MS;
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect(panel.locator('[data-research-experiment]')).toContainText('Оплачено этапов: 0/4');
  await expect.poll(()=>f.worlds.get(1)!.account!.profile.megaprojects!.log.some(e=>e.text.includes('опубликована серия'))).toBe(true);
  await panel.locator('[data-research-experiment]').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.screenshot({path:`.cache/research-complex-${width}.png`});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.reload();await page.getByRole('button',{name:'Колонии',exact:true}).click();
  await expect(panel.locator('[data-research-experiment]')).toContainText('Оплачено этапов: 0/4');
  expect(f.commands.map(c=>c.op)).toEqual(['megaBuild','megaLearn']);
  expect(errors).toEqual([]);
});

for (const width of [390, 1440])
  test(`Dyson realm: research breakdown, paid publication and real accrual at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    const p = politicalFixture();
    p.colony = advancedColony().colony;
    for (const k of Object.keys(p.colony.stock) as Resource[]) p.colony.stock[k] = 3000000;
    const r = makeRows(),
      id = GALAXY.find((s) => !s.special)!.id;
    for (let i = 0; i < 400; i++) r[i] = { ...r[i], owner: 'fixture', garrison: 5, development: 3 };
    let founded = applyEmpire(
      p,
      {
        op: 'realmFound',
        capital: id,
        constitution: 'republic',
        identity: {
          name: 'Научная сфера',
          motto: '',
          color: '#8db8cc',
          crest: {
            shape: 'shield',
            division: 'cross',
            symbol: 'star',
            accent: '#dec591',
          },
        },
      },
      { user: 'fixture', sectors: r, now: Date.now() },
    ).profile;
    founded.politics!.learned = POLITICAL_NODES.map((n) => n.id);
    founded.outposts = {
      [id]: { extraction: 3, logistics: 3, science: 3, bastion: 3 },
      [id + 1]: { science: 3 },
    };
    founded = applyEmpire(
      founded,
      { op: 'megaBuild', sector: id, kind: 'research' },
      { user: 'fixture', sectors: r, now: Date.now() },
    ).profile;
    Object.assign(founded.megaprojects!.sites[id], {
      ready: true,
      progress: 12,
      researchProgress: 3,
      lastStatus: 'operational',
    });
    founded.tech.administration = 0;
    founded.colony.dyson = { stage: 5, invested: {} };
    for (const k of Object.keys(founded.colony.stock) as Resource[])
      founded.colony.stock[k] = 10000;
    while (nextEvent(founded.colony).title !== 'Спокойный сектор') founded.colony.seed++;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const f = await fixture(page, baseURL!, {
      profile: founded,
      owned: Array.from({ length: 400 }, (_, i) => i),
      noWebgl: true,
    });
    await page.getByRole('button', { name: 'Сфера Дайсона', exact: true }).click();
    const breakdown = page.getByRole('region', {
      name: 'Ресурсный бонус Дайсона',
      exact: true,
    });
    await expect(breakdown).toContainText('домашние здания +150');
    await expect(breakdown).toContainText('мегаконструкции +32 500');
    await expect(breakdown.getByText(/прямая прибавка Дайсона/)).toBeVisible();
    await breakdown.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.screenshot({ path: `.cache/dyson-realm-${width}.png` });
    const world = f.worlds.get(1)!;
    const forecast = empireProduction(
      world.account!.profile,
      world.rows.filter((s) => s.owner === f.user),
      { rows: world.rows, user: f.user },
    );
    const before = world.account!.profile.colony.stock.data;
    world.account!.nextShiftAt = await page.evaluate(() => Date.now());
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await expect
      .poll(() => world.account!.profile.colony.stock.data - before)
      .toBe(forecast.net.data);
    expect(world.account!.profile.megaprojects!.sites[id].researchProgress).toBe(0);
    await expect(breakdown).toContainText('мегаконструкции +2 500');
    const credited = world.account!.profile.colony.stock.data;
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    expect(world.account!.profile.colony.stock.data).toBe(credited);
    await page.getByRole('button', { name: 'Колонии', exact: true }).click();
    await expect(page.locator('[data-research-experiment]')).toContainText('33 000 исследований');
    await expect(page.locator('[data-research-dyson]')).toContainText('+1000% уже включён');
    await page.reload();
    await page.getByRole('button', { name: 'Сфера Дайсона', exact: true }).click();
    await expect(breakdown).toContainText('+1000%');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    expect(f.writes).toBe(0);
    expect(errors).toEqual([]);
  });

for (const width of [390, 1440])
  test(`Realm command centre and SBS: real statistics, navigation and read-only data at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    const p = politicalFixture(),
      r = makeRows();
    for (let i = 0; i < 400; i++) r[i] = { ...r[i], owner: 'fixture', garrison: 3, development: 2 };
    const founded = applyEmpire(
      p,
      {
        op: 'realmFound',
        capital: 0,
        constitution: 'republic',
        identity: {
          name: 'Союз рассвета',
          motto: 'Сила в согласии',
          color: '#8dc7b2',
          crest: { shape: 'shield', division: 'chevron', symbol: 'star', accent: '#dec591' },
        },
      },
      { user: 'fixture', sectors: r, now: Date.now() },
    ).profile;
    founded.outposts = { 0: { science: 3 }, 1: { bastion: 2 } };
    founded.politics!.unrest = 45;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const f = await fixture(page, baseURL!, {
      profile: founded,
      owned: Array.from({ length: 400 }, (_, i) => i),
      noWebgl: true,
    });
    for (let i = 0; i < 400; i++) {
      f.worlds.get(1)!.rows[i].garrison = 3;
      f.worlds.get(1)!.rows[i].development = (i % 3) + 1;
    }
    f.worlds.get(1)!.rows[0].garrison = 1;
    await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
    await page.getByRole('button', { name: 'Держава', exact: true }).click();
    const overview = page.getByRole('region', { name: 'Обзор державы', exact: true });
    await expect(overview).toBeVisible();
    await expect(overview).toContainText('400');
    await expect(overview).toContainText('440');
    await expect(overview).toContainText('Высокое недовольство');
    await overview.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await page.screenshot({ path: `.cache/realm-overview-${width}.png`, fullPage: true });
    await overview.getByRole('button', { name: 'Управлять бюджетом' }).click();
    await expect(page.getByRole('heading', { name: 'Палата ста делегатов' })).toBeVisible();
    await page.getByRole('button', { name: 'СБС', exact: true }).click();
    const sbs = page.getByRole('region', { name: 'Служба безопасности и статистики', exact: true });
    await expect(sbs).toContainText('Инфраструктура 3/3');
    await expect(sbs).toContainText('Слабые пограничные гарнизоны');
    await expect(sbs).toContainText('Это рекомендация по укреплению, не обнаруженная атака');
    const world = f.worlds.get(1)!,
      forecast = empireProduction(
        world.account!.profile,
        world.rows.filter((s) => s.owner === f.user),
        { rows: world.rows, user: f.user },
      );
    await expect(sbs.locator('[data-resource="data"]')).toContainText(
      forecast.net.data.toLocaleString('ru-RU', { maximumFractionDigits: 1 }),
    );
    await expect(sbs.getByRole('meter', { name: 'Доверие: Гражданский союз' })).toHaveAttribute(
      'aria-valuenow',
      String(founded.politics!.approval.citizens),
    );
    await expect(sbs).toContainText('399');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await sbs
      .getByRole('heading', { name: 'Колонии и инфраструктура' })
      .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await page.screenshot({ path: `.cache/realm-sbs-${width}.png`, fullPage: true });
    await sbs.getByRole('button', { name: `На карте: ${GALAXY[0].name}`, exact: true }).click();
    await expect(page.getByRole('group', { name: 'Стратегическая карта галактики' })).toBeVisible();
    await page.getByRole('button', { name: 'Держава', exact: true }).click();
    await page.getByRole('button', { name: 'СБС', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(sbs).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Держава', exact: true }).click();
    await expect(overview).toBeVisible();
    expect(f.commands).toHaveLength(0);
    expect(f.writes).toBe(0);
    expect(errors).toEqual([]);
  });

test('Realm founding shows 399/400 and enables only on 400 current owned systems', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!, {
    profile: politicalFixture(),
    owned: Array.from({ length: 399 }, (_, i) => i),
    noWebgl: true,
  });
  await page.getByRole('button', { name: 'Держава', exact: true }).click();
  const gate = page.getByRole('region', { name: 'Учреждение державы', exact: true });
  await expect(gate).toContainText('399 / 400');
  await expect(gate.getByRole('button', { name: 'Учредить державу', exact: true })).toBeDisabled();
  await expect(gate.getByRole('meter', { name: 'Системы для учреждения' })).toHaveAttribute(
    'aria-valuemax',
    '400',
  );
  f.worlds.get(1)!.rows[399].owner = f.user;
  await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
  await expect(gate).toContainText('400 / 400');
  await expect(gate.getByRole('button', { name: 'Учредить державу', exact: true })).toBeEnabled();
  await gate.getByRole('button', { name: 'Учредить державу', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Обзор державы', exact: true })).toBeVisible();
  expect(f.commands.filter((c) => c.op === 'realmFound')).toHaveLength(1);
});

function councilFixture() {
  const p = politicalFixture(),
    rows = makeRows();
  for (let i = 0; i < 400; i++)
    rows[i] = { ...rows[i], owner: 'fixture', garrison: 3, development: 2 };
  const result = applyEmpire(
    p,
    {
      op: 'realmFound',
      capital: 0,
      constitution: 'republic',
      identity: {
        name: 'Звёздный совет',
        motto: 'Согласие и ответственность',
        color: '#8dc7b2',
        crest: { shape: 'shield', division: 'chevron', symbol: 'star', accent: '#dec591' },
      },
    },
    { user: 'fixture', sectors: rows, now: Date.now() },
  ).profile;
  result.politics!.mandate = 100;
  return result;
}
for (const width of [390, 1440])
  test(`Council graphics: budget preview, coalition, law and edict commands at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const f = await fixture(page, baseURL!, {
      profile: councilFixture(),
      owned: Array.from({ length: 400 }, (_, i) => i),
      noWebgl: true,
    });
    await page.getByRole('button', { name: 'Держава', exact: true }).click();
    await page.getByRole('button', { name: 'Совет и бюджет', exact: true }).click();
    const council = page.getByRole('region', { name: 'Совет и бюджет державы', exact: true });
    await expect(council.locator('[data-council-seat]')).toHaveCount(100);
    expect(f.commands).toHaveLength(0);
    await council
      .locator('#council-chamber')
      .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await page.screenshot({ path: `.cache/council-chamber-${width}.png` });
    const world = f.worlds.get(1)!,
      before = structuredClone(world.account!.profile);
    await council.locator('[data-budget-mode="generous"]').click();
    await expect(council.locator('[data-budget-resource="credits"]')).toContainText('6 400');
    expect(f.commands).toHaveLength(0);
    expect(world.account!.profile.politics!.budget).toBe('standard');
    await council
      .getByRole('button', { name: 'Применить бюджет · 5 мандата', exact: true })
      .click();
    await expect.poll(() => world.account!.profile.politics!.budget).toBe('generous');
    expect(world.account!.profile.politics!.mandate).toBe(95);
    expect(world.account!.profile.colony.stock).toEqual(before.colony.stock);
    await expect(
      council.getByRole('button', { name: 'Применить бюджет · 5 мандата', exact: true }),
    ).toBeDisabled();
    await council
      .getByRole('combobox', { name: 'Партнёр 2', exact: true })
      .selectOption('citizens');
    const form = council.getByRole('button', {
      name: 'Сформировать коалицию · 15 мандата · 15 000 кредитов',
      exact: true,
    });
    await expect(form).toBeDisabled();
    await expect(council).toContainText('Выберите две разные группы');
    await council.getByRole('combobox', { name: 'Партнёр 2', exact: true }).selectOption('navy');
    await expect(council.getByLabel('Предпросмотр коалиции')).toContainText('−12');
    await form.click();
    await expect
      .poll(() => world.account!.profile.politics!.coalition)
      .toEqual(['citizens', 'navy']);
    await council.getByRole('combobox', { name: 'Область', exact: true }).selectOption('rights');
    await council
      .getByRole('combobox', { name: 'Проект', exact: true })
      .selectOption('centralized');
    await expect(council.getByLabel('Поддержка законопроекта')).toContainText('не хватает');
    await council.getByRole('button', { name: 'Внести проект · 20 мандата', exact: true }).click();
    await expect.poll(() => world.account!.profile.politics!.proposal?.value).toBe('centralized');
    await expect(
      council.getByRole('progressbar', { name: 'Чтение 1', exact: true }),
    ).toHaveAttribute('value', '0');
    const science = council.getByRole('article', { name: 'Академическая программа', exact: true });
    await expect(science).toContainText('80 000');
    const money = world.account!.profile.colony.stock.credits;
    await science
      .getByRole('button', { name: 'Ввести указ: Академическая программа', exact: true })
      .click();
    await expect.poll(() => world.account!.profile.politics!.edicts.length).toBe(1);
    expect(world.account!.profile.colony.stock.credits).toBe(money - 80000);
    await expect(science).toContainText('Осталось 6 из 6');
    await science
      .getByRole('button', { name: 'Отменить указ: Академическая программа', exact: true })
      .click();
    await expect.poll(() => world.account!.profile.politics!.edicts.length).toBe(0);
    await expect(
      science.getByRole('button', { name: 'Ввести указ: Академическая программа', exact: true }),
    ).toBeDisabled();
    expect(world.account!.profile.colony.stock.credits).toBe(money - 80000);
    await council.getByRole('link', { name: /02Бюджет|02 Бюджет/ }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    expect(
      await council
        .locator('h2,h3')
        .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1)),
    ).toBe(true);
    await page.screenshot({ path: `.cache/council-budget-${width}.png` });
    await page.reload();
    await page.getByRole('button', { name: 'Держава', exact: true }).click();
    await page.getByRole('button', { name: 'Совет и бюджет', exact: true }).click();
    await expect(council).toContainText('Действует: Инвестиции');
    expect(f.commands.map((c) => c.op)).toEqual([
      'politicalBudget',
      'politicalCoalition',
      'politicalLaw',
      'politicalEdict',
      'politicalEdict',
    ]);
    expect(f.writes).toBe(5);
    expect(errors).toEqual([]);
  });

test('Council graphics: disabled reasons and petition choices preserve exact server costs', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 1000 });
  const p = councilFixture();
  p.politics!.mandate = 0;
  p.politics!.petition = { faction: 'citizens', due: p.colony.cycle + 6, resource: 'supplies' };
  p.colony.stock.credits = 0;
  p.colony.stock.supplies = 0;
  const f = await fixture(page, baseURL!, {
    profile: p,
    owned: Array.from({ length: 400 }, (_, i) => i),
    noWebgl: true,
  });
  await page.getByRole('button', { name: 'Держава', exact: true }).click();
  await page.getByRole('button', { name: 'Совет и бюджет', exact: true }).click();
  const council = page.getByRole('region', { name: 'Совет и бюджет державы', exact: true }),
    petition = council.getByRole('article', { name: 'Обращение к совету' });
  await expect(petition.getByRole('button', { name: 'Финансировать', exact: true })).toBeDisabled();
  await expect(
    petition.getByRole('button', { name: 'Переговоры · 30 мандата', exact: true }),
  ).toBeDisabled();
  await expect(petition).toContainText('Не хватает');
  await council.locator('[data-budget-mode="generous"]').click();
  await expect(
    council.getByRole('button', { name: 'Применить бюджет · 5 мандата', exact: true }),
  ).toBeDisabled();
  await expect(council).toContainText('Нужно 5 мандата');
  const world = f.worlds.get(1)!;
  world.account!.profile.politics!.mandate = 40;
  world.account!.profile.colony.stock.credits = 80000;
  world.account!.profile.colony.stock.supplies = 40000;
  await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
  await expect(petition.getByRole('button', { name: 'Финансировать', exact: true })).toBeEnabled();
  await petition.getByRole('button', { name: 'Финансировать', exact: true }).click();
  await expect(petition).toHaveCount(0);
  expect(world.account!.profile.colony.stock.credits).toBe(0);
  expect(world.account!.profile.colony.stock.supplies).toBe(0);
  expect(world.account!.profile.politics!.mandate).toBe(40);
  expect(f.commands.map((c) => c.op)).toEqual(['politicalPetition']);
  expect(f.writes).toBe(1);
});

test('Council graphics: saved law readings advance with authoritative shifts and become a current law', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  const p = councilFixture();
  const approval = p.politics!.approval;
  for (const faction of Object.keys(approval) as (keyof typeof approval)[]) approval[faction] = 100;
  p.politics!.proposal = {
    axis: 'rights',
    value: 'autonomy',
    progress: 1,
    startedCycle: p.colony.cycle,
  };
  const f = await fixture(page, baseURL!, {
    profile: p,
    owned: Array.from({ length: 400 }, (_, i) => i),
    noWebgl: true,
  });
  await page.getByRole('button', { name: 'Держава', exact: true }).click();
  await page.getByRole('button', { name: 'Совет и бюджет', exact: true }).click();
  const council = page.getByRole('region', { name: 'Совет и бюджет державы', exact: true });
  await expect(council.getByRole('progressbar', { name: 'Чтение 1', exact: true })).toHaveAttribute(
    'value',
    '1',
  );
  await expect(council.getByRole('progressbar', { name: 'Чтение 2', exact: true })).toHaveAttribute(
    'value',
    '0',
  );
  const world = f.worlds.get(1)!;
  world.account!.nextShiftAt = await page.evaluate(() => Date.now());
  await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
  await expect(council.getByRole('progressbar', { name: 'Чтение 2', exact: true })).toHaveAttribute(
    'value',
    '1',
  );
  await expect(council.getByRole('progressbar', { name: 'Чтение 3', exact: true })).toHaveAttribute(
    'value',
    '0',
  );
  world.account!.nextShiftAt = await page.evaluate(() => Date.now());
  await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
  await expect.poll(() => world.account!.profile.politics!.laws.rights).toBe('autonomy');
  await expect(council).toContainText('Колониальная автономия');
  await expect(council).toContainText('До следующей сессии: 6 циклов');
  expect(f.commands).toHaveLength(0);
  expect(f.writes).toBe(0);
});

for (const width of [390, 1440])
  test(`Dyson interface: read-only stage previews, safe shortcuts and funding receipt at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 1000 });
    const p = advancedColony();
    p.tech.dyson = 1;
    p.colony.dyson = { stage: 0, invested: { ore: 500 } };
    const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
    await page.getByRole('button', { name: 'Сфера Дайсона', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Проект Сферы Дайсона', exact: true });
    await expect(
      panel.getByRole('meter', { name: 'Средняя готовность текущей сметы' }),
    ).toHaveAttribute('aria-valuenow', '10');
    const before = structuredClone(f.worlds.get(1)!.account!.profile);
    const writes = f.writes;
    await panel.locator('[data-stage="5"]').click();
    await expect(panel.locator('[data-stage="5"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.locator('[aria-label="Просмотр выбранного этапа"]')).toContainText('×11');
    expect(f.writes).toBe(writes);
    expect(f.worlds.get(1)!.account!.profile).toEqual(before);
    await panel.getByRole('button', { name: 'К текущему этапу 1', exact: true }).click();
    await panel.getByRole('combobox', { name: 'Ресурс для Сферы' }).selectOption('ore');
    await panel.getByRole('button', { name: 'Максимум', exact: true }).click();
    await expect(panel.getByRole('spinbutton', { name: 'Размер вклада' })).toHaveValue('500');
    const receipt = panel.locator('[aria-label="Предпросмотр вклада"]');
    await expect(receipt).toContainText('9 500');
    await expect(receipt).toContainText('1 000 / 1 000');
    expect(f.writes).toBe(writes);
    await panel.getByRole('spinbutton', { name: 'Размер вклада' }).fill('501');
    await expect(panel.getByRole('button', { name: 'Внести ресурсы', exact: true })).toBeDisabled();
    await expect(receipt).toContainText('Переплата запрещена');
    await panel.getByRole('spinbutton', { name: 'Размер вклада' }).fill('1.5');
    await expect(panel.getByRole('button', { name: 'Внести ресурсы', exact: true })).toBeDisabled();
    await panel.getByRole('button', { name: '50%', exact: true }).click();
    await expect(panel.getByRole('spinbutton', { name: 'Размер вклада' })).toHaveValue('250');
    await panel.getByRole('button', { name: 'Внести ресурсы', exact: true }).click();
    await expect.poll(() => f.worlds.get(1)!.account!.profile.colony.dyson!.invested.ore).toBe(750);
    await expect(
      panel.getByRole('meter', { name: 'Средняя готовность текущей сметы' }),
    ).toHaveAttribute('aria-valuenow', '15');
    expect(f.writes).toBe(writes + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: `.cache/dyson-interface-${width}.png`, fullPage: true });
  });

test('Dyson interface: missing industry explains lock and completed project removes funding', async ({
  page,
  baseURL,
}) => {
  const p = advancedColony();
  p.tech.dyson = 1;
  p.colony.levels[0] = 4;
  p.colony.dyson = { stage: 1, invested: {} };
  const f = await fixture(page, baseURL!, { profile: p, noWebgl: true });
  await page.getByRole('button', { name: 'Сфера Дайсона', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Внести ресурсы', exact: true })).toBeDisabled();
  await expect(
    page.getByText('Для новых вкладов нужны все пять производств V уровня.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('1 000 энергии · +50% производства', { exact: true })).toBeVisible();
  f.worlds.get(1)!.account!.profile.colony.dyson = { stage: 5, invested: {} };
  await page.getByRole('button', { name: 'Обновить галактику', exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'Сфера Дайсона: завершено этапов 5 из 5' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Внести ресурсы', exact: true })).toHaveCount(0);
  await expect(
    page.getByText('1 000 000 энергии · +1000% производства', { exact: true }),
  ).toBeVisible();
  expect(f.writes).toBe(0);
});

for (const width of [390, 1440])
  test(`Mini-games catalogue: launch fullscreen, return and reopen without writes at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 900 });
    const f = await fixture(page, baseURL!, { noWebgl: true });
    const before = structuredClone(f.worlds.get(1)!.account);
    await page
      .getByRole('main', { name: 'Галактический штаб', exact: true })
      .getByRole('link', { name: 'Мини-игры', exact: true })
      .click();
    await expect(page).toHaveURL(/\/mini-games$/);
    await expect(
      page.getByRole('heading', { name: 'Мини-игры проекта', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('article', { name: 'Рубеж кольца', exact: true })).toBeVisible();
    const launch = page.getByRole('link', { name: 'Играть в «Рубеж кольца»', exact: true });
    await expect(launch).toHaveAttribute('href', '/ColonialGame');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await page.screenshot({ path: `.cache/mini-games-${width}.png`, fullPage: true });
    const reads = f.reads;
    await page.clock.fastForward(30000);
    expect(f.reads).toBe(reads);
    await launch.click();
    await expect(page).toHaveURL(/\/ColonialGame$/);
    const shell = page.getByRole('main', { name: 'Галактический штаб', exact: true });
    await expect(shell).toHaveAttribute('data-expanded', 'true');
    await expect(page.getByRole('group', { name: 'Стратегическая карта галактики' })).toBeVisible();
    expect(await shell.evaluate((el) => el.parentElement === document.body)).toBe(true);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    const bounds = (await shell.boundingBox())!;
    expect(bounds.x).toBe(0);
    expect(bounds.y).toBe(0);
    expect(Math.abs(bounds.width - width)).toBeLessThanOrEqual(1);
    expect(Math.abs(bounds.height - 900)).toBeLessThanOrEqual(1);
    await expect(page.getByRole('button', { name: /Развернуть штаб|Свернуть штаб/ })).toHaveCount(
      0,
    );
    await page.screenshot({ path: `.cache/mini-game-fullscreen-${width}.png` });
    await page.keyboard.press('Escape');
    await expect(shell).toBeVisible();
    await page
      .getByRole('main', { name: 'Галактический штаб', exact: true })
      .getByRole('link', { name: 'Мини-игры', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Мини-игры проекта', exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    await page.reload();
    await expect(
      page.getByRole('link', { name: 'Играть в «Рубеж кольца»', exact: true }),
    ).toBeVisible();
    expect(f.worlds.get(1)!.account).toEqual(before);
    expect(f.writes).toBe(0);
    await page.goBack();
    await expect(shell).toHaveAttribute('data-expanded', 'true');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  });

test('Mini-games exit remains usable for a guest during a galaxy outage', async ({
  page,
  baseURL,
}) => {
  const f = await fixture(page, baseURL!, { guest: true, outage: true, noWebgl: true });
  await expect(page.locator('main[data-expanded="true"]')).toBeVisible();
  await page
    .getByRole('main', { name: 'Галактический штаб', exact: true })
    .getByRole('link', { name: 'Мини-игры', exact: true })
    .click();
  await expect(page).toHaveURL(/\/mini-games$/);
  await expect(page.getByRole('heading', { name: 'Мини-игры проекта', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  expect(f.writes).toBe(0);
});

for (const width of [390, 1440]) test(`Parliament reform chamber: sections, filters, camera and fallback at ${width}px`, async ({ page, baseURL }) => {
  test.setTimeout(180000);
  await page.setViewportSize({width, height:1000});
  const p = politicalFixture(), rows = makeRows();
  for (let i=0; i<400; i++) rows[i].owner='fixture';
  const profile = applyEmpire(p, {op:'realmFound', capital:0, constitution:'republic',
    identity:{name:'Парламент реформ', motto:'', color:'#8db8cc', crest:{shape:'shield', division:'cross', symbol:'star', accent:'#dec591'}}},
    {user:'fixture', sectors:rows, now:Date.now()}).profile;
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  const f=await fixture(page, baseURL!, {profile, owned:Array.from({length:400},(_,i)=>i), realClock:true});
  await page.getByRole('button',{name:'Держава',exact:true}).click();
  await page.getByRole('button',{name:'Дерево реформ · 420',exact:true}).click();
  const scene=page.locator('[data-politics-scene]');
  await expect(scene.locator('canvas')).toBeVisible({timeout:60000});
  await expect(scene.locator('[data-parliament-section]')).toHaveCount(12);
  await expect(page.locator('[data-parliament-guide]')).toContainText('12 секций');
  await scene.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.getByRole('button',{name:'Обзор дерева',exact:true}).click();
  await scene.screenshot({path:`.cache/parliament-overview-${width}.png`});
  await page.getByRole('combobox',{name:'Направление',exact:true}).selectOption('science');
  await expect(scene.locator('[data-parliament-section]')).toHaveCount(1);
  await expect(scene.locator('[data-parliament-section="science"]')).toContainText('Научная республика');
  await page.getByLabel('Выбрать политическую реформу',{exact:true}).selectOption('science-1-1');
  await expect(page.getByRole('heading',{name:'Академический совет: учредительная хартия',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'К выбранной реформе',exact:true}).click();
  await scene.screenshot({path:`.cache/parliament-focus-${width}.png`});
  // Project the adjacent badge through the actual focus-camera pose: scenery must not swallow its click.
  const box=(await scene.locator('canvas').boundingBox())!;
  const point=new Vector3(...politicalNodePosition(POLITICAL_NODES.find(n=>n.id==='science-1-1')!));
  const camera=new PerspectiveCamera(55,box.width/box.height,0.1,500);
  const radial=Math.hypot(point.x,point.z);
  camera.position.copy(point).add(new Vector3(-point.z/radial*24,12,point.x/radial*24));
  camera.lookAt(point); camera.updateMatrixWorld();
  const adjacent=POLITICAL_NODES.find(n=>n.id==='science-2-1')!;
  const projected=new Vector3(...politicalNodePosition(adjacent)).project(camera);
  await page.mouse.click(box.x+(projected.x+1)/2*box.width,box.y+(1-projected.y)/2*box.height);
  await expect(page.getByRole('heading',{name:adjacent.name,exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Обзор дерева',exact:true}).click();
  await page.getByRole('combobox',{name:'Направление',exact:true}).selectOption('all');
  await expect(scene.locator('[data-parliament-section]')).toHaveCount(12);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const key=page.locator('[data-parliament-key]');
  await expect(key.getByRole('button')).toHaveCount(12);
  await key.getByRole('button',{name:/04.*Научная республика/}).click();
  await expect(page.getByRole('combobox',{name:'Направление',exact:true})).toHaveValue('science');
  await expect(scene.locator('[data-parliament-section]')).toHaveCount(1);
  await page.getByRole('combobox',{name:'Направление',exact:true}).selectOption('all');
  expect(f.commands).toHaveLength(0);
  expect(f.writes).toBe(0);
  await scene.locator('canvas').evaluate(c=>(c as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext());
  await expect(page.getByLabel('Список политических реформ')).toBeVisible();
  await expect(page.locator('[data-reform-node]')).toHaveCount(420);
  expect(errors).toEqual([]);
});

for (const width of [390,1440]) test(`Admiralty: political budget, direct finance, real dock and stop at ${width}px`, async ({page,baseURL})=>{
  test.setTimeout(180000);
  await page.setViewportSize({width,height:1000});
  const {admiraltyFixture}=await import('../../scripts/tests/helpers/admiraltyFixture.mjs');
  const {p,rows,home}=admiraltyFixture();
  while(nextEvent(p.colony).title!=='Спокойный сектор')p.colony.seed++;
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const f=await fixture(page,baseURL!,{profile:p,owned:rows.filter(r=>r.owner).map(r=>r.id),noWebgl:true});
  f.worlds.get(1)!.rows=rows;
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await page.getByRole('button',{name:'Держава',exact:true}).click();
  await page.getByRole('button',{name:'Совет и бюджет',exact:true}).click();
  const navy=page.getByRole('region',{name:'Адмиралтейство и бюджет флота',exact:true});
  await expect(navy.getByRole('button',{name:'Утвердить бюджет флота',exact:true})).toBeEnabled();
  await navy.getByLabel('Ресурс финансирования',{exact:true}).selectOption('parts');
  await navy.getByLabel('Сумма финансирования',{exact:true}).fill('500');
  await navy.getByRole('button',{name:'Профинансировать флот',exact:true}).click();
  await expect(navy.locator('[data-naval-resource="parts"] b')).toHaveText('500');
  expect(f.worlds.get(1)!.account!.profile.admiralty!.program).toBeUndefined();
  await navy.getByRole('button',{name:'Утвердить бюджет флота',exact:true}).click();
  await expect(navy.locator('[data-naval-program]')).toContainText('Охрана рубежей');
  expect(f.worlds.get(1)!.account!.profile.politics!.mandate).toBe(80);
  await page.clock.setSystemTime(f.worlds.get(1)!.account!.nextShiftAt!+1);
  await page.getByRole('button',{name:'Обновить галактику',exact:true}).click();
  await expect.poll(()=>f.worlds.get(1)!.account!.profile.admiralty?.dock?.ship).toBe('cruiser');
  await expect(navy).toContainText('Крейсер «Рубеж»');
  expect(f.worlds.get(1)!.account!.profile.admiralty!.site).toBe(home);
  expect(f.worlds.get(1)!.account!.profile.operations!.flotillas).toHaveLength(1);
  await navy.locator('header').scrollIntoViewIfNeeded();
  await page.screenshot({path:`.cache/admiralty-budget-${width}.png`});
  await navy.getByRole('button',{name:'Остановить программу флота',exact:true}).click();
  await expect(navy.getByRole('button',{name:'Утвердить бюджет флота',exact:true})).toBeEnabled();
  await navy.getByLabel('Сумма финансирования',{exact:true}).fill('100');
  const before=f.worlds.get(1)!.account!.profile.colony.stock.parts;
  await navy.getByRole('button',{name:'Вернуть средства в казну',exact:true}).click();
  await expect.poll(()=>f.worlds.get(1)!.account!.profile.colony.stock.parts).toBe(before+100);
  expect(f.commands.map(c=>c.op)).toEqual(['admiraltyTransfer','admiraltyProgram','admiraltyStop','admiraltyTransfer']);
  expect(f.worlds.get(1)!.account!.profile.admiralty!.dock).toBeDefined();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
