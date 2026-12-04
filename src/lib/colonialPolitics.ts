import { REALM_SYSTEMS_REQUIRED, REALM_BASE_CAPACITY } from './colonialRealmRules.ts';
import type { Empire, SectorState, Technology } from './colonialGalaxy.ts';
import type { Stock } from './colonialGame.ts';
import {
  POLITICAL_NODE_BY_ID,
  POLITICAL_EXPANSION_BP,
  POLITICAL_MODIFIER_LIMITS,
  POLITICAL_RESOURCES,
  politicalSkillCost,
  type PoliticalEffect,
} from './colonialPoliticsCatalog.ts';
export const REALM_COLORS = [
  '#e3b765',
  '#6cc6e8',
  '#b39bea',
  '#74c6a2',
  '#ed9397',
  '#d8cdb0',
  '#8ca9d5',
  '#d99dc4',
  '#a2c773',
  '#e39b69',
  '#79c8c1',
  '#c5b8e7',
] as const;
export const CREST_SYMBOLS = [
  'star',
  'sun',
  'wings',
  'crown',
  'tower',
  'orbit',
  'laurel',
  'diamond',
] as const;
export type RealmIdentity = {
  name: string;
  motto: string;
  color: string;
  crest: {
    shape: 'shield' | 'round' | 'hex';
    division: 'plain' | 'split' | 'chevron' | 'cross';
    symbol: (typeof CREST_SYMBOLS)[number];
    accent: string;
  };
};
export type PublicRealm = {
  slot: number;
  identity: RealmIdentity;
  capital: number;
};
export const FACTIONS = [
  { id: 'citizens', name: 'Гражданский союз', color: '#91c5ae' },
  { id: 'industry', name: 'Промышленные палаты', color: '#dfa47e' },
  { id: 'academy', name: 'Академическое сообщество', color: '#aab4e1' },
  { id: 'frontier', name: 'Колониальные ассамблеи', color: '#b7cc96' },
  { id: 'navy', name: 'Адмиралтейский совет', color: '#89b9d2' },
  { id: 'commerce', name: 'Торговые дома', color: '#d9c391' },
] as const;
export type Faction = (typeof FACTIONS)[number]['id'];
export const CONSTITUTIONS = {
  republic: {
    name: 'Парламентская республика',
    description: `Доверие граждан +8, мандат дополнительно +2/цикл, ёмкость ${REALM_BASE_CAPACITY.republic}.`,
  },
  federation: {
    name: 'Федерация колоний',
    description: `Ёмкость ${REALM_BASE_CAPACITY.federation}; мандат дополнительно +1/цикл.`,
  },
  directorate: {
    name: 'Технократический директорат',
    description:
      `Ёмкость ${REALM_BASE_CAPACITY.directorate}, исследования +5%, гражданское доверие −5; мандат дополнительно +1/цикл.`,
  },
} as const;
export type Constitution = keyof typeof CONSTITUTIONS;
export const LAW_OPTIONS = {
  tax: ['low', 'balanced', 'high'],
  economy: ['market', 'mixed', 'planned'],
  rights: ['autonomy', 'civic', 'centralized'],
} as const;
export const LAW_NAMES: Record<string, string> = {
  low: 'Щадящее налогообложение',
  balanced: 'Сбалансированные налоги',
  high: 'Мобилизационные налоги',
  market: 'Свободный рынок',
  mixed: 'Смешанная экономика',
  planned: 'Плановое распределение',
  autonomy: 'Колониальная автономия',
  civic: 'Гражданская хартия',
  centralized: 'Централизованное управление',
};
export type LawAxis = keyof typeof LAW_OPTIONS;
export const EDICTS = {
  relief: {
    name: 'Гуманитарный коридор',
    resource: 'supplies',
    effect: 'cohesion',
  },
  industry: { name: 'Промышленный заказ', resource: 'ore', effect: 'parts' },
  science: {
    name: 'Академическая программа',
    resource: 'credits',
    effect: 'data',
  },
  frontier: {
    name: 'Колониальный конгресс',
    resource: 'parts',
    effect: 'capacity',
  },
  unity: {
    name: 'Фестиваль единства',
    resource: 'credits',
    effect: 'approval',
  },
  audit: { name: 'Всеобщий аудит', resource: 'data', effect: 'efficiency' },
} as const;
export type Edict = keyof typeof EDICTS;
export function edictCost(id: Edict, systems: number): Partial<Stock> {
  const cost: Partial<Stock> = { credits: 30000 };
  const k = EDICTS[id].resource;
  cost[k] = (cost[k] ?? 0) + 30000 + systems * 50;
  return cost;
}
export type Politics = {
  version: 1;
  identity: RealmIdentity;
  capital: number;
  foundedCycle: number;
  constitution: Constitution;
  learned: string[];
  mandate: number;
  legitimacy: number;
  unrest: number;
  arrears: number;
  budget: 'austere' | 'standard' | 'generous';
  coalition: [Faction, Faction];
  approval: Record<Faction, number>;
  seats: Record<Faction, number>;
  laws: {
    tax: (typeof LAW_OPTIONS.tax)[number];
    economy: (typeof LAW_OPTIONS.economy)[number];
    rights: (typeof LAW_OPTIONS.rights)[number];
  };
  proposal?: {
    axis: LawAxis;
    value: string;
    progress: number;
    startedCycle: number;
  };
  lawReadyCycle: number;
  electionCycle: number;
  edictReady: Partial<Record<Edict, number>>;
  edicts: { id: Edict; until: number }[];
  petition?: {
    faction: Faction;
    due: number;
    resource: (typeof POLITICAL_RESOURCES)[number];
  };
  petitionReady: number;
  log: { cycle: number; text: string }[];
};
export type PoliticalCommand =
  | {
      op: 'realmFound';
      identity: RealmIdentity;
      capital: number;
      constitution: Constitution;
    }
  | { op: 'realmIdentity'; identity: RealmIdentity }
  | { op: 'politicalLearn'; node: string }
  | { op: 'politicalLaw'; axis: LawAxis; value: string }
  | { op: 'politicalCoalition'; factions: [Faction, Faction] }
  | { op: 'politicalBudget'; budget: Politics['budget'] }
  | { op: 'politicalEdict'; edict: Edict; enabled: boolean }
  | { op: 'politicalPetition'; choice: 'invest' | 'mediate' | 'refuse' };
