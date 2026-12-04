import { fundAdmiraltyCycle } from './colonialAdmiraltyRules.ts';
import { dysonOutput } from './colonialMegastructures.ts';
import type { Empire, SectorState } from './colonialGalaxy.ts';
import type { Stock, Resource } from './colonialGame.ts';
import { GALAXY, GALAXY_NEIGHBORS, GALAXY_SIZE } from './colonialGalaxyMap.ts';
import { OUTPOST_MODULES, outpostRank } from './colonialOutposts.ts';
import { warehouseCapacity } from './colonialCapacity.ts';
import {
  MEGA_TYPES,
  MEGA_RESOURCES,
  MEGA_PRICES,
  MEGA_SKILL_BY_ID,
  megaSkillCost,
  type MegaType,
  type MegaAxis,
} from './colonialStateMegasCatalog.ts';
export const emptyMegaStock = (): Stock => ({
  credits: 0,
  ore: 0,
  alloy: 0,
  parts: 0,
  supplies: 0,
  data: 0,
});
export const MEGA_TOURISM_MODES = ['leisure', 'congress', 'ecology'] as const;
export const MEGA_RECIPES = ['alloy', 'parts', 'recycling'] as const;
export type MegaProject = {
  type: MegaType;
  started: number;
  progress: number;
  ready: boolean;
  learned: string[];
  enabled: boolean;
  lastStatus: 'building' | 'operational' | 'quota' | 'disabled' | 'shortfall';
  reserve: Stock;
  autoReserve: boolean;
  principal: number;
  interest: number;
  lockedUntil: number;
  cooldown: number;
  order?: {
    side: 'buy' | 'sell';
    resource: Exclude<Resource, 'credits'>;
    quantity: number;
  };
  shipment?: { route: number[]; due: number; income: Stock };
  appeal: number;
  visitors: number;
  tourismMode: (typeof MEGA_TOURISM_MODES)[number];
  recipe: (typeof MEGA_RECIPES)[number];
  /** Paid experiment steps, research sites only; absent in legacy saves means zero. */
  researchProgress?: number;
};
export type StateMegas = {
  version: 1;
  sites: Record<string, MegaProject>;
  log: { cycle: number; text: string }[];
};
export type MegaCommand =
  | { op: 'megaBuild'; sector: number; kind: MegaType }
  | { op: 'megaLearn'; sector: number; node: string }
  | { op: 'megaToggle'; sector: number; enabled: boolean }
  | {
      op: 'megaReserve';
      sector: number;
      resource: Resource;
      amount: number;
      mode: 'deposit' | 'withdraw';
    }
  | { op: 'megaAutoReserve'; sector: number; enabled: boolean }
  | { op: 'megaRelief'; sector: number }
  | {
      op: 'megaBank';
      sector: number;
      mode: 'deposit' | 'withdraw' | 'collect';
      amount: number;
    }
  | {
      op: 'megaOrder';
      sector: number;
      side: 'buy' | 'sell';
      resource: Exclude<Resource, 'credits'>;
      quantity: number;
    }
  | { op: 'megaContract'; sector: number; destination: number; batches: number }
  | {
      op: 'megaTourism';
      sector: number;
      mode: (typeof MEGA_TOURISM_MODES)[number];
    }
  | { op: 'megaRecipe'; sector: number; recipe: (typeof MEGA_RECIPES)[number] };
export const isMegaCommand = (c: { op: string }): c is MegaCommand =>
  [
    'megaBuild',
    'megaLearn',
    'megaToggle',
    'megaReserve',
    'megaAutoReserve',
    'megaRelief',
    'megaBank',
    'megaOrder',
    'megaContract',
    'megaTourism',
    'megaRecipe',
  ].includes(c.op);
const integer = (v: unknown, max = 1e9) =>
  Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= max;
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const exactKeys = (
  v: Record<string, unknown>,
  required: string[],
  optional: string[] = [],
) =>
  required.every((k) => Object.hasOwn(v, k)) &&
  Object.keys(v).every((k) => required.includes(k) || optional.includes(k));
