import {
  applyAdmiraltyCommand,
  advanceAdmiraltyShift,
  settleAdmiraltyEvents,
} from './colonialAdmiralty.ts';
import {
  validAdmiralty,
  isAdmiraltyCommand,
  type Admiralty,
  type AdmiraltyCommand,
} from './colonialAdmiraltyRules.ts';
import {
  validStateMegas,
  reconcileStateMegas,
  applyMegaCommand,
  advanceStateMegas,
  emptyMegaStock,
  isMegaCommand,
  type MegaCommand,
  type StateMegas,
} from './colonialStateMegas.ts';
import {
  validPolitics,
  applyPoliticalCommand,
  advancePolitics,
  politicalYield,
  politicalUpkeep,
  type Politics,
  type PoliticalCommand,
  type PublicRealm,
} from './colonialPolitics.ts';
import {
  freshOperations,
  validOperations,
  settleOperations,
  availableForFlotilla,
  operationRoute,
  manifestCount,
  MAX_FLOTILLAS,
  type Operations,
} from './colonialFlotillas.ts';
import { warehouseCapacity, EXPANSION_WAVE } from './colonialCapacity.ts';
import {
  freshExploration,
  validExploration,
  advanceScouts,
  scoutCapacity,
  SCOUT_COST,
  SCOUT_BUILD_SHIFTS,
  surveyDiscount,
  pirateAt,
  RELIC_IDS,
  RELIC_ACTIVE_SHIFTS,
  RELIC_COOLDOWN_SHIFTS,
  type Exploration,
} from './colonialExploration.ts';
import { NAVY_RESEARCH, navyBonuses } from './colonialNavyResearch.ts';
import {
  fleetAway,
  fleetInTransit,
  fleetTravelRoute,
  fleetTravelQuote,
  settleFleetVoyage,
} from './colonialFleetManeuvers.ts';
import {
  COMMANDER_TALENTS,
  validBattleOrders,
  type CommanderTalent,
  type BattleOrders,
} from './colonialTacticalBattle.ts';
import {
  administrationRules,
  administrationBuildingWork,
  type AdministrationWork,
} from './colonialAdministration.ts';
import {
  selectedTaskForce,
  applyTaskForceLosses,
  fleetAvailable,
  fleetDefenseShips,
  fleetSupplyRoute,
  type FleetPlan,
} from './colonialFleetOrders.ts';
import { influenceIncome, type InfluenceRow } from './colonialSectors.ts';
import {
  outpostIncome,
  outpostRank,
  outpostModuleCost,
  validOutposts,
  type Outposts,
  type OutpostModule,
} from './colonialOutposts.ts';
import { FRONTIER_RESEARCH, frontierYield } from './colonialFrontier.ts';
import { industryColony } from './colonialIndustry.ts';
import {
  recordAchievements,
  countAchievement,
  validAchievementProgress,
  type AchievementProgress,
} from './colonialAchievements.ts';
import {
  planExpedition,
  settleExpeditionReturns,
  validExpeditions,
  type ExpeditionState,
  type ExpeditionMission,
} from './colonialExpeditions.ts';
import {
  ADVANCED_RESEARCH,
  researchDependencies,
  advancedResearchCost,
} from './colonialResearchRules.ts';
import {
  EMPIRE_SKILLS,
  skillRank,
  empireSkillPoints,
  empireSkillRequirements,
  type EmpireSkill,
} from './colonialEmpireSkills.ts';
import { dysonReady, investDyson, dysonBonus, dysonProduction } from './colonialMegastructures.ts';
import {
  freshFleet,
  validFleet,
  SHIPS,
  spendFleet,
  advanceFleet,
  fleetBattle,
  fleetCount,
  commanderLevel,
  shipyardOperational,
  type Fleet,
  type Ship,
  type Specialty,
} from './colonialFleet.ts';
/** Persistent universe v3. Shared, deterministic rules; ownership is committed in SQL. */
import {
  newGame,
  play,
  restoreGame,
  productionReport,
  powerReport,
  upkeepReport,
  BUILDINGS,
  type Action,
  type GameState,
  type Stock,
  type Resource,
} from './colonialGame.ts';
export const GALAXY_RULES = 3;
import {
  GALAXY,
  GALAXY_SIZE,
  GALAXY_NEIGHBORS,
  adjacent,
  SPECIAL_POINTS,
} from './colonialGalaxyMap.ts';
export {
  GALAXY,
  GALAXY_SIZE,
  GALAXY_RADIUS,
  GALAXY_ARMS,
  CORE_ID,
  CORE_ROUTES,
  ARM_CROSSINGS,
  systemName,
  GALAXY_ROUTES,
  GALAXY_NEIGHBORS,
  STARTER_IDS,
  MAX_WORLD_PLAYERS,
  adjacent,
  systemPosition,
  SPECIAL_POINTS,
} from './colonialGalaxyMap.ts';
export type { Sector } from './colonialGalaxyMap.ts';
export const GALAXY_SAVE_KEY = 'edrc-colonial-galaxy-v3';
export const SHIFT_MS = 10 * 60 * 1000;
export const EXPEDITION_MS = 60000;
export const SHIELD_MS = 10 * 60000;
export const MAX_TERRITORIES = 8;
export const ADMINISTRATION_SHIFTS = 6;
export const TECH = {
  economy: {
    name: 'Экономика',
    description: '+5 кредитов за смену и ранг.',
    max: 10,
  },
  fleet: {
    name: 'Экспедиционный флот',
    description: '+1 к доступной силе атаки.',
    max: 5,
  },
  expansion: {
    name: 'Автономная экспансия',
    description:
      'После 8 владений: без лимита территорий. Базово раз в 6 смен основывает соседний свободный форпост без соперников поблизости за обычную стоимость. Маршрутизаторы ускоряют цикл, снабжение снижает цену, модульные форпосты повышают стартовую инфраструктуру. Стартовые маяки исключены.',
    max: 1,
  },
  logistics: {
    name: 'Логистика',
    description: '+1 снабжения с каждого форпоста за смену и ранг.',
    max: 10,
  },
  dyson: {
    name: 'Звёздная инженерия',
    description:
      'Открывает Сферу Дайсона. Нужны шахта, металлургия, верфь, гидропоника и лаборатория уровня 5.',
    max: 1,
  },
  shipyard: {
    name: 'Корабельная архитектура',
    description: 'Фрегаты I, крейсеры III, носители V, мегакорабли VIII.',
    max: 8,
  },
  weapons: {
    name: 'Корабельное вооружение',
    description: '+8% ударной мощи за уровень.',
    max: 10,
  },
  armor: {
    name: 'Композитная броня',
    description: '+8% защиты и стойкости за уровень.',
    max: 10,
  },
  administration: {
    name: 'Компьютерное администрирование',
    description:
      'Создаёт администратора. Нужен дата-центр: раз в 6 рабочих смен улучшает инфраструктуру своего форпоста до III за обычную стоимость. Начинает с наименее развитых.',
    max: 1,
  },
  ...ADVANCED_RESEARCH,
} as const;
export type Technology = keyof typeof TECH;
export const BADGES = {
  foundation: {
    name: 'Первая колония',
    text: 'Ввести первый промышленный объект.',
  },
  merchant: {
    name: 'Торговый караван',
    text: 'Дождаться прибытия закупленного груза.',
  },
  pioneer: { name: 'Звёздный рубеж', text: 'Занять свободную систему.' },
  conqueror: { name: 'Новый порядок', text: 'Захватить чужой форпост.' },
  builder: { name: 'Мегаструктура', text: 'Улучшить объект до уровня 3.' },
  scientist: { name: 'Научный прорыв', text: 'Изучить первую технологию.' },
  industrialist: {
    name: 'Замкнутый цикл',
    text: 'Одновременно иметь шахту, металлургию, верфь и лабораторию.',
  },
  veteran: { name: 'Долгая история', text: 'Развивать колонию 100 смен.' },
} as const;
export type Badge = keyof typeof BADGES;
export type Empire = {
  schema: 3;
  rules: 3;
  politics?: Politics;
  megaprojects?: StateMegas;
  xp: number;
  wins: number;
  bestScore: number;
  visible: boolean;
  colony: GameState;
  tech: Record<Technology, number>;
  outposts?: Outposts;
  skills?: Partial<Record<EmpireSkill, number>>;
  expeditions?: ExpeditionState;
  achievementProgress?: AchievementProgress;
  /** Systems already rewarded or owned before this reward was introduced. Per world. */
  colonizationRewards?: number[];
  badges: Badge[];
  legacyBadges: string[];
  lastAdvanceAt: number;
  expeditionReadyAt: number;
  reliefAt: number;
  captures: number;
  fleet?: Fleet;
  exploration?: Exploration;
  operations?: Operations;
  admiralty?: Admiralty;
  relayRemainder?: Partial<Stock>;
  administrationProgress?: number;
  expansionProgress?: number;
  expansionBoomProgress?: number;
  expansionUnlocked?: boolean;
  expansionPaused?: boolean;
};
export type EmpireAccount = {
  version: number;
  profile: Empire;
  nextShiftAt?: number;
};
export type SectorState = {
  id: number;
  owner: string | null;
  garrison: number;
  development?: number;
  shieldUntil: number;
  version: number;
};
export type PublicSector = {
  realm?: PublicRealm;
  pirate?: boolean;
  pirateGroup?: number;
  id: number;
  relation: 'neutral' | 'own' | 'rival';
  name: string;
  color: number;
  garrison: number;
  development?: number;
  shieldUntil: number;
  version: number;
};
export type GalaxyRank = {
  rank: number;
  name: string;
  score: number;
  territories: number;
  level: number;
  isYou: boolean;
  color: number;
};
export type GalaxyWorld = {
  /** Public positions only; no participant IDs, orders or ship manifests. */
  battles?: number[];
  revision: number;
  sectors: PublicSector[];
  leaderboard: GalaxyRank[];
  events: { sector: number; kind: string; at: string }[];
  serverTime: number;
};
export type EmpireCommand =
  | AdmiraltyCommand
  | MegaCommand
  | PoliticalCommand
  | {
      op: 'action';
      action: Exclude<
        Action,
        { type: 'commission' } | { type: 'convoy'; cargo: 'alloy' | 'supplies' }
      >;
    }
  | { op: 'dyson'; resource: Resource; amount: number }
  | { op: 'ship'; ship: Ship; quantity: number }
  | { op: 'recruit'; specialty: Specialty }
  | { op: 'fleetPlan'; plan: FleetPlan }
  | { op: 'navyResearch'; research: string }
  | {
      op: 'flotillaCreate';
      name: string;
      sector: number;
      ships: import('./colonialFleetOrders.ts').ShipManifest;
      formation: import('./colonialFleetOrders.ts').Formation;
      commander: number | null;
    }
  | { op: 'flotillaMove'; id: number; sector: number }
  | { op: 'flotillaBattle'; id: number; sector: number }
  | { op: 'flotillaDisband'; id: number }
  | { op: 'fleetMove'; sector: number }
  | { op: 'scoutBuild'; sector: number }
  | {
      op: 'scoutOrder';
      id: number;
      mode: 'explore' | 'recall' | 'pause' | 'scrap';
    }
  | { op: 'fleetTactics'; tactics: BattleOrders }
  | { op: 'commanderTalent'; id: number; talent: CommanderTalent }
  | { op: 'commander'; id: number; mode: 'assign' | 'train' }
  | { op: 'battle'; sector: number }
  | { op: 'outpost'; sector: number; module: OutpostModule }
  | { op: 'research'; tech: Technology }
  | { op: 'skill'; skill: EmpireSkill }
  | { op: 'expedition'; mission: ExpeditionMission }
  | { op: 'visibility'; visible: boolean }
  | { op: 'relief' }
  | { op: 'expansion'; paused: boolean }
  | {
      op: 'sector';
      sector: number;
      mode: 'claim' | 'attack' | 'fortify' | 'develop' | 'abandon';
      strength: number;
    };