const int = (v: unknown, max: number) =>
  Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= max;
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const scalar = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const exact = (v: object, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
export function validIdentity(v: unknown): v is RealmIdentity {
  if (!v || typeof v !== 'object' || !exact(v, ['name', 'motto', 'color', 'crest'])) return false;
  const x = v as RealmIdentity,
    c = x.crest;
  return (
    typeof x.name === 'string' &&
    x.name === x.name.trim() &&
    x.name.length >= 3 &&
    x.name.length <= 40 &&
    !/[<>\u0000-\u001f\u007f]/.test(x.name) &&
    typeof x.motto === 'string' &&
    x.motto.length <= 80 &&
    !/[<>\u0000-\u001f\u007f]/.test(x.motto) &&
    typeof x.color === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(x.color) &&
    !!c &&
    typeof c === 'object' &&
    exact(c, ['shape', 'division', 'symbol', 'accent']) &&
    ['shield', 'round', 'hex'].includes(c.shape) &&
    ['plain', 'split', 'chevron', 'cross'].includes(c.division) &&
    CREST_SYMBOLS.some((k) => k === c.symbol) &&
    typeof c.accent === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(c.accent) &&
    c.accent !== x.color
  );
}
export function validPolitics(v: unknown): v is Politics | undefined {
  try {
    return validatePolitics(v);
  } catch {
    return false;
  }
}
function validatePolitics(v: unknown): v is Politics | undefined {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object') return false;
  const x = v as Politics;
  return (
    x.version === 1 &&
    validIdentity(x.identity) &&
    int(x.capital, 26109) &&
    int(x.foundedCycle, 1e9) &&
    Object.hasOwn(CONSTITUTIONS, x.constitution) &&
    Array.isArray(x.learned) &&
    x.learned.length <= 420 &&
    new Set(x.learned).size === x.learned.length &&
    x.learned.every(
      (id) =>
        POLITICAL_NODE_BY_ID.has(id) &&
        POLITICAL_NODE_BY_ID.get(id)!.parents.every((p) => x.learned.includes(p)),
    ) &&
    scalar(x.mandate, 100) &&
    int(x.legitimacy, 100) &&
    int(x.unrest, 100) &&
    int(x.arrears, 144) &&
    ['austere', 'standard', 'generous'].includes(x.budget) &&
    Array.isArray(x.coalition) &&
    x.coalition.length === 2 &&
    new Set(x.coalition).size === 2 &&
    x.coalition.every((f) => FACTIONS.some((v) => v.id === f)) &&
    record(x.approval) &&
    exact(
      x.approval,
      FACTIONS.map((f) => f.id),
    ) &&
    record(x.seats) &&
    exact(
      x.seats,
      FACTIONS.map((f) => f.id),
    ) &&
    FACTIONS.every((f) => int(x.approval[f.id], 100) && int(x.seats[f.id], 100)) &&
    Object.values(x.seats).reduce((a, b) => a + b, 0) === 100 &&
    record(x.laws) &&
    exact(x.laws, Object.keys(LAW_OPTIONS)) &&
    Object.entries(LAW_OPTIONS).every(([axis, values]) =>
      (values as readonly string[]).includes(x.laws[axis as LawAxis]),
    ) &&
    (x.proposal === undefined ||
      (record(x.proposal) &&
        exact(x.proposal, ['axis', 'value', 'progress', 'startedCycle']) &&
        Object.hasOwn(LAW_OPTIONS, x.proposal.axis) &&
        (LAW_OPTIONS[x.proposal.axis] as readonly string[]).includes(x.proposal.value) &&
        scalar(x.proposal.progress, 3) &&
        x.proposal.progress < 3 &&
        int(x.proposal.startedCycle, 1e9))) &&
    int(x.lawReadyCycle, 1e9) &&
    int(x.electionCycle, 1e9) &&
    record(x.edictReady) &&
    Object.entries(x.edictReady).every(([k, v]) => Object.hasOwn(EDICTS, k) && int(v, 1e9)) &&
    Array.isArray(x.edicts) &&
    x.edicts.length <= 3 &&
    new Set(x.edicts.map((e) => e.id)).size === x.edicts.length &&
    x.edicts.every((e) => Object.hasOwn(EDICTS, e.id) && int(e.until, 1e9)) &&
    (x.petition === undefined ||
      (record(x.petition) &&
        exact(x.petition, ['faction', 'due', 'resource']) &&
        FACTIONS.some((f) => f.id === x.petition!.faction) &&
        int(x.petition.due, 1e9) &&
        POLITICAL_RESOURCES.includes(x.petition.resource))) &&
    int(x.petitionReady, 1e9) &&
    Array.isArray(x.log) &&
    x.log.length <= 36 &&
    x.log.every((e) => int(e.cycle, 1e9) && typeof e.text === 'string' && e.text.length <= 400)
  );
}
/** Gate uses CURRENT authoritative world ownership and the entire base catalogs, not client counters. */
export function realmRequirements(
  p: Empire,
  owned: number,
  tech: Record<string, { max: number }>,
  skills: Record<string, { max: number }>,
) {
  const research = Object.keys(tech).filter(
      (k) => (p.tech[k as Technology] ?? 0) >= tech[k].max,
    ).length,
    coordinator = Object.keys(skills).filter(
      (k) => (p.skills?.[k as keyof NonNullable<Empire['skills']>] ?? 0) >= skills[k].max,
    ).length;
  return {
    owned,
    research,
    researchTotal: Object.keys(tech).length,
    coordinator,
    coordinatorTotal: Object.keys(skills).length,
    ready:
      owned >= REALM_SYSTEMS_REQUIRED &&
      research === Object.keys(tech).length &&
      coordinator === Object.keys(skills).length,
  };
}
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
function note(s: Politics, cycle: number, text: string) {
  s.log = [{ cycle, text }, ...s.log].slice(0, 36);
}
function spend(p: Empire, cost: Partial<Stock>) {
  if (POLITICAL_RESOURCES.some((k) => p.colony.stock[k] < (cost[k] ?? 0)))
    throw Error('Недостаточно ресурсов для государственного решения.');
  for (const k of POLITICAL_RESOURCES) p.colony.stock[k] -= cost[k] ?? 0;
}
function mandate(s: Politics, n: number) {
  if (s.mandate < n) throw Error(`Нужно ${n} мандата.`);
  s.mandate -= n;
}
export const FOUNDING_COST: Stock = {
  credits: 500000,
  ore: 100000,
  alloy: 100000,
  parts: 100000,
  supplies: 300000,
  data: 10000,
};
export function politicalModifiers(p: Pick<Empire, 'politics'>) {
  const s = p.politics;
  const out: Record<PoliticalEffect, number> = {
    credits: 0,
    ore: 0,
    alloy: 0,
    parts: 0,
    supplies: 0,
    data: 0,
    capacity: 0,
    cohesion: 0,
    mandate: 0,
    debate: 0,
    efficiency: 0,
    approval: 0,
  };
  if (!s) return out;
  for (const id of s.learned) {
    const n = POLITICAL_NODE_BY_ID.get(id)!;
    if (n) out[n.effect] += n.amount;
  }
  for (const e of s.edicts)
    if (e.until > 0)
      out[EDICTS[e.id].effect] += e.id === 'frontier' ? 80 : e.id === 'relief' ? 12 : 8;
  for (const k of POLITICAL_RESOURCES)
    out[k] = Math.min(POLITICAL_MODIFIER_LIMITS.resource, out[k]);
  out.efficiency = Math.min(POLITICAL_MODIFIER_LIMITS.efficiency, out.efficiency);
  out.approval = Math.min(POLITICAL_MODIFIER_LIMITS.approval, out.approval);
  out.cohesion = Math.min(POLITICAL_MODIFIER_LIMITS.cohesion, out.cohesion);
  out.debate = Math.min(POLITICAL_MODIFIER_LIMITS.debate, Math.round(out.debate * 1e6) / 1e6);
  out.mandate = Math.min(POLITICAL_MODIFIER_LIMITS.mandate, out.mandate);
  if (s.constitution === 'directorate') out.data += 5;
  if (s.laws.tax === 'high') out.credits += 12;
  if (s.laws.tax === 'low') out.credits -= 8;
  if (s.laws.economy === 'planned') {
    out.alloy += 8;
    out.parts += 8;
    out.credits -= 8;
  }
  if (s.laws.economy === 'market') {
    out.credits += 8;
    out.supplies -= 5;
  }
  return out;
}
/** Current controlled systems only; empty influence territory and former conquests do not count. */
export function politicalCapacityBreakdown(p: Empire, systems = REALM_SYSTEMS_REQUIRED) {
  const s = p.politics;
  const base = !s
      ? 0
      : REALM_BASE_CAPACITY[s.constitution],
    institutions = s ? politicalModifiers(p).capacity : 0,
    rights = !s
      ? 0
      : s.laws.rights === 'autonomy' ? 80 : s.laws.rights === 'centralized' ? -40 : 0,
    basisPoints = !s ? 0 : Math.min(
      POLITICAL_MODIFIER_LIMITS.expansionBasisPoints,
      [...new Set(s.learned)].reduce((sum, id) => {
        const node = POLITICAL_NODE_BY_ID.get(id);
        return sum + (node ? POLITICAL_EXPANSION_BP[node.branch] ?? 0 : 0);
      }, 0),
    ),
    expansionSystems = Number.isFinite(systems)
      ? Math.max(0, Math.floor(systems) - REALM_SYSTEMS_REQUIRED) : 0,
    expansion = Math.floor(expansionSystems * basisPoints / 10000);
  return {
    base, institutions, rights, basisPoints, expansionSystems, expansion,
    total: base + institutions + rights + expansion,
  };
}
export function politicalCapacity(p: Empire, systems = REALM_SYSTEMS_REQUIRED) {
  return politicalCapacityBreakdown(p, systems).total;
}
export function politicalUpkeep(p: Empire, systems: number): Stock {
  const s = p.politics;
  if (!s) return { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  const factor = 1 - politicalModifiers(p).efficiency / 100,
    n = s.learned.length,
    b = s.budget === 'generous' ? 2 : s.budget === 'austere' ? 0.5 : 1;
  const out: Stock = {
    credits: Math.ceil((systems * 8 + n * 8) * b * factor),
    ore: 0,
    alloy: 0,
    parts: Math.ceil(n * 0.2 * factor),
    supplies: Math.ceil(systems * b),
    data: Math.ceil((n * 0.5 + systems * 0.1) * factor),
  };
  for (const e of s.edicts)
    out[EDICTS[e.id].resource] += Math.ceil(systems * (e.id === 'science' ? 20 : 3));
  return out;
}
/** Additional yield applies only to regular gross income, never stock, returns or rewards. */
export function politicalYield(p: Empire, systems: number, gross: Stock): Stock {
  const s = p.politics,
    out: Stock = {
      credits: 0,
      ore: 0,
      alloy: 0,
      parts: 0,
      supplies: 0,
      data: 0,
    };
  if (!s) return out;
  const m = politicalModifiers(p),
    pressure = Math.min(25, Math.max(0, systems - politicalCapacity(p, systems)) / 12),
    instability = Math.min(30, s.unrest * 0.25 + (s.arrears ? 8 : 0));
  for (const k of POLITICAL_RESOURCES)
    out[k] = Math.floor(
      (Math.max(0, gross[k]) * Math.max(-45, m[k] - pressure - instability)) / 100,
    );
  return out;
}
export function lawVotes(s: Politics, axis: LawAxis, value: string) {
  return FACTIONS.reduce((n, f) => {
    const supports =
      axis === 'tax'
        ? value === 'low'
          ? ['citizens', 'commerce']
          : value === 'high'
            ? ['navy', 'frontier']
            : ['academy', 'industry', 'citizens']
        : axis === 'economy'
          ? value === 'market'
            ? ['commerce', 'industry']
            : value === 'planned'
              ? ['navy', 'frontier']
              : ['citizens', 'academy', 'industry']
          : value === 'autonomy'
            ? ['frontier', 'commerce']
            : value === 'centralized'
              ? ['navy', 'industry']
              : ['citizens', 'academy'];
    const willing = supports.includes(f.id) || s.approval[f.id] >= 70;
    return n + (willing ? s.seats[f.id] : 0);
  }, 0);
}
export function applyPoliticalCommand(
  p: Empire,
  c: PoliticalCommand,
  owned: Pick<SectorState, 'id'>[],
  catalogs: {
    tech: Record<string, { max: number }>;
    skills: Record<string, { max: number }>;
  },
) {
  const cycle = p.colony.cycle;
  if (c.op === 'realmFound') {
    if (p.politics) throw Error('Держава уже учреждена.');
    if (!realmRequirements(p, owned.length, catalogs.tech, catalogs.skills).ready)
      throw Error(
        `Нужно ${REALM_SYSTEMS_REQUIRED} своих систем, все базовые технологии и все навыки координатора максимального ранга.`,
      );
    if (!owned.some((s) => s.id === c.capital))
      throw Error('Столица должна находиться в вашей системе.');
    if (!validIdentity(c.identity) || !Object.hasOwn(CONSTITUTIONS, c.constitution))
      throw Error('Некорректные символы державы.');
    spend(p, FOUNDING_COST);
    p.politics = {
      version: 1,
      identity: structuredClone(c.identity),
      capital: c.capital,
      foundedCycle: cycle,
      constitution: c.constitution,
      learned: [],
      mandate: 60,
      legitimacy: 65,
      unrest: 10,
      arrears: 0,
      budget: 'standard',
      coalition: ['citizens', 'academy'],
      approval: Object.fromEntries(FACTIONS.map((f) => [f.id, 55])) as Politics['approval'],
      seats: {
        citizens: 24,
        industry: 18,
        academy: 18,
        frontier: 16,
        navy: 12,
        commerce: 12,
      },
      laws: { tax: 'balanced', economy: 'mixed', rights: 'civic' },
      lawReadyCycle: cycle,
      electionCycle: cycle + 24,
      edictReady: {},
      edicts: [],
      petitionReady: cycle + 12,
      log: [],
    };
    note(p.politics, cycle, 'Учреждена держава. Принята временная гражданская хартия.');
    return 'Учредительный конвент завершён. Держава создана.';
  }
  const s = p.politics;
  if (!s) throw Error('Сначала создайте державу.');
  if (c.op === 'realmIdentity') {
    if (!validIdentity(c.identity)) throw Error('Некорректный герб или цвет.');
    spend(p, { credits: 25000, data: 5000 });
    s.identity = structuredClone(c.identity);
    note(s, cycle, 'Обновлены название и государственные символы.');
  }
  if (c.op === 'politicalLearn') {
    const n = POLITICAL_NODE_BY_ID.get(c.node);
    if (!n || s.learned.includes(c.node)) throw Error('Реформа не найдена или уже принята.');
    if (!n.parents.every((id) => s.learned.includes(id)))
      throw Error('Сначала примите предыдущие реформы этой ветви.');
    if (s.legitimacy < 30) throw Error('Для институциональной реформы нужна легитимность 30.');
    spend(p, politicalSkillCost(n, s.learned.length, owned.length));
    s.learned.push(c.node);
    note(s, cycle, `Принята реформа: ${n.name}.`);
  }
  if (c.op === 'politicalLaw') {
    if (s.proposal || cycle < s.lawReadyCycle)
      throw Error('Палата занята или находится на парламентских каникулах.');
    if (
      !Object.hasOwn(LAW_OPTIONS, c.axis) ||
      !(LAW_OPTIONS[c.axis] as readonly string[]).includes(c.value) ||
      s.laws[c.axis] === c.value
    )
      throw Error('Выберите другой допустимый закон.');
    mandate(s, 20);
    spend(p, { credits: 20000 + owned.length * 100, data: 10000 });
    s.proposal = {
      axis: c.axis,
      value: c.value,
      progress: 0,
      startedCycle: cycle,
    };
    note(s, cycle, `Внесён закон: ${LAW_NAMES[c.value]}. Нужны 51 голос и три чтения.`);
  }
  if (c.op === 'politicalCoalition') {
    if (
      c.factions[0] === c.factions[1] ||
      c.factions.some((f) => !FACTIONS.some((v) => v.id === f))
    )
      throw Error('В коалиции нужны две разные группы.');
    if (c.factions.every((f) => s.coalition.includes(f))) throw Error('Эта коалиция уже работает.');
    mandate(s, 15);
    spend(p, { credits: 15000 });
    s.coalition = [...c.factions];
    s.legitimacy = clamp(s.legitimacy - 5);
    note(s, cycle, 'Сформирована новая правящая коалиция.');
  }
  if (c.op === 'politicalBudget') {
    if (!['austere', 'standard', 'generous'].includes(c.budget) || s.budget === c.budget)
      throw Error('Этот бюджет уже действует или недоступен.');
    mandate(s, 5);
    s.budget = c.budget;
    note(
      s,
      cycle,
      `Режим финансирования: ${c.budget === 'austere' ? 'экономия' : c.budget === 'generous' ? 'социальные инвестиции' : 'стандарт'}.`,
    );
  }
  if (c.op === 'politicalEdict') {
    if (!Object.hasOwn(EDICTS, c.edict)) throw Error('Неизвестный указ.');
    if (!c.enabled) {
      if (!s.edicts.some((e) => e.id === c.edict)) throw Error('Этот указ не действует.');
      s.edicts = s.edicts.filter((e) => e.id !== c.edict);
    } else {
      if (
        s.edicts.length >= 3 ||
        s.edicts.some((e) => e.id === c.edict) ||
        cycle < (s.edictReady[c.edict] ?? 0)
      )
        throw Error('Лимит трёх указов или восстановление программы.');
      mandate(s, 25);
      spend(p, edictCost(c.edict, owned.length));
      s.edicts.push({ id: c.edict, until: cycle + 6 });
      s.edictReady[c.edict] = cycle + 18;
    }
    note(
      s,
      cycle,
      `Указ «${EDICTS[c.edict].name}»: ${c.enabled ? 'введён на 6 циклов' : 'отменён без возврата затрат'}.`,
    );
  }
  if (c.op === 'politicalPetition') {
    const event = s.petition;
    if (!event) throw Error('Нет открытого обращения.');
    if (c.choice === 'invest') {
      spend(p, {
        credits: owned.length * 200,
        [event.resource]: owned.length * 100,
      });
      s.approval[event.faction] = clamp(s.approval[event.faction] + 20);
      s.legitimacy = clamp(s.legitimacy + 8);
      s.unrest = clamp(s.unrest - 12);
    } else if (c.choice === 'mediate') {
      mandate(s, 30);
      s.approval[event.faction] = clamp(s.approval[event.faction] + 8);
      s.unrest = clamp(s.unrest - 5);
    } else if (c.choice === 'refuse') {
      s.approval[event.faction] = clamp(s.approval[event.faction] - 12);
      s.unrest = clamp(s.unrest + 10);
    } else throw Error('Неизвестное решение.');
    note(
      s,
      cycle,
      `Обращение группы «${FACTIONS.find((f) => f.id === event.faction)!.name}»: ${c.choice === 'invest' ? 'профинансировано' : c.choice === 'mediate' ? 'достигнут компромисс' : 'отклонено'}.`,
    );
    delete s.petition;
  }
  return 'Государственное решение сохранено.';
}
/** One authoritative economic tick. No wall-clock timers in political state. */
export function advancePolitics(p: Empire, systems: number) {
  const s = p.politics;
  if (!s) return;
  const cycle = p.colony.cycle;
  const cost = politicalUpkeep(p, systems),
    funded = POLITICAL_RESOURCES.every((k) => p.colony.stock[k] >= cost[k]);
  if (funded) {
    spend(p, cost);
    s.arrears = 0;
  } else {
    s.arrears = Math.min(144, s.arrears + 1);
    s.legitimacy = clamp(s.legitimacy - 4);
    s.unrest = clamp(s.unrest + 5);
    if (s.edicts.length) {
      s.edicts = [];
      note(s, cycle, 'Необеспеченные бюджетом указы отменены; срок восстановления сохранён.');
    }
    if (s.arrears === 1)
      note(
        s,
        cycle,
        'Бюджет не обеспечен. Частичного списания и отрицательного долга нет; растут недовольство и штраф выпуска.',
      );
  }
  const m = politicalModifiers(p),
    representation = s.coalition.reduce((n, f) => n + s.seats[f], 0),
    incoherent =
      s.coalition.includes('navy') && s.coalition.includes('citizens')
        ? 12
        : s.coalition.includes('industry') && s.coalition.includes('frontier')
          ? 8
          : 0;
  for (const f of FACTIONS) {
    let target =
      55 +
      m.approval +
      (s.budget === 'generous' ? 10 : s.budget === 'austere' ? -10 : 0) +
      (s.coalition.includes(f.id) ? 5 : 0);
    if (f.id === 'citizens')
      target +=
        (s.laws.tax === 'high' ? -15 : s.laws.tax === 'low' ? 12 : 0) +
        (s.constitution === 'republic' ? 8 : s.constitution === 'directorate' ? -5 : 0);
    if (f.id === 'commerce')
      target += s.laws.economy === 'market' ? 15 : s.laws.economy === 'planned' ? -15 : 0;
    if (f.id === 'frontier')
      target += s.laws.rights === 'autonomy' ? 15 : s.laws.rights === 'centralized' ? -15 : 0;
    if (f.id === 'industry') target += s.laws.economy === 'planned' ? 10 : 0;
    if (f.id === 'navy') target += s.laws.rights === 'centralized' ? 10 : 0;
    s.approval[f.id] = clamp(s.approval[f.id] + Math.sign(target - s.approval[f.id]));
  }
  const targetLegit = clamp(
    35 + representation * 0.5 - incoherent - s.unrest * 0.15 + (s.budget === 'generous' ? 5 : 0),
  );
  s.legitimacy = clamp(s.legitimacy + Math.sign(targetLegit - s.legitimacy));
  const targetUnrest = clamp(
    (s.laws.tax === 'high' ? 25 : 8) +
      (s.budget === 'austere' ? 15 : 0) +
      Math.max(0, systems - politicalCapacity(p, systems)) * 0.08 -
      m.cohesion +
      (s.arrears ? 30 : 0),
  );
  s.unrest = clamp(s.unrest + Math.sign(targetUnrest - s.unrest));
  s.mandate = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (s.mandate +
          2 +
          (s.constitution === 'republic' ? 2 : 1) +
          m.mandate -
          (s.legitimacy < 30 ? 3 : 0)) *
          1000,
      ) / 1000,
    ),
  );
  if (s.proposal) {
    const v = lawVotes(s, s.proposal.axis, s.proposal.value);
    if (s.legitimacy >= 40 && v >= 51) {
      s.proposal.progress = Math.round((s.proposal.progress + 1 + m.debate) * 1e6) / 1e6;
      if (s.proposal.progress >= 3) {
        const { axis, value } = s.proposal;
        (s.laws as Record<string, string>)[axis] = value;
        note(s, cycle, `Принят закон: ${LAW_NAMES[value]}.`);
        delete s.proposal;
        s.lawReadyCycle = cycle + 6;
      }
    }
    if (s.proposal && cycle - s.proposal.startedCycle >= 12) {
      note(s, cycle, 'Законопроект не набрал согласия за 12 циклов. Затраты не возвращаются.');
      delete s.proposal;
      s.lawReadyCycle = cycle + 6;
      s.legitimacy = clamp(s.legitimacy - 5);
    }
  }
  if (cycle >= s.electionCycle) {
    const weights = FACTIONS.map((f) =>
        Math.max(
          1,
          s.approval[f.id] +
            (f.id === 'frontier'
              ? Math.min(40, systems / 10)
              : f.id === 'academy'
                ? s.learned.filter((id) => id.startsWith('science-')).length
                : 0),
        ),
      ),
      total = weights.reduce((a, b) => a + b, 0);
    const raw = weights.map((w) => (w / total) * 100),
      seats = raw.map(Math.floor);
    let remaining = 100 - seats.reduce((a, b) => a + b, 0);
    const order = raw
      .map((n, i) => ({ i, r: n - seats[i] }))
      .sort((a, b) => b.r - a.r || a.i - b.i);
    for (const e of order) if (remaining-- > 0) seats[e.i]++;
    FACTIONS.forEach((f, i) => (s.seats[f.id] = seats[i]));
    s.electionCycle = cycle + 24;
    note(
      s,
      cycle,
      'Завершён конгресс: 100 мест распределены по поддержке и представительству колоний.',
    );
  }
  if (s.petition && cycle >= s.petition.due) {
    s.approval[s.petition.faction] = clamp(s.approval[s.petition.faction] - 12);
    s.unrest = clamp(s.unrest + 10);
    note(s, cycle, 'Срок обращения истёк без решения. Доверие инициаторов снижено.');
    delete s.petition;
  }
  if (!s.petition && cycle >= s.petitionReady) {
    const faction = [...FACTIONS].sort(
      (a, b) => s.approval[a.id] - s.approval[b.id] || a.id.localeCompare(b.id),
    )[0].id;
    s.petition = {
      faction,
      due: cycle + 6,
      resource:
        faction === 'academy'
          ? 'data'
          : faction === 'industry'
            ? 'alloy'
            : faction === 'navy'
              ? 'parts'
              : 'supplies',
    };
    s.petitionReady = cycle + 18;
    note(
      s,
      cycle,
      `Поступило обращение: ${FACTIONS.find((f) => f.id === faction)!.name}. Ответ ожидается за 6 циклов.`,
    );
  }
  s.edicts = s.edicts.filter((e) => e.until > cycle);
}