const validStock = (v: unknown) =>
  record(v) &&
  Object.keys(v).length === 6 &&
  MEGA_RESOURCES.every((k) => integer(v[k], 10_000_000));
export function validStateMegas(v: unknown): v is StateMegas | undefined {
  if (v === undefined) return true;
  try {
    if (
      !record(v) ||
      !exactKeys(v, ['version', 'sites', 'log']) ||
      v.version !== 1 ||
      !record(v.sites) ||
      !Array.isArray(v.log) ||
      v.log.length > 30 ||
      !v.log.every(
        (e) =>
          record(e) &&
          exactKeys(e, ['cycle', 'text']) &&
          integer(e.cycle) &&
          typeof e.text === 'string' &&
          e.text.length <= 400,
      ) ||
      Object.keys(v.sites).length > Math.floor(GALAXY_SIZE / 50)
    )
      return false;
    return Object.entries(v.sites).every(([id, raw]) => {
      if (
        !/^(0|[1-9]\d*)$/.test(id) ||
        !integer(Number(id), GALAXY_SIZE - 1) ||
        !record(raw)
      )
        return false;
      if (
        !exactKeys(
          raw,
          [
            'type',
            'started',
            'progress',
            'ready',
            'learned',
            'enabled',
            'lastStatus',
            'reserve',
            'autoReserve',
            'principal',
            'interest',
            'lockedUntil',
            'cooldown',
            'appeal',
            'visitors',
            'tourismMode',
            'recipe',
          ],
          ['order', 'shipment', 'researchProgress'],
        )
      )
        return false;
      const x = raw as unknown as MegaProject;
      return (
        Object.hasOwn(MEGA_TYPES, x.type) &&
        GALAXY[Number(id)].special !== 'relic' &&
        (x.ready ||
          (x.principal === 0 &&
            x.interest === 0 &&
            !x.autoReserve &&
            !x.order &&
            !x.shipment &&
            MEGA_RESOURCES.every((k) => x.reserve[k] === 0))) &&
        integer(x.started) &&
        integer(x.progress, MEGA_TYPES[x.type].cycles) &&
        typeof x.ready === 'boolean' &&
        (x.ready
          ? x.progress === MEGA_TYPES[x.type].cycles
          : x.progress < MEGA_TYPES[x.type].cycles) &&
        typeof x.enabled === 'boolean' &&
        ['building', 'operational', 'quota', 'disabled', 'shortfall'].includes(
          x.lastStatus,
        ) &&
        Array.isArray(x.learned) &&
        x.learned.length <= 50 &&
        (x.ready || x.learned.length === 0) &&
        new Set(x.learned).size === x.learned.length &&
        x.learned.every((id) => {
          const n = MEGA_SKILL_BY_ID.get(id);
          return n?.type === x.type && n.parents.every((p) => x.learned.includes(p));
        }) &&
        validStock(x.reserve) &&
        MEGA_RESOURCES.every((k) => x.reserve[k] <= megaReserveCapacity(x)) &&
        typeof x.autoReserve === 'boolean' &&
        integer(x.principal, megaPrincipalCap(x)) &&
        integer(x.interest, 2_000_000) &&
        integer(x.lockedUntil) &&
        integer(x.cooldown) &&
        (x.researchProgress === undefined ||
          (x.type === 'research' &&
            integer(x.researchProgress, 3) &&
            (x.ready || x.researchProgress === 0))) &&
        integer(x.appeal, 100) &&
        integer(x.visitors, 300) &&
        MEGA_TOURISM_MODES.includes(x.tourismMode) &&
        MEGA_RECIPES.includes(x.recipe) &&
        (x.order === undefined ||
          (x.type === 'exchange' &&
            record(x.order) &&
            exactKeys(x.order, ['side', 'resource', 'quantity']) &&
            ['buy', 'sell'].includes(x.order.side) &&
            MEGA_RESOURCES.includes(x.order.resource) &&
            String(x.order.resource) !== 'credits' &&
            integer(x.order.quantity, 1000) &&
            x.order.quantity > 0)) &&
        (x.shipment === undefined ||
          (x.type === 'tradeHub' &&
            record(x.shipment) &&
            exactKeys(x.shipment, ['route', 'due', 'income']) &&
            Array.isArray(x.shipment.route) &&
            x.shipment.route.length >= 2 &&
            x.shipment.route.length <= 13 &&
            new Set(x.shipment.route).size === x.shipment.route.length &&
            x.shipment.route[0] === Number(id) &&
            x.shipment.route.every(
              (id, i, a) =>
                integer(id, GALAXY_SIZE - 1) &&
                (!i || GALAXY_NEIGHBORS[a[i - 1]].includes(id)),
            ) &&
            integer(x.shipment.due) &&
            validStock(x.shipment.income))) &&
        (x.type === 'warehouse' ||
          (!x.autoReserve && MEGA_RESOURCES.every((k) => x.reserve[k] === 0))) &&
        (x.type === 'bank' ||
          (x.principal === 0 && x.interest === 0 && x.lockedUntil === 0))
      );
    });
  } catch {
    return false;
  }
}
export const megaRank = (p: MegaProject, axis: MegaAxis) =>
  p.learned.filter((id) => MEGA_SKILL_BY_ID.get(id)?.axis === axis).length;