export function freshEmpire(xp = 0, visible = false): Empire {
  const colony = newGame(731);
  colony.endless = true;
  colony.stock.credits = 380;
  colony.stock.parts = 35;
  colony.journal = [
    {
      cycle: 1,
      text: 'Галактическая эра началась. Домашняя колония защищена. Развивайте производство и отправляйте экспедиции на общую карту.',
    },
  ];
  return {
    schema: 3,
    rules: 3,
    xp,
    wins: 0,
    bestScore: 0,
    visible,
    colony,
    tech: {
      ...(Object.fromEntries(Object.keys(FRONTIER_RESEARCH).map((k) => [k, 0])) as Record<
        keyof typeof FRONTIER_RESEARCH,
        number
      >),
      warehouse: 0,
      administrationSpeed: 0,
      administrationBuilding: 0,
      expansionDrive: 0,
      colonyLogistics: 0,
      colonyFabrication: 0,
      tradeNexus: 0,
      industryNexus: 0,
      scienceNexus: 0,
      repairNexus: 0,
      photovoltaics: 0,
      superconductors: 0,
      hydroponics: 0,
      recycling: 0,
      maintenance: 0,
      extraction: 0,
      automation: 0,
      computation: 0,
      navigation: 0,
      doctrine: 0,
      recovery: 0,
      administration: 0,
      economy: 0,
      fleet: 0,
      logistics: 0,
      expansion: 0,
      dyson: 0,
      shipyard: 0,
      weapons: 0,
      armor: 0,
    },
    badges: [],
    legacyBadges: [],
    lastAdvanceAt: 0,
    expeditionReadyAt: 0,
    reliefAt: 0,
    captures: 0,
  };
}
export function normalizeEmpire(raw: unknown): Empire {
  const p = raw as (Omit<Empire, 'rules'> & { rules: number }) | undefined;
  if (!p || typeof p !== 'object') throw Error('Повреждён профиль.');
  if (p.rules === 1 || p.rules === 2 || (p.rules === 3 && !p.colony))
    return {
      ...freshEmpire(Number.isSafeInteger(p.xp) && p.xp >= 0 ? p.xp : 0, p.visible === true),
      legacyBadges: Array.isArray(p.badges) ? p.badges : [],
    };
  const restored = p.rules === 3 && p.schema === 3 ? restoreEmpire(p) : null;
  if (!restored) throw Error('Несовместимый профиль галактики.');
  return restored;
}
export function restoreEmpire(raw: unknown): Empire | null {
  try {
    let p = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      !p ||
      p.schema !== 3 ||
      p.rules !== 3 ||
      !restoreGame(JSON.stringify(p.colony), warehouseCapacity(p)) ||
      p.colony.endless !== true ||
      p.colony.outcome !== 'playing'
    )
      return null;
    if (
      p.colonizationRewards !== undefined &&
      (!Array.isArray(p.colonizationRewards) ||
        p.colonizationRewards.length > GALAXY_SIZE ||
        !Array.from(p.colonizationRewards).every(
          (id: unknown) =>
            Number.isInteger(id) && (id as number) >= 0 && (id as number) < GALAXY_SIZE,
        ) ||
        new Set(p.colonizationRewards).size !== p.colonizationRewards.length)
    )
      return null;
    if (
      !validPolitics(p.politics) ||
      !validStateMegas(p.megaprojects) ||
      (p.megaprojects && !p.politics)
    )
      return null;

    if (p.tech) {
      const tech = { ...p.tech };
      for (const k of [
        'expansion',
        'dyson',
        'shipyard',
        'weapons',
        'armor',
        'administration',
        ...Object.keys(ADVANCED_RESEARCH),
      ])
        if (!Object.hasOwn(tech, k)) tech[k] = 0;
      p = { ...p, tech };
    }
    if (
      !validOutposts(p.outposts) ||
      !validFleet(p.fleet) ||
      !validExpeditions(p.expeditions) ||
      !validExploration(p.exploration) ||
      !validOperations(p.operations) ||
      !validAdmiralty(p) ||
      !validAchievementProgress(p.achievementProgress)
    )
      return null;
    if (
      p.skills !== undefined &&
      (!p.skills ||
        typeof p.skills !== 'object' ||
        Array.isArray(p.skills) ||
        !Object.entries(p.skills).every(
          ([k, v]) =>
            Object.hasOwn(EMPIRE_SKILLS, k) &&
            Number.isInteger(v) &&
            (v as number) >= 0 &&
            (v as number) <= EMPIRE_SKILLS[k as EmpireSkill].max,
        ) ||
        Object.values(p.skills).reduce((n: number, v) => n + (v as number), 0) >
          Math.floor(p.xp / 200))
    )
      return null;
    if ((p.expeditions?.active.length ?? 0) > 1 + (p.skills?.dispatcher ?? 0)) return null;
    if (
      p.expansionProgress !== undefined &&
      (!Number.isInteger(p.expansionProgress) || p.expansionProgress < 0 || p.expansionProgress > 6)
    )
      return null;
    if (
      p.administrationProgress !== undefined &&
      (!Number.isInteger(p.administrationProgress) ||
        p.administrationProgress < 0 ||
        p.administrationProgress > ADMINISTRATION_SHIFTS)
    )
      return null;
    if (
      p.relayRemainder !== undefined &&
      (!p.relayRemainder ||
        typeof p.relayRemainder !== 'object' ||
        Array.isArray(p.relayRemainder) ||
        !Object.entries(p.relayRemainder).every(
          ([k, v]) =>
            ['credits', 'ore', 'alloy', 'parts', 'supplies', 'data'].includes(k) &&
            Number.isInteger(v) &&
            (v as number) >= 0 &&
            (v as number) < 100,
        ))
    )
      return null;
    if (
      p.expansionBoomProgress !== undefined &&
      (!Number.isInteger(p.expansionBoomProgress) ||
        p.expansionBoomProgress < 0 ||
        p.expansionBoomProgress > 6)
    )
      return null;
    if (p.expansionPaused !== undefined && typeof p.expansionPaused !== 'boolean') return null;
    if (p.expansionUnlocked !== undefined && typeof p.expansionUnlocked !== 'boolean') return null;
    for (const k of [
      'xp',
      'wins',
      'bestScore',
      'lastAdvanceAt',
      'expeditionReadyAt',
      'reliefAt',
      'captures',
    ])
      if (!Number.isSafeInteger(p[k]) || p[k] < 0) return null;
    if (
      typeof p.visible !== 'boolean' ||
      !p.tech ||
      !Object.keys(TECH).every(
        (k) =>
          Number.isInteger(p.tech[k]) && p.tech[k] >= 0 && p.tech[k] <= TECH[k as Technology].max,
      )
    )
      return null;
    if (
      !Array.isArray(p.badges) ||
      !p.badges.every((k: Badge) => Object.hasOwn(BADGES, k)) ||
      new Set(p.badges).size !== p.badges.length ||
      !Array.isArray(p.legacyBadges) ||
      p.legacyBadges.length > 50
    )
      return null;
    return p as Empire;
  } catch {
    return null;
  }
}
export const empireLevel = (p: Empire) => 1 + Math.floor(p.xp / 200);
export const baseInfluence = (p: Empire) =>
  p.colony.sites.reduce((n, b, i) => n + (b ? p.colony.levels[i] * 25 : 0), 0) +
  Object.values(p.tech).reduce((a, b) => a + b, 0) * 100 +
  Object.values(p.skills ?? {}).reduce((a, b) => a + (b ?? 0), 0) * 50;
