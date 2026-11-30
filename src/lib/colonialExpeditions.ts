import { recordAchievements } from './colonialAchievements.ts';
import type { Empire, Technology } from './colonialGalaxy.ts';
import { RESOURCE_NAMES, type Stock, type Resource } from './colonialGame.ts';
import { skillRank } from './colonialEmpireSkills.ts';

export const EXPEDITION_MISSIONS = {
  debris: {
    name: 'Разведка обломков',
    tag: 'БЛИЖНИЙ СЕКТОР',
    description: 'Обследование старого орбитального поля. Быстрый рейс за рудой и находками.',
    minutes: 5,
    supplies: 12,
    rewards: { credits: 60, ore: 20, data: 3 },
    xp: 5,
    requires: [],
  },
  mining: {
    name: 'Астероидная разработка',
    tag: 'ДОБЫЧА',
    description: 'Высадка автоматических буров в богатом металлами поясе.',
    minutes: 15,
    supplies: 28,
    rewards: { credits: 120, ore: 90, alloy: 12 },
    xp: 10,
    requires: [{ tech: 'logistics', rank: 1 }],
  },
  salvage: {
    name: 'Спасательная операция',
    tag: 'УТИЛИЗАЦИЯ',
    description: 'Возврат промышленного оборудования с покинутой станции.',
    minutes: 30,
    supplies: 48,
    rewards: { credits: 240, alloy: 32, parts: 18 },
    xp: 15,
    requires: [{ tech: 'shipyard', rank: 1 }],
  },
  survey: {
    name: 'Научная экспедиция',
    tag: 'ИССЛЕДОВАНИЯ',
    description: 'Исследование сигнала на границе системы. Данные для лабораторий колонии.',
    minutes: 45,
    supplies: 65,
    rewards: { credits: 200, data: 45, parts: 10 },
    xp: 20,
    requires: [{ tech: 'logistics', rank: 2 }],
  },
  trade: {
    name: 'Дальний торговый рейс',
    tag: 'КОНТРАКТ',
    description: 'Разовая доставка груза на дальнюю станцию за кредитное вознаграждение.',
    minutes: 60,
    supplies: 90,
    rewards: { credits: 650, alloy: 20 },
    xp: 25,
    requires: [
      { tech: 'economy', rank: 3 },
      { tech: 'logistics', rank: 2 },
    ],
  },
} as const;
export type ExpeditionMission = keyof typeof EXPEDITION_MISSIONS;
export type ExpeditionFlight = {
  id: number;
  mission: ExpeditionMission;
  sentAt: number;
  returnsAt: number;
  supplies: number;
  rewards: Partial<Stock>;
  xp: number;
};
export type ExpeditionReport = ExpeditionFlight & { credited: Partial<Stock>; settledAt: number };
export type ExpeditionState = { nextId: number; active: ExpeditionFlight[]; reports: ExpeditionReport[] };
export const expeditionCapacity = (p: Empire) => 1 + skillRank(p, 'dispatcher');
export function expeditionOffer(p: Empire, mission: ExpeditionMission) {
  const m = EXPEDITION_MISSIONS[mission];
  const duration = (m.minutes * 60000 * (100 - 10 * skillRank(p, 'pathfinder'))) / 100;
  const supplies = Math.ceil((m.supplies * (100 - 10 * skillRank(p, 'provisioner'))) / 100);
  const rewards = Object.fromEntries(
    Object.entries(m.rewards).map(([k, v]) => [
      k,
      Math.floor((v * (100 + 10 * skillRank(p, 'scavenger'))) / 100),
    ]),
  ) as Partial<Stock>;
  const requirements: { tech: Technology; rank: number; met: boolean }[] = m.requires.map((d) => ({
    ...d,
    met: p.tech[d.tech] >= d.rank,
  }));
  const reason = requirements.some((d) => !d.met)
    ? 'Требуется развитие технологий'
    : p.colony.integrity < 40
      ? 'Восстановите целостность до 40%'
      : (p.expeditions?.active.length ?? 0) >= expeditionCapacity(p)
        ? 'Все экспедиционные группы заняты'
        : p.colony.stock.supplies < supplies
          ? 'Недостаточно снабжения'
          : p.expeditions?.nextId === 2147483647
            ? 'Достигнут предел журнала отправлений'
            : null;
  return { duration, supplies, rewards, xp: m.xp, requirements, reason };
}
export function planExpedition(p: Empire, mission: ExpeditionMission, now: number): ExpeditionFlight {
  if (!Object.hasOwn(EXPEDITION_MISSIONS, mission)) throw Error('Неизвестная экспедиция.');
  if (!Number.isSafeInteger(now) || now < 1 || now > 8640000000000000 - 3600000)
    throw Error('Некорректное время отправления.');
  const offer = expeditionOffer(p, mission);
  if (offer.reason) throw Error(offer.reason);
  return {
    id: p.expeditions?.nextId ?? 1,
    mission,
    sentAt: now,
    returnsAt: now + offer.duration,
    supplies: offer.supplies,
    rewards: offer.rewards,
    xp: offer.xp,
  };
}
/** Arrival order matters: a return can fund only economic shifts at or after its timestamp. */
export function settleExpeditionReturns(p: Empire, now: number) {
  const due =
    p.expeditions?.active
      .filter((f) => f.returnsAt <= now)
      .sort((a, b) => a.returnsAt - b.returnsAt || a.id - b.id) ?? [];
  if (!due.length) return { profile: p, completed: 0 };
  const n = structuredClone(p),
    state = n.expeditions!;
  for (const flight of due) {
    const credited: Partial<Stock> = {};
    // PostgreSQL jsonb does not retain object insertion order. Keep payouts and
    // journal entries deterministic across local simulation and saved profiles.
    for (const k of Object.keys(RESOURCE_NAMES) as Resource[]) {
      const value = flight.rewards[k];
      if (value === undefined) continue;
      credited[k] = Math.min(value, 100000 - n.colony.stock[k]);
      n.colony.stock[k] += credited[k]!;
    }
    n.xp = Math.min(Number.MAX_SAFE_INTEGER, n.xp + flight.xp);
    state.reports = [{ ...flight, credited, settledAt: now }, ...state.reports].slice(0, 8);
    n.colony.journal = [
      {
        cycle: n.colony.cycle,
        text: `Экспедиция «${EXPEDITION_MISSIONS[flight.mission].name}» вернулась: ${Object.entries(credited)
          .map(([k, v]) => `${RESOURCE_NAMES[k as Resource]} +${v}`)
          .join(', ')}. +${flight.xp} XP.`,
      },
      ...n.colony.journal,
    ].slice(0, 48);
  }
  state.active = state.active.filter((f) => f.returnsAt > now);
  recordAchievements(n);
  return { profile: n, completed: due.length };
}
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown, min: number, max: number) =>
  Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