export const megaReserveCapacity = (p: MegaProject) =>
  250000 + 250000 * megaRank(p, 'capacity');
export const megaPrincipalCap = (p: MegaProject) =>
  500000 + 100000 * megaRank(p, 'capacity');
export function megaUnlock(p: Empire, type: MegaType) {
  const learned = p.politics?.learned ?? [],
    t = MEGA_TYPES[type];
  return {
    branch: learned.filter((id) => id.startsWith(t.branch + '-')).length,
    total: learned.length,
    ready:
      !!p.politics &&
      learned.length >= t.total &&
      learned.filter((id) => id.startsWith(t.branch + '-')).length >= t.reforms,
  };
}
/** The UI and cycle engine share the same funded experiment quote. No client rewards. */
export function megaResearchQuote(site: MegaProject, neighbours: number) {
  const batches = 1 + Math.floor(megaRank(site, 'capacity') / 3),
    efficiency = 1 - 0.02 * megaRank(site, 'efficiency'),
    factor = 1 + 0.03 * megaRank(site, 'network') * Math.min(6, Math.max(0, neighbours));
  return {
    batches,
    cycles: Math.max(2, 4 - Math.floor(megaRank(site, 'service') / 5)),
    input: {
      credits: Math.ceil(500 * batches * efficiency),
      parts: Math.ceil(40 * batches * efficiency),
      supplies: Math.ceil(60 * batches * efficiency),
    },
    baseline: Math.floor(250 * factor),
    publication: Math.floor((3000 + 500 * megaRank(site, 'output')) * batches * factor),
  };
}
export const megaLimits = (systems: number) => ({
  total: Math.floor(systems / 50),
  perType: Math.floor(systems / 150),
});
export function maxedMegaColony(
  p: Empire,
  s: Pick<SectorState, 'id' | 'development' | 'garrison'>,
) {
  return (
    GALAXY[s.id].special !== 'relic' &&
    (s.development ?? 1) >= 3 &&
    s.garrison >= 5 &&
    Object.keys(OUTPOST_MODULES).every(
      (k) => outpostRank(p, s.id, k as keyof typeof OUTPOST_MODULES) >= 3,
    )
  );
}
function log(p: Empire, text: string) {
  if (p.megaprojects)
    p.megaprojects.log = [{ cycle: p.colony.cycle, text }, ...p.megaprojects.log].slice(
      0,
      30,
    );
}
/** Physical objects and their cargo do not survive the end of their owner's tenure. */
export function reconcileStateMegas(p: Empire, owned: Pick<SectorState, 'id'>[]) {
  if (!p.megaprojects) return;
  const ids = new Set(owned.map((s) => String(s.id)));
  for (const id of Object.keys(p.megaprojects.sites))
    if (!ids.has(id)) {
      log(
        p,
        `${MEGA_TYPES[p.megaprojects.sites[id].type].name}: контроль над системой ${Number(id) + 1} утрачен. Объект, вклад, резерв и незавершённый контракт потеряны.`,
      );
      delete p.megaprojects.sites[id];
    }
}
export function activeMegaSites(p: Empire, owned: Pick<SectorState, 'id'>[]) {
  const limits = megaLimits(owned.length),
    ids = new Set(owned.map((s) => String(s.id))),
    counts: Partial<Record<MegaType, number>> = {},
    out = new Set<number>();
  if (!p.politics) return out;
  for (const [id, site] of Object.entries(p.megaprojects?.sites ?? {})
    .filter(([id]) => ids.has(id))
    .sort((a, b) => a[1].started - b[1].started || Number(a[0]) - Number(b[0]))) {
    if (out.size >= limits.total || (counts[site.type] ?? 0) >= limits.perType) continue;
    out.add(Number(id));
    counts[site.type] = (counts[site.type] ?? 0) + 1;
  }
  return out;
}
function canPay(p: Empire, cost: Partial<Stock>) {
  return MEGA_RESOURCES.every((k) => p.colony.stock[k] >= (cost[k] ?? 0));
}
function pay(p: Empire, cost: Partial<Stock>) {
  if (!canPay(p, cost)) throw Error('Недостаточно ресурсов.');
  for (const k of MEGA_RESOURCES) p.colony.stock[k] -= cost[k] ?? 0;
}
function put(p: Empire, resource: Resource, amount: number) {
  if (p.colony.stock[resource] + amount > warehouseCapacity(p))
    throw Error(
      'В общем резерве нет места. Освободите склад или заберите меньшую сумму.',
    );
  p.colony.stock[resource] += amount;
}
export function megaRoute(from: number, to: number, owned: Pick<SectorState, 'id'>[]) {
  const allowed = new Set(owned.map((s) => s.id));
  if (from === to || !allowed.has(from) || !allowed.has(to)) return null;
  const queue = [from],
    parent = new Map<number, number>(),
    depth = new Map([[from, 0]]);
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i],
      d = depth.get(at)!;
    if (d >= 12) continue;
    for (const next of GALAXY_NEIGHBORS[at]) {
      if (!allowed.has(next) || depth.has(next)) continue;
      parent.set(next, at);
      depth.set(next, d + 1);
      if (next === to) {
        const route = [to];
        while (route[0] !== from) route.unshift(parent.get(route[0])!);
        return route;
      }
      queue.push(next);
    }
  }
  return null;
}
export function megaContractQuote(site: MegaProject, route: number[], batches: number) {
  const efficiency = 1 - 0.02 * megaRank(site, 'efficiency'),
    hops = route.length - 1,
    cargo: Partial<Stock> = {
      alloy: Math.ceil(100 * batches * efficiency),
      parts: Math.ceil(50 * batches * efficiency),
      supplies: Math.ceil(100 * batches * efficiency),
    };
  return {
    cargo,
    duration: Math.max(2, 4 + hops - Math.floor(megaRank(site, 'service') / 3)),
    income: {
      ...emptyMegaStock(),
      credits: Math.floor(
        3000 *
          batches *
          (1 +
            0.03 * megaRank(site, 'output') +
            0.02 * megaRank(site, 'network') * Math.min(hops, 6)),
      ),
      data: 50 * batches,
    },
  };
}
export const MEGA_MARKET_PRICES: Stock = {
  credits: 1,
  ore: 4,
  alloy: 12,
  parts: 18,
  supplies: 5,
  data: 20,
};
export const megaOrderLimit = (s: MegaProject) =>
  100 + 25 * megaRank(s, 'output') + 10 * megaRank(s, 'capacity');
