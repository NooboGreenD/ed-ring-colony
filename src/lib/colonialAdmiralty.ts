import type { Empire, SectorState } from './colonialGalaxy.ts';
import { SHIPS, freshFleet, fleetPower, shipyardOperational, type Ship } from './colonialFleet.ts';
import {
  emptyManifest,
  freshOperations,
  manifestCount,
  MAX_FLOTILLAS,
  operationFleet,
  settleOperations,
} from './colonialFlotillas.ts';
import { fleetTravelQuote } from './colonialFleetManeuvers.ts';
import { startCombat, advanceCombat } from './colonialFleetCombat.ts';
import { pirateAt } from './colonialExploration.ts';
import { GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
import { industryColony } from './colonialIndustry.ts';
import { activeMegaSites, emptyMegaStock } from './colonialStateMegas.ts';
import { warehouseCapacity } from './colonialCapacity.ts';
import {
  NAVAL_PROGRAMS,
  NAVAL_DURATIONS,
  NAVAL_RESOURCES,
  NAVAL_TREASURY_CAP,
  navalRank,
  navalNote,
  navalAuthorized,
  type AdmiraltyCommand,
} from './colonialAdmiraltyRules.ts';
import type { Stock } from './colonialGame.ts';

export function admiraltyHost(p: Empire, own: readonly { id: number }[]) {
  const a = p.admiralty,
    site = a ? p.megaprojects?.sites[a.site] : undefined;
  return a &&
    site?.type === 'admiralty' &&
    site.ready &&
    site.enabled &&
    activeMegaSites(p, [...own]).has(a.site)
    ? site
    : null;
}
function payable(stock: Stock, cost: Partial<Stock>) {
  return NAVAL_RESOURCES.every((k) => stock[k] >= (cost[k] ?? 0));
}
function spend(p: Empire, cost: Partial<Stock>) {
  const a = p.admiralty!;
  if (!payable(a.treasury, cost)) return false;
  for (const k of NAVAL_RESOURCES) a.treasury[k] -= cost[k] ?? 0;
  return true;
}
function bind(p: Empire, sector: number, own: SectorState[]) {
  const s = p.megaprojects?.sites[sector];
  if (
    !p.politics ||
    !s ||
    s.type !== 'admiralty' ||
    !s.ready ||
    !s.enabled ||
    !activeMegaSites(p, own).has(sector)
  )
    throw Error(
      'Нужно построенное, включённое Адмиралтейство в своей колонии, в пределах территориальной квоты.',
    );
  if (!p.admiralty)
    p.admiralty = {
      site: sector,
      treasury: emptyMegaStock(),
      flotilla: null,
      lastBudgetCycle: 0,
      lastOrderCycle: 0,
      patrol: 0,
      status: 'Ожидание бюджетной программы.',
      log: [],
    };
  if (p.admiralty.site !== sector) {
    if (p.admiralty.program || p.admiralty.combat)
      throw Error('Сначала остановите программу и завершите бой прежнего Адмиралтейства.');
    p.admiralty.site = sector;
  }
}
export function applyAdmiraltyCommand(p: Empire, c: AdmiraltyCommand, own: SectorState[]) {
  if (!p.politics) throw Error('Адмиралтейство доступно только державе.');
  if (c.op === 'admiraltyStop') {
    if (!p.admiralty) throw Error('Нет действующей службы Адмиралтейства.');
    delete p.admiralty.program;
    navalNote(
      p,
      'Программа остановлена. Новых приказов нет; оплаченные постройка, перелёт и начатый бой завершаются. Флотилия доступна игроку.',
    );
    return p.admiralty.status;
  }
  // Withdrawal returns imperial earmarked funds even if the physical headquarters was lost.
  if (c.op === 'admiraltyTransfer' && c.mode === 'withdraw') {
    const a = p.admiralty;
    if (!a || c.sector !== a.site) throw Error('Счёт флота не найден.');
    if (
      !Number.isSafeInteger(c.amount) ||
      c.amount <= 0 ||
      c.amount > NAVAL_TREASURY_CAP ||
      !NAVAL_RESOURCES.includes(c.resource)
    )
      throw Error('Некорректная сумма.');
    if (
      a.treasury[c.resource] < c.amount ||
      p.colony.stock[c.resource] + c.amount > warehouseCapacity(p)
    )
      throw Error('Недостаточно средств флота или свободного места на складе.');
    a.treasury[c.resource] -= c.amount;
    p.colony.stock[c.resource] += c.amount;
    navalNote(p, 'Неизрасходованные средства флота возвращены в казну.');
    return p.admiralty!.status;
  }
  bind(p, c.sector, own);
  const a = p.admiralty!;
  if (c.op === 'admiraltyTransfer') {
    if (
      !NAVAL_RESOURCES.includes(c.resource) ||
      !Number.isSafeInteger(c.amount) ||
      c.amount <= 0 ||
      c.amount > NAVAL_TREASURY_CAP ||
      p.colony.stock[c.resource] < c.amount ||
      a.treasury[c.resource] + c.amount > NAVAL_TREASURY_CAP
    )
      throw Error('Недостаточно ресурсов, некорректная сумма или заполнен счёт флота.');
    p.colony.stock[c.resource] -= c.amount;
    a.treasury[c.resource] += c.amount;
    navalNote(
      p,
      'Прямое финансирование зачислено на отдельный счёт флота. Без срочной программы автоматические приказы не выдаются.',
    );
  } else {
    if (!Object.hasOwn(NAVAL_PROGRAMS, c.level) || !NAVAL_DURATIONS.includes(c.cycles))
      throw Error('Некорректная программа.');
    if (a.program && p.colony.cycle <= a.program.end)
      throw Error('Сначала остановите текущую программу.');
    if (
      p.politics.mandate < 20 ||
      p.politics.legitimacy < 40 ||
      p.politics.coalition.reduce((sum, f) => sum + p.politics!.seats[f], 0) < 51
    )
      throw Error('Для бюджета флота нужны 20 мандата, легитимность 40 и коалиция с 51 местом.');
    p.politics.mandate -= 20;
    a.program = { level: c.level, start: p.colony.cycle + 1, end: p.colony.cycle + c.cycles };
    navalNote(
      p,
      `Утверждена программа «${NAVAL_PROGRAMS[c.level].name}» на ${c.cycles} смен. Первый транш — в следующую смену.`,
    );
    p.politics.log = [{ cycle: p.colony.cycle, text: a.status }, ...p.politics.log].slice(0, 36);
  }
  return p.admiralty!.status;
}
function managed(p: Empire) {
  return p.operations?.flotillas.find((f) => f.id === p.admiralty?.flotilla);
}
/** All routes stay inside holdings or revealed neutral space; never transit another player's system. */
function routes(p: Empire, rows: SectorState[], user: string, origin: number, maxHops: number) {
  const known = new Set(p.exploration?.surveyed ?? []);
  for (const row of rows)
    if (row.owner === user) {
      known.add(row.id);
      for (const id of GALAXY_NEIGHBORS[row.id]) known.add(id);
    }
  for (const id of p.exploration?.knownPirates ?? []) known.add(id);
  const paths = new Map<number, number[]>([[origin, [origin]]]),
    q = [origin];
  for (let i = 0; i < q.length; i++) {
    const at = q[i],
      path = paths.get(at)!;
    if (path.length - 1 >= maxHops || (at !== origin && pirateAt(at, rows))) continue;
    for (const id of GALAXY_NEIGHBORS[at])
      if (!paths.has(id) && known.has(id) && (!rows[id].owner || rows[id].owner === user)) {
        paths.set(id, [...path, id]);
        q.push(id);
      }
  }
  return paths;
}
function tryBattle(p: Empire, rows: SectorState[], user: string, now: number) {
  const a = p.admiralty,
    f = managed(p);
  if (
    !a ||
    !f ||
    f.voyage ||
    f.battle ||
    !navalAuthorized(p) ||
    admiraltyHost(
      p,
      rows.filter((r) => r.owner === user),
    )?.lastStatus !== 'operational' ||
    !pirateAt(f.location, rows) ||
    !manifestCount(f.ships) ||
    p.colony.integrity < 40
  )
    return false;
  const supported = rows.some(
    (r) => r.owner === user && GALAXY_NEIGHBORS[r.id].includes(f.location),
  );
  if (
    !payable(a.treasury, { credits: 80, supplies: manifestCount(f.ships) * (supported ? 2 : 3) })
  ) {
    a.status = 'Недостаточно средств флота для противопиратского боя.';
    return false;
  }
  const next = startCombat(
    p,
    undefined,
    rows,
    user,
    f.id,
    f.location,
    now,
    `adm-${a.site}-${f.id}-${now}`,
    'admiralty',
  );
  Object.assign(p, next.profile);
  p.admiralty!.combat = next.state;
  navalNote(p, 'Патруль прибыл к пиратам: начат настоящий пошаговый бой.');
  return true;
}
/** Decisions and dock work occur once per economic shift, not on polling or forecasts. */
export function advanceAdmiraltyShift(
  p: Empire,
  rows: SectorState[],
  user: string,
  now: number,
  shipyardReadyAtStart?: boolean,
) {
  const a = p.admiralty;
  if (!a || a.lastOrderCycle === p.colony.cycle) return;
  a.lastOrderCycle = p.colony.cycle;
  const host = admiraltyHost(
    p,
    rows.filter((r) => r.owner === user),
  );
  if (!host || host.lastStatus !== 'operational') {
    a.status = 'Штаб недоступен: новые операции и работа дока приостановлены.';
    return;
  }
  p.operations ??= freshOperations();
  // Never appropriate the player's reserve or existing manual flotillas.
  let f = managed(p);
  if (!f && (navalAuthorized(p) || a.dock)) {
    if (p.operations.flotillas.length >= MAX_FLOTILLAS) {
      a.status = 'Все 8 мест флотилий заняты. Освободите одно место.';
      return;
    }
    f = {
      id: p.operations.nextId++,
      name: 'Патруль Адмиралтейства',
      ships: emptyManifest(),
      location: a.site,
      formation: 'screen',
      commander: null,
    };
    p.operations.flotillas.push(f);
    a.flotilla = f.id;
  }
  const dockReady =
    p.tech.shipyard > 0 && (shipyardReadyAtStart ?? shipyardOperational(industryColony(p)));
  if (a.dock && dockReady) {
    a.dock.eta = Math.max(0, a.dock.eta - 1);
    if (!a.dock.eta && f && !f.voyage && !f.battle && f.location === a.site) {
      f.ships[a.dock.ship] += a.dock.quantity;
      navalNote(
        p,
        `Доку сдан заказ: ${SHIPS[a.dock.ship].name}, ${a.dock.quantity} шт. Корабли переданы патрулю.`,
      );
      delete a.dock;
    }
  }
  if (!navalAuthorized(p)) {
    a.status = 'Срок программы истёк или программа остановлена. Средства и корабли сохранены.';
    return;
  }
  const capacity = 8 + 4 * navalRank(host.learned, 'capacity');
  if (
    !a.dock &&
    dockReady &&
    (p.fleet?.queue.length ?? 0) < 3 &&
    f &&
    manifestCount(f.ships) < capacity
  ) {
    const ship = (['cruiser', 'frigate'] as Ship[]).find(
      (k) => p.tech.shipyard >= SHIPS[k].rank && payable(a.treasury, SHIPS[k].cost),
    );
    if (ship) {
      const quantity = Math.min(
        2 + Math.floor(navalRank(host.learned, 'output') / 2),
        capacity - manifestCount(f.ships),
        10,
        ...Object.entries(SHIPS[ship].cost).map(([k, v]) =>
          Math.floor(a.treasury[k as keyof Stock] / v),
        ),
      );
      const totalOwned =
        (p.fleet?.ships[ship] ?? 0) +
        (p.fleet?.queue.filter((q) => q.ship === ship).reduce((n, q) => n + q.quantity, 0) ?? 0) +
        p.operations.flotillas.reduce((n, x) => n + x.ships[ship], 0);
      const count = Math.min(quantity, 1000 - totalOwned);
      const cost = Object.fromEntries(
        Object.entries(SHIPS[ship].cost).map(([k, v]) => [k, v * count]),
      );
      if (count > 0 && spend(p, cost)) {
        a.dock = {
          ship,
          quantity: count,
          eta: Math.max(1, SHIPS[ship].turns - Math.floor(navalRank(host.learned, 'service') / 5)),
        };
        navalNote(
          p,
          `Оплачен заказ доку: ${SHIPS[ship].name}, ${count} шт., ${a.dock.eta} рабочих смен.`,
        );
      }
    }
  }
  if (!f || f.voyage || f.battle || !manifestCount(f.ships)) return;
  if (tryBattle(p, rows, user, now)) return;
  // A paid completed hull waits at the headquarters: return for reinforcement before a new patrol.
  const paths = routes(p, rows, user, f.location, 4 + navalRank(host.learned, 'network'));
  let route =
    a.dock?.eta === 0 && f.location !== a.site
      ? routes(p, rows, user, f.location, 128)
          .get(a.site)
          ?.slice(0, 5 + navalRank(host.learned, 'network'))
      : undefined;
  if (!route) {
    const ownPower = fleetPower(operationFleet(p, f), p.tech.weapons, p.tech.armor).attack;
    route = [...paths.values()]
      .filter((path) => {
        const pirate = pirateAt(path.at(-1)!, rows);
        if (!pirate || path.length < 2) return false;
        const enemy = freshFleet();
        enemy.ships.frigate = pirate.frigates;
        enemy.ships.cruiser = pirate.cruisers;
        return ownPower >= fleetPower(enemy, 0, 0).defense * 1.5;
      })
      .sort((a, b) => a.length - b.length || a.at(-1)! - b.at(-1)!)[0];
  }
  if (!route) {
    const neighbours = GALAXY_NEIGHBORS[f.location]
      .filter((id) => rows[id].owner === user && id !== a.previous)
      .sort((a, b) => a - b);
    const fallback = neighbours.length
      ? neighbours
      : GALAXY_NEIGHBORS[f.location].filter((id) => rows[id].owner === user);
    const next = fallback[a.patrol % Math.max(1, fallback.length)];
    if (next !== undefined) route = [f.location, next];
  }
  if (!route || route.length < 2) {
    a.status =
      'Нет безопасного маршрута или достаточно слабой обнаруженной пиратской группы. Патруль удерживает позицию.';
    return;
  }
  const quote = fleetTravelQuote(operationFleet(p, f), route, f.ships);
  const discount = 1 - 0.02 * navalRank(host.learned, 'efficiency');
  const cost = {
    credits: Math.ceil(quote.cost.credits * discount),
    supplies: Math.ceil(quote.cost.supplies * discount),
  };
  if (!spend(p, cost)) {
    a.status = 'Патруль ожидает финансирования перелёта.';
    return;
  }
  a.previous = f.location;
  a.patrol++;
  f.voyage = { route, ships: { ...f.ships }, startedAt: now, arrivesAt: now + quote.duration };
  navalNote(
    p,
    `Патруль отправлен: ${route.length - 1} переходов по гиперлиниям. Топливо и снабжение оплачены со счёта флота.`,
  );
}
/** Settle only already-issued orders chronologically. One voyage and at most six real combat rounds. */
export function settleAdmiraltyEvents(
  profile: Empire,
  inputRows: SectorState[],
  user: string,
  until: number,
) {
  const p = structuredClone(profile),
    rows = inputRows.map((r) => ({ ...r })),
    changes: SectorState[] = [];
  const f = managed(p);
  const arrival = f?.voyage?.arrivesAt;
  if (arrival !== undefined && arrival <= until) {
    settleOperations(p, arrival);
    tryBattle(p, rows, user, arrival);
  }
  for (let i = 0; i < 6; i++) {
    const c = p.admiralty?.combat;
    if (!c || c.nextAt > until) break;
    // Never attack a newly occupied player colony, or re-clear somebody else's already defeated camp.
    if (!pirateAt(c.target, rows)) {
      const flotilla = managed(p);
      if (flotilla?.battle === c.id) delete flotilla.battle;
      if (p.operations) p.operations.active = p.operations.active.filter((x) => x.id !== c.id);
      delete p.admiralty!.combat;
      navalNote(p, 'Противопиратская операция прекращена: цель больше не пиратский лагерь.');
      break;
    }
    const result = advanceCombat(p, undefined, c, rows, user, c.nextAt);
    Object.assign(p, result.profile);
    if (result.sector) {
      rows[result.sector.id] = result.sector;
      changes.push(result.sector);
    }
    if (result.state.duel.result) {
      delete p.admiralty!.combat;
      navalNote(
        p,
        `Противопиратский бой завершён: ${result.state.duel.result === 'victory' ? 'победа' : result.state.duel.result === 'defeat' ? 'поражение' : 'ничья'}. Реальные потери сохранены в истории флота.`,
      );
    } else p.admiralty!.combat = result.state;
  }
  return { profile: p, sectors: changes };
}