export function validExpeditions(raw: unknown) {
  if (raw === undefined) return true;
  if (
    !record(raw) ||
    !exact(raw, ['nextId', 'active', 'reports']) ||
    !int(raw.nextId, 1, 2147483647) ||
    !Array.isArray(raw.active) ||
    raw.active.length > 3 ||
    !Array.isArray(raw.reports) ||
    raw.reports.length > 8
  )
    return false;
  const validFlight = (f: unknown, report: boolean) => {
    if (
      !record(f) ||
      !exact(f, [
        'id',
        'mission',
        'sentAt',
        'returnsAt',
        'supplies',
        'rewards',
        'xp',
        ...(report ? ['credited', 'settledAt'] : []),
      ]) ||
      !int(f.id, 1, Number(raw.nextId) - 1) ||
      typeof f.mission !== 'string' ||
      !Object.hasOwn(EXPEDITION_MISSIONS, f.mission) ||
      !int(f.sentAt, 1, 8640000000000000) ||
      !int(f.returnsAt, Number(f.sentAt) + 1, 8640000000000000)
    )
      return false;
    const m = EXPEDITION_MISSIONS[f.mission as ExpeditionMission];
    if (
      f.xp !== m.xp ||
      ![0, 1, 2, 3].some(
        (r) => Number(f.returnsAt) - Number(f.sentAt) === (m.minutes * 60000 * (100 - 10 * r)) / 100,
      ) ||
      ![0, 1, 2, 3].some((r) => f.supplies === Math.ceil((m.supplies * (100 - 10 * r)) / 100)) ||
      !record(f.rewards)
    )
      return false;
    const rewards = f.rewards;
    if (
      !exact(rewards, Object.keys(m.rewards)) ||
      ![0, 1, 2, 3].some((r) =>
        Object.entries(m.rewards).every(([k, v]) => rewards[k] === Math.floor((v * (100 + 10 * r)) / 100)),
      )
    )
      return false;
    if (report) {
      if (
        !record(f.credited) ||
        !exact(f.credited, Object.keys(rewards)) ||
        !Object.entries(f.credited).every(([k, v]) => int(v, 0, Number(rewards[k]))) ||
        !int(f.settledAt, Number(f.returnsAt), 8640000000000000)
      )
        return false;
    }
    return true;
  };
  return (
    raw.active.every((f) => validFlight(f, false)) &&
    raw.reports.every((f) => validFlight(f, true)) &&
    new Set([...raw.active, ...raw.reports].map((f) => f.id)).size === raw.active.length + raw.reports.length
  );
}