export function megaOrderQuote(s: MegaProject) {
  if (!s.order) return null;
  const { resource, side, quantity } = s.order,
    rate = MEGA_MARKET_PRICES[resource],
    e = megaRank(s, 'efficiency');
  return side === 'buy'
    ? {
        cost: { credits: Math.ceil(quantity * rate * (1.25 - 0.01 * e)) },
        gain: { [resource]: quantity },
      }
    : {
        cost: { [resource]: quantity },
        gain: { credits: Math.floor(quantity * rate * (0.65 + 0.01 * e)) },
      };
}
export function applyMegaCommand(p: Empire, c: MegaCommand, owned: SectorState[]) {
  if (!p.politics) throw Error('Мегаконструкции доступны только державам.');
  const target = owned.find((s) => s.id === c.sector);
  if (!target) throw Error('Нужна собственная колония.');
  p.megaprojects ??= { version: 1, sites: {}, log: [] };
  const sites = p.megaprojects.sites;
  if (c.op === 'megaBuild') {
    if (!Object.hasOwn(MEGA_TYPES, c.kind) || !megaUnlock(p, c.kind).ready)
      throw Error('Сначала проведите необходимые политические реформы.');
    if (sites[c.sector])
      throw Error('На колонии уже есть мегаконструкция или её стройка.');
    if (!maxedMegaColony(p, target))
      throw Error(
        'Нужны инфраструктура 3/3, гарнизон 5/5 и все четыре района 3/3; временные реликвии недоступны.',
      );
    const limits = megaLimits(owned.length),
      all = Object.values(sites);
    if (
      all.length >= limits.total ||
      all.filter((s) => s.type === c.kind).length >= limits.perType
    )
      throw Error('Лимит мегаконструкций по числу подконтрольных систем исчерпан.');
    pay(p, MEGA_PRICES[c.kind]);
    sites[c.sector] = {
      type: c.kind,
      started: p.colony.cycle,
      progress: 0,
      ready: false,
      learned: [],
      enabled: true,
      lastStatus: 'building',
      reserve: emptyMegaStock(),
      autoReserve: false,
      principal: 0,
      interest: 0,
      lockedUntil: 0,
      cooldown: 0,
      appeal: 50,
      visitors: 0,
      tourismMode: 'leisure',
      recipe: 'alloy',
      ...(c.kind === 'research' ? { researchProgress: 0 } : {}),
    };
    log(p, `Начато строительство: ${MEGA_TYPES[c.kind].name}, система ${c.sector + 1}.`);
    return 'Начато строительство мегаконструкции.';
  }
  const s = sites[c.sector];
  if (!s) throw Error('На этой колонии нет мегаконструкции.');
  if (c.op === 'megaToggle') {
    s.enabled = c.enabled;
    return c.enabled
      ? 'Объект включён.'
      : 'Объект законсервирован: производство, содержание и стройка остановлены.';
  }
  if (!s.ready) throw Error('Сначала завершите строительство.');
  if (c.op === 'megaLearn') {
    const n = MEGA_SKILL_BY_ID.get(c.node);
    if (
      !n ||
      n.type !== s.type ||
      s.learned.includes(n.id) ||
      !n.parents.every((id) => s.learned.includes(id))
    )
      throw Error('Недоступное или уже принятое улучшение.');
    pay(p, megaSkillCost(n, s.learned.length));
    s.learned.push(n.id);
    log(p, `Улучшен объект ${c.sector + 1}: ${n.name}.`);
    return 'Улучшение мегаконструкции принято.';
  }
  if (c.op === 'megaReserve') {
    if (s.type !== 'warehouse') throw Error('Нужен государственный склад.');
    if (c.mode === 'deposit') {
      if (s.reserve[c.resource] + c.amount > megaReserveCapacity(s))
        throw Error('Стратегический резерв заполнен.');
      pay(p, { [c.resource]: c.amount });
      s.reserve[c.resource] += c.amount;
    } else {
      if (s.reserve[c.resource] < c.amount)
        throw Error('Недостаточно ресурса в стратегическом резерве.');
      put(p, c.resource, c.amount);
      s.reserve[c.resource] -= c.amount;
    }
    return 'Перемещение стратегического резерва сохранено.';
  }
  if (c.op === 'megaAutoReserve') {
    if (s.type !== 'warehouse') throw Error('Нужен государственный склад.');
    s.autoReserve = c.enabled;
    return 'Режим сбора переполнения сохранён.';
  }
  if (c.op === 'megaBank') {
    if (s.type !== 'bank') throw Error('Нужен государственный банк.');
    if (c.mode === 'deposit') {
      if (s.principal + c.amount > megaPrincipalCap(s))
        throw Error('Лимит вклада исчерпан.');
      pay(p, { credits: c.amount });
      s.principal += c.amount;
      s.lockedUntil = p.colony.cycle + 12 - Math.floor(megaRank(s, 'service') / 2);
    } else if (c.mode === 'withdraw') {
      if (p.colony.cycle < s.lockedUntil) throw Error('Вклад ещё заблокирован.');
      if (s.principal < c.amount) throw Error('Недостаточно средств на вкладе.');
      put(p, 'credits', c.amount);
      s.principal -= c.amount;
    } else {
      if (s.interest < c.amount) throw Error('Недостаточно начисленных процентов.');
      put(p, 'credits', c.amount);
      s.interest -= c.amount;
    }
    return 'Банковская операция сохранена.';
  }
  if (!s.enabled || !activeMegaSites(p, owned).has(c.sector))
    throw Error('Объект приостановлен или превышен территориальный лимит.');
  if (c.op === 'megaRelief') {
    if (s.type !== 'warehouse' || p.colony.cycle < s.cooldown)
      throw Error('Распределение недоступно или восстанавливается.');
    const supplies = Math.ceil(1000 * (1 - 0.02 * megaRank(s, 'efficiency')));
    if (s.reserve.supplies < supplies)
      throw Error('Нужно снабжение в стратегическом резерве.');
    pay(p, { credits: 1000 });
    s.reserve.supplies -= supplies;
    p.politics.mandate = Math.min(100, p.politics.mandate + 5);
    p.politics.unrest = Math.max(0, p.politics.unrest - 3);
    s.cooldown = p.colony.cycle + Math.max(1, 6 - Math.floor(megaRank(s, 'service') / 2));
  }
  if (c.op === 'megaOrder') {
    if (s.type !== 'exchange' || c.quantity > megaOrderLimit(s))
      throw Error('Недопустимый объём биржевой заявки.');
    s.order = { side: c.side, resource: c.resource, quantity: c.quantity };
  }
  if (c.op === 'megaContract') {
    if (s.type !== 'tradeHub' || s.shipment || c.batches > 1 + megaRank(s, 'capacity'))
      throw Error('Контракт недоступен или слишком велик.');
    const route = megaRoute(c.sector, c.destination, owned);
    if (!route)
      throw Error('Нужна другая своя колония в пределах 12 собственных переходов.');
    const quote = megaContractQuote(s, route, c.batches);
    pay(p, quote.cargo);
    s.shipment = {
      route,
      due: p.colony.cycle + quote.duration,
      income: quote.income,
    };
    log(
      p,
      `Груз отправлен из ${c.sector + 1} в ${c.destination + 1}; срок ${quote.duration} циклов.`,
    );
  }
  if (c.op === 'megaTourism') {
    if (s.type !== 'tourism' || p.colony.cycle < s.cooldown)
      throw Error('Туристическая программа восстанавливается.');
    pay(p, { credits: 2000, data: 500, supplies: 1000 });
    s.tourismMode = c.mode;
    s.appeal = Math.min(100, s.appeal + 25);
    s.cooldown = p.colony.cycle + 6;
  }
  if (c.op === 'megaRecipe') {
    if (s.type !== 'foundry') throw Error('Нужна промышленная мегаверфь.');
    s.recipe = c.recipe;
  }
  return 'Приказ мегаконструкции сохранён.';
}
export type MegaTickReport = {
  reserved: Stock;
  dyson: Stock;
  income: Stock;
  cost: Stock;
  sites: {
    id: number;
    status: MegaProject['lastStatus'];
    income: Stock;
    cost: Stock;
    dyson: Stock;
  }[];
};
/** The same per-cycle settlement drives both authoritative catch-up and the economic preview. */
export function advanceStateMegas(
  p: Empire,
  owned: Pick<SectorState, 'id'>[],
): MegaTickReport {
  const report: MegaTickReport = {
    reserved: emptyMegaStock(),
    dyson: emptyMegaStock(),
    income: emptyMegaStock(),
    cost: emptyMegaStock(),
    sites: [],
  };
  if (!p.politics || !p.megaprojects) return report;
  reconcileStateMegas(p, owned);
  const active = activeMegaSites(p, owned),
    ownIds = new Set(owned.map((s) => s.id)),
    cycle = p.colony.cycle;
  let congress = 0;
  for (const [key, s] of Object.entries(p.megaprojects.sites).sort(
    (a, b) => Number(a[0]) - Number(b[0]),
  )) {
    const id = Number(key),
      income = emptyMegaStock(),
      cost = emptyMegaStock(),
      row = { id, status: s.lastStatus, income, cost, dyson: emptyMegaStock() };
    report.sites.push(row);
    const status = (v: MegaProject['lastStatus']) => {
      s.lastStatus = v;
      row.status = v;
      s.visitors = 0;
    };
    const take = (c: Partial<Stock>) => {
      if (!canPay(p, c)) return false;
      pay(p, c);
      for (const k of MEGA_RESOURCES) {
        cost[k] += c[k] ?? 0;
        report.cost[k] += c[k] ?? 0;
      }
      return true;
    };
    const give = (c: Partial<Stock>, recurring = true) => {
      for (const k of MEGA_RESOURCES) {
        const base = c[k] ?? 0;
        const amount = recurring ? dysonOutput(p.colony, k, base) : base;
        row.dyson[k] += amount - base;
        report.dyson[k] += amount - base;
        p.colony.stock[k] += amount;
        income[k] += amount;
        report.income[k] += amount;
      }
    };
    // A convoy is physical: occupation breaks its contract even while the host is paused.
    if (s.shipment && s.shipment.route.some((id) => !ownIds.has(id))) {
      delete s.shipment;
      log(
        p,
        `Контракт объекта ${id + 1} сорван: маршрут более не подконтролен. Груз утрачен.`,
      );
    }
    if (!s.enabled) {
      status('disabled');
      continue;
    }
    if (!active.has(id)) {
      status('quota');
      continue;
    }
    if (!s.ready) {
      if (!take({ credits: 1000, alloy: 100, parts: 100, supplies: 50 })) {
        status('shortfall');
        continue;
      }
      s.progress++;
      status('building');
      if (s.progress >= MEGA_TYPES[s.type].cycles) {
        s.ready = true;
        log(
          p,
          `Завершено строительство: ${MEGA_TYPES[s.type].name}, система ${id + 1}. Экономика колонии преобразована.`,
        );
      }
      continue;
    }
    const upkeep = {
      credits: Math.ceil(
        (200 + 10 * s.learned.length) * (1 - 0.02 * megaRank(s, 'efficiency')),
      ),
      parts: Math.ceil(10 * (1 - 0.02 * megaRank(s, 'efficiency'))),
      supplies: 20,
    };
    if (!take(upkeep)) {
      status('shortfall');
      continue;
    }
    status('operational');
    if (s.type === 'admiralty') {
      const allocation = fundAdmiraltyCycle(p, id);
      for (const k of MEGA_RESOURCES) {
        cost[k] += allocation[k] ?? 0;
        report.cost[k] += allocation[k] ?? 0;
      }
    }
    const network = GALAXY_NEIGHBORS[id].filter((id) => ownIds.has(id)).length,
      factor = 1 + 0.03 * megaRank(s, 'network') * Math.min(network, 6),
      output = megaRank(s, 'output');
    if (s.type === 'warehouse') {
      give({ supplies: Math.floor((1500 + 1000 * output) * factor) });
      if (s.autoReserve)
        for (const k of MEGA_RESOURCES) {
          const amount = Math.min(
            megaReserveCapacity(s) - s.reserve[k],
            Math.max(0, p.colony.stock[k] - Math.floor(warehouseCapacity(p) * 0.9)),
          );
          report.reserved[k] += amount;
          s.reserve[k] += amount;
          p.colony.stock[k] -= amount;
        }
    }
    if (s.type === 'bank') {
      give({ credits: Math.floor((700 + output * 100) * factor) });
      s.interest = Math.min(
        2_000_000,
        s.interest +
          Math.min(
            2000 + 500 * megaRank(s, 'capacity'),
            Math.floor(s.principal * (0.001 + 0.0001 * output)),
          ),
      );
    }
    if (s.type === 'exchange') {
      give({ credits: Math.floor(800 * factor), data: 40 });
      if (s.order && cycle >= s.cooldown) {
        const quote = megaOrderQuote(s)!;
        if (
          MEGA_RESOURCES.every(
            (k) =>
              !((quote.gain as Partial<Stock>)[k] ?? 0) ||
              p.colony.stock[k] +
                ((quote.gain as Partial<Stock>)[k] ?? 0) -
                ((quote.cost as Partial<Stock>)[k] ?? 0) <=
                warehouseCapacity(p),
          ) &&
          take(quote.cost)
        ) {
          give(quote.gain, false);
          s.cooldown = cycle + Math.max(1, 3 - Math.floor(megaRank(s, 'service') / 5));
        }
      }
    }
    if (s.type === 'tradeHub') {
      give({ credits: Math.floor(1000 * factor), supplies: 150 });
      if (s.shipment && cycle >= s.shipment.due) {
        give(s.shipment.income, false);
        delete s.shipment;
        log(p, `Торговый контракт объекта ${id + 1} доставлен и оплачен.`);
      }
    }
    if (s.type === 'tourism') {
      const safety = Math.max(0, 1 - p.politics.unrest / 100),
        visitors = Math.min(
          100 + 20 * megaRank(s, 'capacity'),
          Math.floor(
            (20 + owned.length * 0.1 + megaRank(s, 'network') * 5) *
              (s.appeal / 100) *
              (p.politics.legitimacy / 100) *
              safety,
          ),
        ),
        food = visitors * (s.tourismMode === 'ecology' ? 1 : 2);
      if (take({ supplies: food })) {
        s.visitors = visitors;
        give({
          credits: Math.floor(
            visitors * (s.tourismMode === 'leisure' ? 50 : 30) * (1 + 0.05 * output),
          ),
          data: s.tourismMode === 'congress' ? visitors * 3 : 0,
        });
        if (s.tourismMode === 'congress' && visitors >= 10) congress++;
        if (cycle % (1 + Math.floor(megaRank(s, 'service') / 3)) === 0)
          s.appeal = Math.max(0, s.appeal - 1);
      } else status('shortfall');
    }
    if (s.type === 'research') {
      const experiment = megaResearchQuote(s, network);
      give({ data: experiment.baseline });
      if (take(experiment.input)) {
        s.researchProgress = (s.researchProgress ?? 0) + 1;
        if (s.researchProgress >= experiment.cycles) {
          give({ data: experiment.publication });
          s.researchProgress = 0;
          log(
            p,
            `Исследовательский комплекс ${id + 1}: опубликована серия экспериментов, +${dysonOutput(p.colony, 'data', experiment.publication)} исследований.`,
          );
        }
      } else status('shortfall');
    }
    if (s.type === 'foundry') {
      give({ credits: 200 });
      if (cycle >= s.cooldown) {
        const batches = 1 + Math.floor(megaRank(s, 'capacity') / 3),
          e = (1 - 0.02 * megaRank(s, 'efficiency')) * batches,
          raw =
            s.recipe === 'alloy'
              ? { ore: 200, credits: 100, supplies: 20 }
              : s.recipe === 'parts'
                ? { alloy: 60, ore: 100, credits: 200 }
                : { parts: 30, supplies: 20 },
          input = Object.fromEntries(
            Object.entries(raw).map(([k, v]) => [k, Math.ceil(v * e)]),
          ),
          f = batches * (1 + 0.03 * output) * factor,
          gain =
            s.recipe === 'alloy'
              ? { alloy: Math.floor(40 * f) }
              : s.recipe === 'parts'
                ? { parts: Math.floor(35 * f) }
                : { ore: Math.floor(150 * f), data: Math.floor(10 * f) };
        if (take(input)) {
          give(gain);
          s.cooldown = cycle + Math.max(1, 3 - Math.floor(megaRank(s, 'service') / 5));
        }
      }
    }
  }
  p.politics.mandate = Math.min(100, p.politics.mandate + Math.min(3, congress));
  return report;
}