export function sectorCost(
  c: Extract<EmpireCommand, { op: 'sector' }>,
  sector?: { development?: number },
  autoDiscount = 0,
): Partial<Stock> {
  if (c.mode === 'abandon') return {};
  if (c.mode === 'develop') {
    const level = sector?.development ?? 1;
    return { credits: 100 * level, alloy: 25 * level, parts: 8 * level };
  }
  return c.mode === 'claim'
    ? {
        credits: Math.ceil((120 * (100 - autoDiscount)) / 100),
        alloy: Math.ceil((30 * (100 - autoDiscount)) / 100),
        parts: Math.ceil((12 * (100 - autoDiscount)) / 100),
      }
    : c.mode === 'fortify'
      ? { credits: 80, alloy: 20, parts: 6 }
      : {
          credits: 80 * c.strength,
          alloy: 10 * c.strength,
          parts: 8 * c.strength,
        };
}
export function sectorError(
  p: Empire,
  c: Extract<EmpireCommand, { op: 'sector' }>,
  sectors: SectorState[],
  user: string,
  now: number,
  automatic = false,
) {
  const sector = GALAXY[c.sector],
    target = sectors.find((s) => s.id === c.sector);
  if (!sector || !target) return 'Неизвестная система.';
  if (c.mode === 'abandon')
    return target.owner !== user
      ? 'Отказаться можно только от своего форпоста.'
      : c.strength !== 1
        ? 'Для этой операции сила должна быть равна 1.'
        : null;
  if (now < p.expeditionReadyAt) return 'Экспедиционный флот возвращается. Дождитесь готовности.';
  const owned = sectors.filter((s) => s.owner === user);
  const domestic = c.mode === 'fortify' || c.mode === 'develop';
  if (
    !domestic &&
    !(owned.length
      ? owned.some((s) => adjacent(s.id, c.sector))
      : c.mode === 'claim' && sector.gateway)
  )
    return 'Нет маршрута: расширение возможно только от своих соседних владений; первый форпост — на стартовом маяке.';
  if (c.mode === 'claim' && sector.gateway && owned.length)
    return 'Свободный стартовый маяк оставлен новым пилотам.';
  if (
    c.mode === 'claim' &&
    RELIC_IDS.includes(c.sector) &&
    !target.owner &&
    target.shieldUntil > now
  )
    return 'Реликвия нестабильна: захват недоступен 144 смены после утраты контроля.';
  if (!domestic && pirateAt(c.sector, sectors))
    return 'Систему занимают пираты. Отправьте основной боевой флот.';
  if (c.mode === 'claim' && target.owner) return 'Система уже занята. Обновите карту.';
  if (c.mode === 'attack' && (!target.owner || target.owner === user))
    return 'Можно атаковать только чужой форпост.';
  if (domestic && RELIC_IDS.includes(c.sector))
    return 'Временную реликтовую систему нельзя укреплять или развивать.';
  if (domestic && target.owner !== user) return 'Изменять можно только собственную систему.';
  if (!domestic && owned.length >= MAX_TERRITORIES && !p.tech.expansion)
    return 'Достигнуты 8 владений. Исследуйте автономную экспансию.';
  if (c.mode === 'attack' && target.shieldUntil > now)
    return 'Действует защита после колонизации или захвата.';
  if (c.mode === 'fortify' && target.garrison >= 5) return 'Гарнизон уже максимального уровня.';
  if (!Number.isInteger(c.strength) || c.strength < 1 || c.strength > 1 + p.tech.fleet)
    return 'Недоступная сила экспедиции.';
  if (c.mode !== 'attack' && c.strength !== 1) return 'Для этой операции сила должна быть равна 1.';
  if (p.colony.integrity < 40) return 'Сначала восстановите целостность домашней колонии до 40%.';
  if (c.mode === 'develop' && (target.development ?? 1) >= 3)
    return 'Инфраструктура системы максимального уровня.';
  const cost = sectorCost(
    c,
    target,
    surveyDiscount(p, c.sector, automatic ? autoExpansionRules(p).discount : 0),
  );
  if (Object.entries(cost).some(([k, v]) => p.colony.stock[k as Resource] < v!))
    return 'Недостаточно ресурсов для экспедиции.';
  return null;
}
/** Owned rows only: public UI sectors and private authoritative rows share these fields. */
export const RELAY_BONUS_PER_LEVEL = 5;
export function relayNetwork(colony: GameState, idle = productionReport(colony).idle) {
  const levels = colony.sites.reduce(
    (n, b, i) =>
      n + (b === 'relay' && colony.enabled[i] && !idle.includes(i) ? colony.levels[i] : 0),
    0,
  );
  return { levels, percent: levels * RELAY_BONUS_PER_LEVEL };
}
export function empireShiftIncome(
  p: Empire,
  owned: Pick<SectorState, 'id' | 'development'>[],
  influence?: { rows: InfluenceRow[]; user: string },
) {
  const perColony = 10 * skillRank(p, 'governor') + 5 * skillRank(p, 'magnate');
  const ordinaryColonies = owned.filter((s) => !p.megaprojects?.sites[s.id]?.ready).length;
  const colonialRevenue = {
    colonies: ordinaryColonies,
    perColony,
    credits: perColony * ordinaryColonies,
  };
  const outposts: Stock = {
    credits: 0,
    ore: 0,
    alloy: 0,
    parts: 0,
    supplies: 0,
    data: 0,
  };
  for (const s of owned) {
    if (p.megaprojects?.sites[s.id]?.ready) continue;
    const meta = GALAXY[s.id];
    outposts[meta.resource] += meta.richness * (s.development ?? 1);
    outposts.supplies += p.tech.logistics + 2 * skillRank(p, 'logistician');
    outposts.credits += perColony;
    if (meta.special) {
      const point = SPECIAL_POINTS[meta.special];
      outposts[point.resource] += point.amount;
    }
  }
  const modules = outpostIncome(
    p,
    owned.filter((s) => !p.megaprojects?.sites[s.id]?.ready).map((s) => s.id),
  );
  const influenceBonus = influence
    ? influenceIncome(influence.rows, influence.user).gain
    : { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  for (const key of Object.keys(outposts) as Resource[])
    outposts[key] += modules[key] + influenceBonus[key];
  const network = relayNetwork(industryColony(p));
  const gain: Stock = {
      credits: 0,
      ore: 0,
      alloy: 0,
      parts: 0,
      supplies: 0,
      data: 0,
    },
    remainder: Partial<Stock> = { ...p.relayRemainder },
    bonus = { ...outposts };
  for (const k of Object.keys(outposts) as Resource[]) {
    if (network.percent) {
      const numerator = outposts[k] * network.percent + (p.relayRemainder?.[k] ?? 0);
      gain[k] = Math.floor(numerator / 100);
      remainder[k] = numerator % 100;
    }
    bonus[k] += gain[k];
  }
  // Economy is a flat research stipend, not a colony bonus: no multiplier.
  bonus.credits += 5 * p.tech.economy;
  const dyson = dysonProduction(p.colony, bonus);
  return {
    bonus: dyson.output,
    dyson: dyson.gain,
    outposts,
    colonialRevenue,
    relay: { ...network, gain, remainder },
  };
}
export function empireShiftBonus(
  p: Empire,
  owned: Pick<SectorState, 'id' | 'development'>[],
): Stock {
  return empireShiftIncome(p, owned).bonus;
}
/** Additive end-of-shift output: never feeds recipes in the same shift or boosts outposts. */
export function empireDevelopmentYield(p: Empire, idle = productionReport(industryColony(p)).idle) {
  const gain: Stock = {
    credits: 50 * skillRank(p, 'financier') + 25 * (p.tech.tradeNexus ?? 0),
    ore: 0,
    alloy: 0,
    parts: 0,
    supplies: 2 * skillRank(p, 'quartermaster'),
    data: 0,
  };
  let repair = 0;
  p.colony.sites.forEach((building, i) => {
    if (!building || !p.colony.enabled[i] || idle.includes(i)) return;
    const level = p.colony.levels[i];
    if (building === 'mine')
      gain.ore += level * (p.tech.extraction ?? 0) + 2 * (p.tech.industryNexus ?? 0);
    if (building === 'refinery')
      gain.alloy +=
        level * (p.tech.automation ?? 0) +
        skillRank(p, 'metallurgist') +
        (p.tech.industryNexus ?? 0);
    if (building === 'farm') gain.supplies += 2 * level * (p.tech.hydroponics ?? 0);
    if (building === 'factory')
      gain.parts += level * (p.tech.automation ?? 0) + skillRank(p, 'fabricator');
    if (building === 'lab')
      gain.data +=
        level * (p.tech.computation ?? 0) +
        skillRank(p, 'scientist') +
        2 * (p.tech.scienceNexus ?? 0);
    if (building === 'repairDock')
      repair +=
        2 * level * (p.tech.recovery ?? 0) +
        skillRank(p, 'engineer') +
        3 * (p.tech.repairNexus ?? 0);
  });
  const frontier = frontierYield(p);
  for (const key of Object.keys(gain) as Resource[]) gain[key] += frontier[key];
  const dyson = dysonProduction(p.colony, gain);
  return { gain: dyson.output, repair, dyson: dyson.gain };
}
export const expeditionDuration = (p: Empire) =>
  EXPEDITION_MS - 10000 * (p.tech.navigation ?? 0) - 3000 * skillRank(p, 'navigator');
export function empireProduction(
  p: Empire,
  owned: Pick<SectorState, 'id' | 'development'>[],
  influence?: { rows: InfluenceRow[]; user: string },
) {
  const colony = industryColony(p);
  const home = productionReport(colony),
    { bonus, relay, outposts, colonialRevenue, dyson: colonialDyson } = empireShiftIncome(p, owned, influence),
    development = empireDevelopmentYield(p, home.idle);
  const income = { ...home.income },
    net = { ...home.net };
  const relicActive = !!p.exploration?.relicLeases.some(
    (r) => r.expiresAt > p.lastAdvanceAt && owned.some((s) => s.id === r.id),
  );
  const relicGain = { ...bonus };
  for (const k of Object.keys(income) as Resource[]) {
    relicGain[k] = relicActive
      ? Math.floor((home.income[k] + bonus[k] + development.gain[k]) * 0.5)
      : 0;
    income[k] += bonus[k] + development.gain[k] + relicGain[k];
    net[k] += bonus[k] + development.gain[k] + relicGain[k];
  }
  const gross = { ...home.income };
  for (const k of Object.keys(gross) as Resource[]) gross[k] += bonus[k] + development.gain[k];
  const policy = politicalYield(p, owned.length, gross),
    administration = politicalUpkeep(p, owned.length);
  for (const k of Object.keys(income) as Resource[]) {
    income[k] += policy[k];
    net[k] += policy[k] - administration[k];
  }
  let megaprojects: ReturnType<typeof advanceStateMegas> = {
    reserved: emptyMegaStock(),
    dyson: emptyMegaStock(),
    income: emptyMegaStock(),
    cost: emptyMegaStock(),
    sites: [],
  };
  if (p.megaprojects) {
    const preview = structuredClone(p);
    const nextHome = play(industryColony(preview), { type: 'advance' });
    preview.colony = nextHome.state;
    delete preview.colony.efficiency;
    for (const k of Object.keys(income) as Resource[])
      preview.colony.stock[k] = Math.max(
        0,
        preview.colony.stock[k] +
          bonus[k] +
          development.gain[k] +
          relicGain[k] +
          policy[k],
      );
    advancePolitics(preview, owned.length);
    megaprojects = advanceStateMegas(preview, owned);
  }
  for (const k of Object.keys(income) as Resource[]) {
    income[k] += megaprojects.income[k];
    net[k] += megaprojects.income[k] - megaprojects.cost[k] - megaprojects.reserved[k];
  }
  return {
    ...home,
    dyson: {
      percent: dysonBonus(p.colony),
      home: home.dyson,
      colonies: colonialDyson,
      development: development.dyson,
      megas: megaprojects.dyson,
      gain: Object.fromEntries((Object.keys(home.dyson) as Resource[]).map(k => [k,
        home.dyson[k] + colonialDyson[k] + development.dyson[k] + megaprojects.dyson[k],
      ])) as Stock,
    },
    megaprojects,
    policy,
    administration,
    relic: { active: relicActive, gain: relicGain },
    income,
    net,
    bonus,
    relay,
    outposts,
    colonialRevenue,
    development,
    industry: {
      power: powerReport(colony),
      upkeep: upkeepReport(colony),
      recycling: 10 * (p.tech.recycling ?? 0),
      maintenance: 10 * (p.tech.maintenance ?? 0),
    },
    repair: home.repair + development.repair,
  };
}
export function technologyCost(tech: Technology, rank: number) {
  const factor = advancedResearchCost(tech) * (rank + 1);
  return { data: 20 * factor, credits: 80 * factor };
}
export function administratorStatus(p: Empire, owned: Pick<SectorState, 'id' | 'development'>[]) {
  owned = owned.filter((s) => !RELIC_IDS.includes(s.id));
  const site = p.colony.sites.indexOf('dataCenter');
  const target = [...owned]
    .filter((s) => (s.development ?? 1) < 3)
    .sort((a, b) => (a.development ?? 1) - (b.development ?? 1) || a.id - b.id)[0];
  const rules = administrationRules(p);
  const work: AdministrationWork | undefined = target
    ? {
        kind: 'infrastructure',
        id: target.id,
        rank: target.development ?? 1,
        limit: 3,
        name: 'Инфраструктура',
        cost: sectorCost({ op: 'sector', mode: 'develop', sector: target.id, strength: 1 }, target),
      }
    : administrationBuildingWork(p, owned);
  const report = productionReport(industryColony(p));
  let reason = '';
  if (!p.tech.administration) reason = 'Требуется компьютерное администрирование';
  else if (site < 0) reason = 'Постройте дата-центр';
  else if (!p.colony.enabled[site]) reason = 'Дата-центр отключён';
  else if (report.idle.includes(site)) reason = 'Простой: не хватает энергии или снабжения';
  else if (p.colony.integrity < 40) reason = 'Нужна целостность домашней колонии от 40%';
  else if (!work)
    reason = 'Все доступные улучшения завершены; форпосты развиты до III или владений нет';
  const cost = work?.cost ?? {};
  const affordable = (Object.keys(cost) as Resource[]).every(
    (k) => p.colony.stock[k] >= (cost[k] ?? 0),
  );
  return {
    running: !reason,
    rules,
    work,
    reason,
    site,
    target,
    cost,
    affordable,
    progress: p.administrationProgress ?? 0,
  };
}
export function autoExpansionRules(p: Pick<Empire, 'tech'>) {
  return {
    interval: 6 - (p.tech.expansionDrive ?? 0),
    discount: 10 * (p.tech.colonyLogistics ?? 0),
    development: 1 + (p.tech.colonyFabrication ?? 0),
  };
}
export const NEW_COLONY_XP = 50;
/** Seed legacy/current holdings without retroactive XP. Never mutates caller-owned profiles. */
function rememberColonies(p: Empire, owned: Pick<SectorState, 'id'>[]) {
  const rewarded = new Set(p.colonizationRewards ?? []);
  for (const sector of owned) rewarded.add(sector.id);
  if (rewarded.size) p.colonizationRewards = [...rewarded];
  return rewarded;
}
export function applyEmpire(
  p: Empire,
  c: EmpireCommand,
  context: {
    user: string;
    sectors: SectorState[];
    now: number;
    training?: boolean;
    defender?: Empire;
    /** Internal clock privilege, never parsed from a client intent. */
    automatic?: boolean;
  },
): {
  profile: Empire;
  sector?: SectorState;
  message: string;
  defender?: Empire;
} {
  const n = structuredClone(p);
  const { now, user, sectors } = context;
  if (n.fleet) settleFleetVoyage(n.fleet, now);
  if (n.fleet?.deployment && n.fleet.deployment.returnsAt <= now) delete n.fleet.deployment;
  if (n.exploration)
    n.exploration.relicLeases = n.exploration.relicLeases.filter((r) =>
      sectors.some((s) => s.id === r.id && s.owner === user && s.shieldUntil === r.expiresAt),
    );
  // Districts belong to a particular colony tenure, never to a future recapture.
  if (n.outposts) {
    const ownedIds = new Set(sectors.filter((s) => s.owner === user).map((s) => String(s.id)));
    for (const id of Object.keys(n.outposts)) if (!ownedIds.has(id)) delete n.outposts[id];
  }
  recordAchievements(
    n,
    sectors.filter((s) => s.owner === user),
  );
  const rewardedColonies = rememberColonies(
    n,
    sectors.filter((s) => s.owner === user),
  );
  const colonizationReward = (id: number) => {
    if (rewardedColonies.has(id)) return '';
    rewardedColonies.add(id);
    n.colonizationRewards = [...rewardedColonies];
    n.xp += NEW_COLONY_XP;
    return ` Бонус новой колонии: +${NEW_COLONY_XP} XP.`;
  };
  let changed: SectorState | undefined;
  let defender: Empire | undefined;
  let message = 'Приказ выполнен.';
  const log = (s: string) => {
    n.colony.journal = [{ cycle: n.colony.cycle, text: s }, ...n.colony.journal].slice(0, 48);
  };
  const award = (key: Badge, yes: boolean) => {
    if (yes && !n.badges.includes(key)) {
      n.badges.push(key);
      n.xp += 75;
    }
  };
  settleOperations(n, now);
  reconcileStateMegas(n, sectors.filter((s) => s.owner === user));
  if (isAdmiraltyCommand(c)) {
    message = applyAdmiraltyCommand(n, c, sectors.filter(s => s.owner === user));
    log(message);
  } else if (isMegaCommand(c)) {
    message = applyMegaCommand(n, c, sectors.filter((s) => s.owner === user));
    log(message);
  } else if (
    c.op === 'realmFound' ||
    c.op === 'realmIdentity' ||
    c.op === 'politicalLearn' ||
    c.op === 'politicalLaw' ||
    c.op === 'politicalCoalition' ||
    c.op === 'politicalBudget' ||
    c.op === 'politicalEdict' ||
    c.op === 'politicalPetition'
  ) {
    message = applyPoliticalCommand(n, c, sectors.filter((s) => s.owner === user), {
      tech: TECH,
      skills: EMPIRE_SKILLS,
    });
    log(message);
  } else if (c.op === 'flotillaCreate') {
    n.operations ??= freshOperations();
    n.fleet ??= freshFleet();
    if (n.operations.flotillas.length >= MAX_FLOTILLAS)
      throw Error('Можно создать максимум 8 флотилий.');
    if (!sectors.some((r) => r.id === c.sector && r.owner === user))
      throw Error('Создайте флотилию в своей колонии.');
    const base =
      n.fleet.plan?.home ?? n.fleet.location ?? sectors.find((r) => r.owner === user)?.id;
    if (c.sector !== base) throw Error('Резервные корабли находятся на опорной базе.');
    const available = availableForFlotilla(n, now);
    if (
      !manifestCount(c.ships) ||
      (Object.keys(SHIPS) as Ship[]).some((k) => c.ships[k] > available[k])
    )
      throw Error('Недостаточно свободных кораблей резерва.');
    if (
      c.commander !== null &&
      (!n.fleet.commanders.some((r) => r.id === c.commander) ||
        n.operations.flotillas.some((r) => r.commander === c.commander))
    )
      throw Error('Командир недоступен или уже назначен другой флотилии.');
    for (const k of Object.keys(SHIPS) as Ship[]) {
      n.fleet.ships[k] -= c.ships[k];
      if (n.fleet.detachment)
        n.fleet.detachment[k] = Math.min(n.fleet.detachment[k], n.fleet.ships[k]);
      if (n.fleet.plan) n.fleet.plan.ships[k] = Math.min(n.fleet.plan.ships[k], n.fleet.ships[k]);
    }
    if (
      c.commander !== null &&
      n.fleet.assigned === c.commander &&
      (fleetAway(n.fleet, now) || (n.fleet.location !== undefined && n.fleet.location !== base))
    )
      throw Error('Командир основного флота находится в походе.');
    if (c.commander !== null && n.fleet.assigned === c.commander) n.fleet.assigned = null;
    n.operations.flotillas.push({
      id: n.operations.nextId++,
      name: c.name,
      location: c.sector,
      ships: { ...c.ships },
      formation: c.formation,
      commander: c.commander,
    });
    message = 'Флотилия сформирована. Корабли переведены из резерва.';
  } else if (c.op === 'flotillaMove' || c.op === 'flotillaDisband' || c.op === 'flotillaBattle') {
    const f = n.operations?.flotillas.find((r) => r.id === c.id);
    if (!f) throw Error('Флотилия не найдена.');
    if (n.admiralty?.flotilla === f.id && n.admiralty.program && n.colony.cycle <= n.admiralty.program.end)
      throw Error('Сначала остановите программу Адмиралтейства для ручного управления патрулём.');
    if (f.battle || f.voyage) throw Error('Флотилия уже в полёте или в бою.');
    if (c.op === 'flotillaBattle')
      throw Error('Боевая операция запускается только через серверный боевой контроллер.');
    if (c.op === 'flotillaDisband') {
      const base =
        n.fleet?.plan?.home ?? n.fleet?.location ?? sectors.find((r) => r.owner === user)?.id;
      if (
        manifestCount(f.ships) &&
        (f.location !== base || !sectors.some((r) => r.id === base && r.owner === user))
      )
        throw Error('Для расформирования вернитесь на опорную базу.');
      n.fleet ??= freshFleet();
      for (const k of Object.keys(SHIPS) as Ship[]) {
        if (n.fleet.ships[k] + f.ships[k] > 1000) throw Error('Резерв класса заполнен.');
        n.fleet.ships[k] += f.ships[k];
      }
      n.operations!.flotillas = n.operations!.flotillas.filter((r) => r.id !== f.id);
      message = 'Флотилия расформирована; корабли возвращены в резерв.';
    } else {
      if (!manifestCount(f.ships)) throw Error('Флотилия уничтожена: нет кораблей.');
      const route = operationRoute(f.location, c.sector);
      if (!route) throw Error('Нет маршрута к выбранной системе.');
      const quote = fleetTravelQuote(n.fleet ?? freshFleet(), route, f.ships);
      spendFleet(n.colony.stock, quote.cost);
      f.voyage = {
        route,
        ships: { ...f.ships },
        startedAt: now,
        arrivesAt: now + quote.duration,
      };
      message = `${f.name}: маршрут ${route.length - 1} переходов. Атака доступна после прибытия.`;
    }
  } else if (c.op === 'scoutBuild') {
    if (!sectors.some((s) => s.id === c.sector && s.owner === user))
      throw Error('Постройка доступна только в своей колонии.');
    if (!n.tech.shipyard || !shipyardOperational(industryColony(n)))
      throw Error('Нужна работающая верфь и корабельная архитектура I.');
    n.exploration ??= freshExploration();
    if (n.exploration.ships.length >= scoutCapacity(n))
      throw Error('Лимит исследовательских кораблей. Развивайте исследовательскую ветку доктрин.');
    spendFleet(n.colony.stock, SCOUT_COST);
    n.exploration.ships.push({
      id: n.exploration.nextId++,
      location: c.sector,
      mode: 'building',
      turns: SCOUT_BUILD_SHIFTS,
    });
    message = 'Исследовательский корабль заложен: 2 рабочие смены верфи.';
    log(message);
  } else if (c.op === 'scoutOrder') {
    const ship = n.exploration?.ships.find((s) => s.id === c.id);
    if (!ship) throw Error('Исследовательский корабль не найден.');
    if (c.mode === 'scrap') {
      n.exploration!.ships = n.exploration!.ships.filter((s) => s.id !== c.id);
      message = 'Исследователь списан без возврата ресурсов.';
    } else {
      if (ship.mode === 'building' || ship.mode === 'repair')
        throw Error('Исследовательский корабль недоступен.');
      if (ship.mode === 'returning' && c.mode !== 'recall')
        throw Error('Повреждённый корабль должен вернуться на ремонт.');
      ship.mode = c.mode === 'explore' ? 'exploring' : c.mode === 'recall' ? 'returning' : 'idle';
      message = 'Приказ исследовательскому кораблю сохранён.';
    }
  } else if (c.op === 'outpost') {
    const target = sectors.find((s) => s.id === c.sector);
    if (!target || target.owner !== user) throw Error('Развивать можно только свою колонию.');
    const rank = outpostRank(n, c.sector, c.module);
    if (rank >= 3) throw Error('Район максимального уровня.');
    if ((target.development ?? 1) < rank + 1)
      throw Error('Сначала повысьте инфраструктуру этой колонии.');
    spendFleet(n.colony.stock, outpostModuleCost(rank));
    n.outposts ??= {};
    n.outposts[c.sector] = { ...n.outposts[c.sector], [c.module]: rank + 1 };
    message = `${GALAXY[c.sector].name}: район улучшен до ${rank + 1}.`;
    log(message);
  } else if (c.op === 'action') {
    if (c.action.type === 'build' && c.action.building === 'dataCenter' && !n.tech.administration)
      throw Error('Сначала исследуйте компьютерное администрирование.');
    if (['commission', 'convoy', 'contract'].includes(c.action.type))
      throw Error('Миссионные команды закрыты. Используйте рынок и общую карту.');
    if (c.action.type === 'advance' && !context.training && now - p.lastAdvanceAt < SHIFT_MS)
      throw Error('Следующая экономическая смена ещё не готова (10 минут).');
    const arrived =
      c.action.type === 'advance' &&
      p.colony.freight.some((f) => f.eta === 1 && f.cargo !== 'credits');
    const r = play(industryColony(n), c.action);
    if (r.error) throw Error(r.error);
    delete r.state.efficiency;
    n.colony = r.state;
    if (c.action.type === 'advance') {
      if (n.fleet) advanceFleet(n.fleet, shipyardOperational(industryColony(p)));
      n.lastAdvanceAt = now;
      n.xp += 2;
      const owned = sectors.filter((s) => s.owner === user);
      // Match home production: only satellites operational at START count.
      // Newly completed relays and incoming supplies become useful next shift.
      const earned = empireShiftIncome(p, owned, { rows: sectors, user });
      for (const k of Object.keys(earned.bonus) as Resource[]) n.colony.stock[k] += earned.bonus[k];
      if (earned.relay.percent) n.relayRemainder = earned.relay.remainder;
      const development = empireDevelopmentYield(p);
      for (const k of Object.keys(development.gain) as Resource[])
        n.colony.stock[k] += development.gain[k];
      n.colony.integrity = Math.min(100, n.colony.integrity + development.repair);
      // One non-stacking 50% production boost, never multiplies freight, refunds or stored stock.
      if (
        p.exploration?.relicLeases.some(
          (lease) =>
            lease.expiresAt >= now &&
            owned.some((r) => r.id === lease.id && r.shieldUntil === lease.expiresAt),
        )
      ) {
        const home = productionReport(industryColony(p)).income;
        for (const k of Object.keys(home) as Resource[])
          n.colony.stock[k] += Math.floor((home[k] + earned.bonus[k] + development.gain[k]) * 0.5);
      }
      if (p.politics) {
        const gross = productionReport(industryColony(p)).income;
        for (const k of Object.keys(gross) as Resource[])
          gross[k] += earned.bonus[k] + development.gain[k];
        const delta = politicalYield(p, owned.length, gross);
        for (const k of Object.keys(delta) as Resource[])
          n.colony.stock[k] = Math.max(0, n.colony.stock[k] + delta[k]);
        advancePolitics(n, owned.length);
      }
      advanceStateMegas(n, owned);
      advanceAdmiraltyShift(n, sectors, user, now, shipyardOperational(industryColony(p)));
      advanceScouts(n, sectors, user, shipyardOperational(industryColony(p)));
      message = `Смена ${n.colony.cycle}. Доход форпостов: ${owned.length}.`;
    }
    if (arrived)
      countAchievement(
        n,
        'merchant',
        p.colony.freight.filter((f) => f.eta === 1 && f.cargo !== 'credits').length,
      );
    award('foundation', n.colony.sites.some(Boolean));
    award('merchant', arrived);
    award(
      'builder',
      n.colony.sites.some((b, i) => !!b && n.colony.levels[i] === 3),
    );
    award(
      'industrialist',
      (['mine', 'refinery', 'factory', 'lab'] as const).every((b) => n.colony.sites.includes(b)),
    );
    award('veteran', n.colony.cycle >= 100);
  } else if (c.op === 'dyson') {
    if (!n.tech.dyson || !dysonReady(n.colony))
      throw Error('Нужны звёздная инженерия и все пять производственных зданий уровня 5.');
    investDyson(n.colony, c.resource, c.amount);
    message = 'Вклад в Сферу Дайсона сохранён.';
    log(message);
  } else if (c.op === 'ship') {
    const ship = SHIPS[c.ship];
    n.fleet ??= freshFleet();
    if (!ship || !Number.isInteger(c.quantity) || c.quantity < 1 || c.quantity > 10)
      throw Error('Некорректный заказ кораблей.');
    if (
      n.tech.shipyard < ship.rank ||
      (c.ship === 'titan' && (n.tech.weapons < 5 || n.tech.armor < 5))
    )
      throw Error('Недостаточный уровень корабельных технологий.');
    if (!shipyardOperational(industryColony(n)))
      throw Error('Нужна работающая верфь, энергия, сырьё и целостность от 40%.');
    if (
      (n.fleet.queue.length + (n.admiralty?.dock ? 1 : 0)) >= 3 ||
      n.fleet.ships[c.ship] +
        n.fleet.queue.filter((q) => q.ship === c.ship).reduce((v, q) => v + q.quantity, 0) +
        c.quantity >
        1000
    )
      throw Error('Очередь или лимит кораблей заполнены.');
    spendFleet(n.colony.stock, ship.cost, c.quantity);
    n.fleet.queue.push({ ship: c.ship, quantity: c.quantity, eta: ship.turns });
    message = 'Заказ принят верфью.';
  } else if (c.op === 'navyResearch') {
    n.fleet ??= freshFleet();
    const node = NAVY_RESEARCH.find((x) => x.id === c.research);
    if (!node || n.fleet.research?.includes(node.id))
      throw Error('Исследование недоступно или уже завершено.');
    if (node.parent && !n.fleet.research?.includes(node.parent))
      throw Error('Сначала изучите предыдущую ступень ветки.');
    spendFleet(n.colony.stock, node.cost);
    (n.fleet.research ??= []).push(node.id);
    message = `Адмиралтейство: ${node.name}. ${node.effect}`;
  } else if (c.op === 'fleetTactics') {
    n.fleet ??= freshFleet();
    if (fleetAway(n.fleet, now)) throw Error('Дождитесь возвращения боевой группы.');
    if (!validBattleOrders(c.tactics)) throw Error('Некорректные тактические приказы.');
    n.fleet.tactics = structuredClone(c.tactics);
    message = 'Тактические приказы на три фазы сохранены.';
  } else if (c.op === 'commanderTalent') {
    n.fleet ??= freshFleet();
    if (fleetAway(n.fleet, now)) throw Error('Командир в походе.');
    const commander = n.fleet.commanders.find((x) => x.id === c.id),
      rank = (commander?.talentRank ?? 0) + 1;
    if (
      !commander ||
      !Object.hasOwn(COMMANDER_TALENTS, c.talent) ||
      (commander.talent && commander.talent !== c.talent) ||
      rank > 3 ||
      rank > commanderLevel(commander)
    )
      throw Error('Талант недоступен: нужен следующий уровень; смена специализации невозможна.');
    spendFleet(n.colony.stock, { credits: 300 * rank, supplies: 80 * rank });
    commander.talent = c.talent;
    commander.talentRank = rank;
    message = 'Профессиональный талант командира улучшен.';
  } else if (c.op === 'fleetMove') {
    n.fleet ??= freshFleet();
    if (fleetAway(n.fleet, now) || now < n.expeditionReadyAt)
      throw Error('Флот уже выполняет приказ.');
    const own = sectors.filter((s) => s.owner === user).map((s) => s.id);
    const origin = n.fleet.location ?? n.fleet.plan?.home ?? own[0];
    const route = fleetTravelRoute(origin, c.sector, own),
      force = selectedTaskForce(n.fleet, now);
    if (!route) throw Error('Нет связного своего маршрута из текущей позиции к выбранной колонии.');
    if (!fleetCount(force)) throw Error('В строю нет кораблей.');
    const quote = fleetTravelQuote(n.fleet, route, force.ships);
    spendFleet(n.colony.stock, quote.cost);
    n.fleet.plan ??= {
      ships: { ...force.ships },
      formation: 'balanced',
      home: origin,
    };
    n.fleet.plan.home ??= origin;
    n.fleet.detachment = { ...force.ships };
    n.fleet.voyage = {
      route,
      ships: { ...force.ships },
      startedAt: now,
      arrivesAt: now + quote.duration,
    };
    n.fleet.location = origin;
    message = `Флотилия следует к ${GALAXY[c.sector].name}: ${route.length - 1} переходов.`;
  } else if (c.op === 'fleetPlan') {
    n.fleet ??= freshFleet();
    if (now < n.expeditionReadyAt || fleetAway(n.fleet, now))
      throw Error('Дождитесь возвращения боевой группы.');
    if (c.plan.home !== null && !sectors.some((s) => s.id === c.plan.home && s.owner === user))
      throw Error('Опорная база должна быть вашей колонией.');
    if ((Object.keys(SHIPS) as Ship[]).some((k) => c.plan.ships[k] > n.fleet!.ships[k]))
      throw Error('В боевом составе указаны отсутствующие корабли.');
    const emergencyBase =
      n.fleet.detachment &&
      !sectors.some((s) => s.id === n.fleet!.plan?.home && s.owner === user) &&
      c.plan.home === n.fleet.location &&
      (Object.keys(SHIPS) as Ship[]).every((k) => c.plan.ships[k] <= n.fleet!.detachment![k]);
    if (
      n.fleet.detachment &&
      n.fleet.location !== n.fleet.plan?.home &&
      !emergencyBase &&
      (c.plan.home !== n.fleet.plan?.home ||
        (Object.keys(SHIPS) as Ship[]).some((k) => c.plan.ships[k] !== n.fleet!.plan?.ships[k]))
    )
      throw Error(
        'Изменение состава и базы доступно только после возвращения флотилии к опорной базе.',
      );
    n.fleet.plan = structuredClone(c.plan);
    if (n.fleet.detachment && n.fleet.location === c.plan.home)
      n.fleet.detachment = { ...c.plan.ships };
    message = 'Состав операции и построение сохранены. Резерв остаётся для обороны.';
  } else if (c.op === 'recruit') {
    n.fleet ??= freshFleet();
    if (n.fleet.commanders.length >= 3) throw Error('Штаб укомплектован: максимум 3 командира.');
    spendFleet(n.colony.stock, { credits: 500, data: 30 });
    const id = n.fleet.commanders.length + 1;
    n.fleet.commanders.push({ id, specialty: c.specialty, xp: 0 });
    n.fleet.assigned ??= id;
    message = 'Командир принят на службу.';
  } else if (c.op === 'commander') {
    n.fleet ??= freshFleet();
    if (fleetAway(n.fleet, now)) throw Error('Командир в походе.');
    const commander = n.fleet.commanders.find((x) => x.id === c.id);
    if (!commander) throw Error('Командир не найден.');
    if (c.mode === 'assign' && n.operations?.flotillas.some((f) => f.commander === c.id))
      throw Error('Командир назначен отдельной флотилии.');
    if (c.mode === 'assign') n.fleet.assigned = c.id;
    else {
      const level = commanderLevel(commander);
      if (level >= 10) throw Error('Максимальный уровень командира.');
      spendFleet(n.colony.stock, { credits: 200 * level, data: 20 * level });
      commander.xp = Math.min(900, commander.xp + 100);
    }
    message = 'Приказ штабу выполнен.';
  } else if (c.op === 'battle' && pirateAt(c.sector, sectors)) {
    const target = sectors[c.sector],
      pirate = pirateAt(c.sector, sectors)!;
    const owned = sectors.filter((s) => s.owner === user).map((s) => s.id);
    if (!owned.some((id) => GALAXY_NEIGHBORS[id].includes(c.sector)))
      throw Error('Пиратскую территорию можно атаковать только у границ своих колоний.');
    n.fleet ??= freshFleet();
    if (fleetAway(n.fleet, now) || now < n.expeditionReadyAt)
      throw Error('Боевой флот ещё не готов.');
    const route = fleetSupplyRoute(
      n.fleet.location === undefined ? n.fleet.plan : { ...n.fleet.plan!, home: n.fleet.location },
      c.sector,
      owned,
    );
    if (!route) throw Error('Нет связного маршрута снабжения к пиратам.');
    const attacking = selectedTaskForce(n.fleet, now),
      before = structuredClone(attacking),
      enemy = freshFleet();
    if (!fleetCount(attacking)) throw Error('Нужен боевой флот.');
    enemy.ships = {
      frigate: pirate.frigates,
      cruiser: pirate.cruisers,
      carrier: 0,
      titan: 0,
    };
    spendFleet(n.colony.stock, {
      credits: 80,
      supplies: Math.max(1, fleetCount(attacking) * 2),
    });
    const outcome = fleetBattle(
      attacking,
      enemy,
      { ...n.tech, formation: n.fleet.plan?.formation },
      { weapons: 0, armor: 0 },
      1,
    );
    applyTaskForceLosses(n.fleet, before, attacking);
    n.expeditionReadyAt = now + expeditionDuration(n);
    if (fleetCount(attacking))
      n.fleet.deployment = {
        ships: { ...attacking.ships },
        returnsAt: n.expeditionReadyAt,
        target: c.sector,
        home: n.fleet.plan?.home ?? null,
      };
    n.fleet.lastBattle = outcome.record;
    n.exploration ??= freshExploration();
    if (outcome.won) {
      n.exploration.victories++;
      changed = {
        ...target,
        owner: null,
        garrison: 0,
        development: 1,
        shieldUntil: 0,
        version: target.version + 1,
      };
      message = 'Пиратская база уничтожена. Система открыта для колонизации.';
    } else message = 'Пираты отбили атаку. Потери записаны в протокол.';
    log(message);
  } else if (c.op === 'battle') {
    if (n.fleet && fleetAway(n.fleet, now)) throw Error('Флот возвращается или выполняет переход.');
    const order = {
      op: 'sector',
      mode: 'attack',
      sector: c.sector,
      strength: 1,
    } as const;
    const error = sectorError(n, order, sectors, user, now);
    if (error) throw Error(error);
    if (!context.defender) throw Error('Профиль защитника недоступен. Обновите карту.');
    defender = structuredClone(context.defender);
    if (defender.fleet) settleFleetVoyage(defender.fleet, now);
    if (defender.fleet?.deployment && defender.fleet.deployment.returnsAt <= now)
      delete defender.fleet.deployment;
    const defenderOwner = sectors.find((s) => s.id === c.sector)?.owner;
    recordAchievements(
      defender,
      sectors.filter((s) => s.owner === defenderOwner),
    );
    rememberColonies(
      defender,
      sectors.filter((s) => s.owner === defenderOwner),
    );
    n.fleet ??= freshFleet();
    defender.fleet ??= freshFleet();
    spendFleet(n.colony.stock, sectorCost(order));
    const target = sectors.find((s) => s.id === c.sector)!;
    const supplyRoute = fleetSupplyRoute(
      n.fleet.location === undefined ? n.fleet.plan : { ...n.fleet.plan!, home: n.fleet.location },
      c.sector,
      sectors.filter((s) => s.owner === user).map((s) => s.id),
    );
    if (!supplyRoute)
      throw Error(
        'Нет своего маршрута от опорной базы к цели. Выберите другую базу или восстановите снабжение.',
      );
    const returnAt =
      now +
      expeditionDuration(n) +
      (n.fleet.plan?.home != null ? Math.min(30000, 2000 * (supplyRoute.length - 1)) : 0);
    const attacking = selectedTaskForce(n.fleet, now);
    const defending = {
      ...structuredClone(defender.fleet),
      ships: fleetDefenseShips(defender.fleet, now, c.sector),
    };
    if (
      fleetAway(defender.fleet, now) ||
      (defender.fleet.detachment && defender.fleet.location !== c.sector)
    )
      defending.assigned = null;
    spendFleet(n.colony.stock, {
      supplies: Math.max(
        1,
        Math.ceil(fleetCount(attacking) * 2 * (1 - navyBonuses(n.fleet).supply)),
      ),
    });
    const beforeAttack = structuredClone(attacking),
      beforeDefense = structuredClone(defending);
    const battle = fleetBattle(
      attacking,
      defending,
      {
        ...n.tech,
        survival: skillRank(n, 'tactician'),
        formation: n.fleet.plan?.formation,
      },
      {
        ...defender.tech,
        survival: skillRank(defender, 'tactician'),
        formation: defender.fleet.plan?.formation,
      },
      target.garrison + 2 * outpostRank(defender, c.sector, 'bastion'),
    );
    applyTaskForceLosses(n.fleet, beforeAttack, attacking);
    // A commander away with the strike force cannot earn XP in two simultaneous battles.
    const commanders = defender.fleet.commanders;
    applyTaskForceLosses(
      defender.fleet,
      beforeDefense,
      defending,
      defender.fleet.location === c.sector,
    );
    if (defending.assigned === null) defender.fleet.commanders = commanders;
    if (fleetCount(attacking))
      n.fleet.deployment = {
        ships: attacking.ships,
        returnsAt: returnAt,
        target: c.sector,
        home: n.fleet.plan?.home ?? null,
      };
    else delete n.fleet.deployment;
    message = battle.report;
    changed = {
      ...target,
      version: target.version + 1,
      garrison: battle.won ? 1 : Math.max(1, target.garrison - 1),
    };
    if (battle.won) {
      changed.owner = user;
      if (defender.outposts) delete defender.outposts[c.sector];
      changed.shieldUntil =
        now + (RELIC_IDS.includes(c.sector) ? RELIC_ACTIVE_SHIFTS * SHIFT_MS : SHIELD_MS);
      if (RELIC_IDS.includes(c.sector)) {
        n.exploration ??= freshExploration();
        n.exploration.relics++;
        n.exploration.relicLeases = n.exploration.relicLeases.filter((r) => r.id !== c.sector);
        n.exploration.relicLeases.push({
          id: c.sector,
          expiresAt: changed.shieldUntil,
        });
      }
      n.captures++;
      award('conqueror', true);
      message += colonizationReward(c.sector);
    }
    n.expeditionReadyAt = returnAt;
    log(message);
    defender.colony.journal = [
      { cycle: defender.colony.cycle, text: message },
      ...defender.colony.journal,
    ].slice(0, 48);
  } else if (c.op === 'expansion') {
    if (!n.tech.expansion) throw Error('Сначала исследуйте автономную экспансию.');
    n.expansionPaused = c.paused;
  } else if (c.op === 'expedition') {
    const flight = planExpedition(n, c.mission, now);
    n.colony.stock.supplies -= flight.supplies;
    n.expeditions = {
      nextId: flight.id + 1,
      active: [...(n.expeditions?.active ?? []), flight],
      reports: n.expeditions?.reports ?? [],
    };
    message = 'Экспедиция отправлена. Снабжение списано; награда поступит по возвращении.';
    log(message);
  } else if (c.op === 'skill') {
    if (!Object.hasOwn(EMPIRE_SKILLS, c.skill)) throw Error('Неизвестный навык.');
    const state = empireSkillRequirements(n, c.skill);
    if (state.maxed) throw Error('Максимальный ранг навыка.');
    if (empireSkillPoints(n) < 1) throw Error('Недостаточно очков навыков.');
    const unmet = state.requirements.find((r) => !r.met);
    if (unmet) throw Error(`Требуется: ${unmet.label}.`);
    n.skills = { ...n.skills, [c.skill]: state.rank + 1 };
    message = `Навык «${EMPIRE_SKILLS[c.skill].name}»: ранг ${state.rank + 1}. Потрачено 1 очко.`;
    log(message);
  } else if (c.op === 'research') {
    if (!Object.hasOwn(TECH, c.tech)) throw Error('Неизвестная технология.');
    if (
      c.tech === 'expansion' &&
      !n.expansionUnlocked &&
      sectors.filter((s) => s.owner === user).length < 8
    )
      throw Error('Для исследования нужно набрать 8 владений.');
    if (c.tech === 'dyson' && !dysonReady(n.colony))
      throw Error('Нужны все пять производственных зданий уровня 5.');
    const rank = n.tech[c.tech] ?? 0;
    if (rank >= TECH[c.tech].max) throw Error('Максимальный уровень технологии.');
    const missing = researchDependencies(c.tech, rank + 1).find(
      (d) => (n.tech[d.tech] ?? 0) < d.rank,
    );
    if (missing) throw Error(`Требуется: ${TECH[missing.tech].name} · ранг ${missing.rank}.`);
    const cost = technologyCost(c.tech, rank);
    if (n.colony.stock.data < cost.data || n.colony.stock.credits < cost.credits)
      throw Error(`Нужно ${cost.data} исследований и ${cost.credits} кредитов.`);
    n.colony.stock.data -= cost.data;
    n.colony.stock.credits -= cost.credits;
    n.tech[c.tech] = rank + 1;
    n.xp += 40;
    award('scientist', true);
    message = `Технология «${TECH[c.tech].name}»: уровень ${rank + 1}.`;
    log(message);
  } else if (c.op === 'visibility') {
    n.visible = c.visible;
  } else if (c.op === 'relief') {
    if (n.colony.integrity >= 40)
      throw Error('Экстренная помощь доступна при целостности ниже 40%.');
    if (n.colony.cycle < n.reliefAt) throw Error('Повторная помощь будет доступна позже.');
    n.colony.integrity = 40;
    n.colony.stock.credits = Math.max(n.colony.stock.credits, 40);
    n.colony.stock.alloy = Math.max(n.colony.stock.alloy, 6);
    n.colony.stock.supplies = Math.max(n.colony.stock.supplies, 30);
    n.reliefAt = n.colony.cycle + 12;
    message = 'Спасательный рейс: колония стабилизирована. Прогресс не потерян.';
    log(message);
  } else {
    if (
      c.mode === 'attack' &&
      context.defender &&
      ((context.defender.fleet && fleetCount(context.defender.fleet) > 0) ||
        outpostRank(context.defender, c.sector, 'bastion') > 0)
    )
      throw Error('Систему защищают корабли. Используйте боевой флот.');
    const error = sectorError(n, c, sectors, user, now, context.automatic);
    if (error) throw Error(error);
    const target = sectors.find((s) => s.id === c.sector)!;
    for (const [k, v] of Object.entries(
      sectorCost(
        c,
        target,
        surveyDiscount(n, c.sector, context.automatic ? autoExpansionRules(n).discount : 0),
      ),
    ))
      n.colony.stock[k as Resource] -= v!;
    changed = {
      ...target,
      development: target.development ?? 1,
      version: target.version + 1,
    };
    n.expeditionReadyAt = now + expeditionDuration(n);
    if (c.mode === 'abandon') {
      changed = {
        ...changed,
        owner: null,
        development: 1,
        garrison: 0,
        shieldUntil: RELIC_IDS.includes(c.sector) ? now + RELIC_COOLDOWN_SHIFTS * SHIFT_MS : 0,
      };
      if (n.outposts) delete n.outposts[c.sector];
      n.expansionPaused = true;
      n.expeditionReadyAt = p.expeditionReadyAt;
      message = `${GALAXY[c.sector].name}: форпост оставлен без возврата ресурсов. Автоэкспансия приостановлена. Домашняя колония сохранена.`;
    } else if (c.mode === 'develop') {
      changed.development = (changed.development ?? 1) + 1;
      message = `${GALAXY[c.sector].name}: инфраструктура уровня ${changed.development}. Доход форпоста вырос.`;
    } else if (c.mode === 'fortify') {
      changed.garrison++;
      message = `${GALAXY[c.sector].name}: гарнизон ${changed.garrison}.`;
    } else if (c.mode === 'claim' || c.strength > target.garrison) {
      changed.owner = user;
      if (c.mode === 'claim')
        changed.development = context.automatic ? autoExpansionRules(n).development : 1;
      changed.garrison = c.mode === 'claim' ? 1 : Math.max(1, c.strength - target.garrison);
      changed.shieldUntil =
        now + (RELIC_IDS.includes(c.sector) ? RELIC_ACTIVE_SHIFTS * SHIFT_MS : SHIELD_MS);
      if (RELIC_IDS.includes(c.sector)) {
        n.exploration ??= freshExploration();
        n.exploration.relics++;
        n.exploration.relicLeases = n.exploration.relicLeases.filter((r) => r.id !== c.sector);
        n.exploration.relicLeases.push({
          id: c.sector,
          expiresAt: changed.shieldUntil,
        });
      }
      if (c.mode === 'attack') {
        n.captures++;
        award('conqueror', true);
      } else {
        countAchievement(n, 'pioneer', 1);
        award('pioneer', true);
      }
      message =
        `${GALAXY[c.sector].name}: ${c.mode === 'claim' ? 'форпост основан' : 'система захвачена'}. Защита на 10 минут.` +
        colonizationReward(c.sector);
      // Persist legacy defender holdings atomically with a garrison-only capture, too.
      if (target.owner && context.defender) {
        defender = structuredClone(context.defender);
        if (defender.fleet?.deployment && defender.fleet.deployment.returnsAt <= now)
          delete defender.fleet.deployment;
        rememberColonies(
          defender,
          sectors.filter((s) => s.owner === target.owner),
        );
      }
    } else {
      changed.garrison = Math.max(1, target.garrison - Math.floor(c.strength / 2));
      message = `${GALAXY[c.sector].name}: атака отражена. Гарнизон противника: ${changed.garrison}. Ресурсы экспедиции израсходованы.`;
    }
    log(message);
  }
  for (const k of Object.keys(n.colony.stock) as Resource[])
    n.colony.stock[k] = Math.min(warehouseCapacity(n), Math.max(0, n.colony.stock[k]));
  if (
    sectors.filter((s) => s.owner === user).length +
      (changed?.owner === user && sectors[changed.id]?.owner !== user ? 1 : 0) >=
    8
  )
    n.expansionUnlocked = true;
  recordAchievements(n, [
    ...sectors.filter((s) => s.owner === user && s.id !== changed?.id),
    ...(changed?.owner === user ? [changed] : []),
  ]);
  reconcileStateMegas(n, [
    ...sectors.filter((s) => s.owner === user && s.id !== changed?.id),
    ...(changed?.owner === user ? [changed] : []),
  ]);
  if (
    defender &&
    changed &&
    sectors[changed.id]?.owner &&
    changed.owner !== sectors[changed.id].owner
  )
    reconcileStateMegas(
      defender,
      sectors.filter((s) => s.owner === sectors[changed.id].owner && s.id !== changed.id),
    );
  n.bestScore = baseInfluence(n);
  return {
    profile: n,
    sector: changed,
    message,
    ...(defender ? { defender } : {}),
  };
}

/** Bounded catch-up: never skip a due shift or reset its cadence to request time. */
export function advanceDueEmpire(
  profile: Empire,
  nextShiftAt: number,
  now: number,
  context: { user: string; sectors: SectorState[] },
  limit = 144,
) {
  let p = profile,
    next = nextShiftAt,
    shifts = 0;
  if (
    !Number.isSafeInteger(next) ||
    next <= 0 ||
    !Number.isSafeInteger(now) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 144
  )
    throw Error('Некорректные часы смены.');
  let rows = context.sectors.map((s) => ({ ...s }));
  const changes = new Map<number, SectorState>();
  const settleNavy = (at: number) => {
    if (!p.admiralty) return;
    const settled = settleAdmiraltyEvents(p, rows, context.user, at);
    p = settled.profile;
    for (const row of settled.sectors) {
      rows[row.id] = row;
      changes.set(row.id, row);
    }
  };
  while (next <= now && shifts < limit) {
    settleNavy(next);
    p = settleExpeditionReturns(p, next).profile;
    const administrator = administratorStatus(
      p,
      rows.filter((s) => s.owner === context.user),
    );
    p = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      { ...context, sectors: rows, now: next, training: true },
    ).profile;
    for (const id of RELIC_IDS) {
      const target = rows[id];
      if (
        target?.owner === context.user &&
        target.shieldUntil <= next &&
        p.exploration?.relicLeases.some((r) => r.id === id && r.expiresAt === target.shieldUntil)
      ) {
        const changed = {
          ...target,
          owner: null,
          garrison: 0,
          development: 1,
          shieldUntil: target.shieldUntil + RELIC_COOLDOWN_SHIFTS * SHIFT_MS,
          version: target.version + 1,
        };
        rows[id] = changed;
        changes.set(id, changed);
        p.exploration!.relicLeases = p.exploration!.relicLeases.filter((r) => r.id !== id);
        if (p.outposts) delete p.outposts[id];
        p.colony.journal = [
          {
            cycle: p.colony.cycle,
            text: `${GALAXY[id].name}: реликвия погасла. Контроль утрачен; захват закрыт на 144 смены.`,
          },
          ...p.colony.journal,
        ].slice(0, 48);
      }
    }
    if (administrator.running) {
      const interval = administrator.rules.interval;
      p.administrationProgress = Math.min(interval, (p.administrationProgress ?? 0) + 1);
      const work =
        administrator.work && rows[administrator.work.id]?.owner === context.user
          ? administrator.work
          : administrator.work?.kind === 'building'
            ? administrator.work
            : null;
      if (p.administrationProgress === interval && work) {
        const cost = work.cost;
        if ((Object.keys(cost) as Resource[]).every((k) => p.colony.stock[k] >= (cost[k] ?? 0))) {
          for (const k of Object.keys(cost) as Resource[]) p.colony.stock[k] -= cost[k] ?? 0;
          if (work.kind === 'infrastructure') {
            const target = rows[work.id];
            const changed = {
              ...target,
              development: (target.development ?? 1) + 1,
              version: target.version + 1,
            };
            rows[target.id] = changed;
            changes.set(target.id, changed);
          } else if (work.kind === 'district' && work.module) {
            p.outposts ??= {};
            p.outposts[work.id] = {
              ...p.outposts[work.id],
              [work.module]: work.rank + 1,
            };
          } else if (work.kind === 'building') p.colony.levels[work.id] = work.rank + 1;
          p.administrationProgress = 0;
          p.colony.journal = [
            {
              cycle: p.colony.cycle,
              text: `Администратор: ${work.kind === 'building' ? 'домашняя колония' : GALAXY[work.id].name}, ${work.name.toLowerCase()} ${work.rank + 1}/${work.limit}. Материалы списаны.`,
            },
            ...p.colony.journal,
          ].slice(0, 48);
        }
      }
    } else if (p.tech.administration && !administrator.work) p.administrationProgress = 0;
    if (p.tech.expansion && !p.expansionPaused) {
      const rules = autoExpansionRules(p);
      p = {
        ...p,
        expansionProgress: Math.min(rules.interval, (p.expansionProgress ?? 0) + 1),
      };
      const wave = EXPANSION_WAVE[skillRank(p, 'expansionBoom')] ?? 0;
      if (wave) p.expansionBoomProgress = Math.min(6, (p.expansionBoomProgress ?? 0) + 1);
      if (
        (p.expansionProgress ?? 0) >= rules.interval ||
        (wave && (p.expansionBoomProgress ?? 0) >= 6)
      ) {
        const surge = !!wave && (p.expansionBoomProgress ?? 0) >= 6,
          quota = surge ? wave : 1;
        const readyAt = p.expeditionReadyAt;
        let founded = 0;
        const owned = new Set(rows.filter((s) => s.owner === context.user).map((s) => s.id));
        const candidates = new Set<number>();
        for (const id of owned) for (const n of GALAXY_NEIGHBORS[id]) candidates.add(n);
        for (const id of [...candidates].sort((a, b) => a - b)) {
          if (
            rows[id].owner ||
            changes.get(id)?.owner === null ||
            GALAXY[id].gateway ||
            RELIC_IDS.includes(id) ||
            GALAXY_NEIGHBORS[id].some((n) => rows[n].owner && rows[n].owner !== context.user)
          )
            continue;
          const command = {
            op: 'sector',
            mode: 'claim',
            sector: id,
            strength: 1,
          } as const;
          if (
            sectorError(
              { ...p, expeditionReadyAt: readyAt },
              command,
              rows,
              context.user,
              next,
              true,
            )
          )
            continue;
          const claimed = applyEmpire({ ...p, expeditionReadyAt: readyAt }, command, {
            ...context,
            sectors: rows,
            now: next,
            training: true,
            automatic: true,
          });
          p = { ...claimed.profile, expansionProgress: 0 };
          const changed = claimed.sector!;
          rows[id] = changed;
          changes.set(id, changed);
          p.colony.journal[0].text =
            (surge ? 'Бум экспансии: ' : 'Автоэкспансия: ') + p.colony.journal[0].text;
          founded++;
          if (surge) p.expansionBoomProgress = 0;
          if (founded >= quota) break;
        }
      }
    }
    recordAchievements(
      p,
      rows.filter((s) => s.owner === context.user),
    );
    shifts++;
    next += SHIFT_MS;
  }
  if (next > now) {
    settleNavy(now);
    p = settleExpeditionReturns(p, now).profile;
  }
  if (p.fleet) settleFleetVoyage(p.fleet, now);
  if (next > now) settleOperations(p, now);
  return {
    profile: p,
    nextShiftAt: next,
    shifts,
    sectors: [...changes.values()],
  };
}
