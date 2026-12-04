import { reconcileStateMegas } from './colonialStateMegas.ts';
import { SHIPS, freshFleet, type Ship } from './colonialFleet.ts';
import { fleetDefenseShips } from './colonialFleetOrders.ts';
import {
  operationFleet,
  freshOperations,
  manifestCount,
  type CombatReport,
  type LiveBattleView,
} from './colonialFlotillas.ts';
import {
  createLiveDuel,
  advanceLiveDuel,
  liveManifest,
  LIVE_ROUND_MS,
  type LiveDuel,
} from './colonialLiveDuel.ts';
import { GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
import { pirateAt, freshExploration, RELIC_IDS } from './colonialExploration.ts';
import { navyBonuses } from './colonialNavyResearch.ts';
import { recordAchievements } from './colonialAchievements.ts';
import { NEW_COLONY_XP } from './colonialGalaxy.ts';
import type { Empire, SectorState } from './colonialGalaxy.ts';
export type CombatState = {
  id: string;
  target: number;
  flotilla: number;
  name: string;
  startedAt: number;
  nextAt: number;
  penalty: number;
  duel: LiveDuel;
  defenderFlotillas: number[];
  reserve: boolean;
  attackerCommander: number | null;
  defenderCommander: number | null;
};
const keys = Object.keys(SHIPS) as Ship[];
function publish(p: Empire, s: CombatState, defending = false) {
  p.operations ??= freshOperations();
  p.operations.active = p.operations.active.filter((x) => x.id !== s.id);
  if (!s.duel.result) {
    const own = defending
      ? p.operations.flotillas.find((f) => s.defenderFlotillas.includes(f.id))
      : undefined;
    p.operations.active.push({
      id: s.id,
      target: s.target,
      flotilla: defending ? (own?.id ?? 0) : s.flotilla,
      name: defending ? (own?.name ?? 'Гарнизон') : s.name,
      startedAt: s.startedAt,
      nextAt: s.nextAt,
      round: s.duel.record.frames.length + 1,
      record: structuredClone(s.duel.record),
      penalty: s.penalty,
    } satisfies LiveBattleView);
  }
}
/** Prepare a real operation; no future battle frames or outcomes are calculated here. */
export function startCombat(
  profile: Empire,
  defenderProfile: Empire | undefined,
  rows: SectorState[],
  user: string,
  flotilla: number,
  targetId: number,
  now: number,
  id: string,
  funding: 'colony' | 'admiralty' = 'colony',
) {
  const p = structuredClone(profile),
    d = defenderProfile ? structuredClone(defenderProfile) : undefined,
    f = p.operations?.flotillas.find((x) => x.id === flotilla),
    target = rows[targetId],
    pirate = pirateAt(targetId, rows);
  if (!f || !manifestCount(f.ships)) throw Error('Нет боеспособной флотилии.');
  if (funding === 'colony' && p.admiralty?.flotilla === f.id && p.admiralty.program && p.colony.cycle <= p.admiralty.program.end)
    throw Error('Сначала остановите программу Адмиралтейства.');
  const funds = funding === 'admiralty' ? p.admiralty?.treasury : p.colony.stock;
  if (!funds || (funding === 'admiralty' && (target?.owner || !pirate))) throw Error('Автоматический бюджет разрешён только против пиратов.');
  if (f.voyage || f.battle || f.location !== targetId)
    throw Error('Сначала прилетите этой флотилией непосредственно в систему цели.');
  if (!target || target.owner === user || (!target.owner && !pirate))
    throw Error('В системе нет противника.');
  if (target.owner && target.shieldUntil > now) throw Error('Система защищена щитом.');
  if (target.owner && !d) throw Error('Профиль защитника недоступен.');
  if (p.colony.integrity < 40) throw Error('Сначала восстановите целостность колонии до 40%.');
  if (target.owner && !p.tech.expansion && rows.filter((r) => r.owner === user).length >= 8)
    throw Error('Достигнуты 8 владений. Исследуйте автономную экспансию.');
  const supported = rows.some(
      (r) => r.owner === user && (r.id === targetId || GALAXY_NEIGHBORS[r.id].includes(targetId)),
    ),
    penalty = supported ? 0 : 0.35;
  const cost = manifestCount(f.ships) * (supported ? 2 : 3);
  if (funds.supplies < cost || funds.credits < 80)
    throw Error('Нужно 80 кредитов и 2 снабжения на корабль (3 вне поддержки колоний).');
  if (target.owner) {
    if (funds.alloy < 10 || funds.parts < 8)
      throw Error('Для штурма нужны 10 сплавов и 8 компонентов.');
    funds.alloy -= 10;
    funds.parts -= 8;
  }
  funds.supplies -= cost;
  funds.credits -= 80;
  const enemy = freshFleet(),
    defenders =
      d?.operations?.flotillas.filter(
        (x) => x.location === targetId && !x.voyage && !x.battle && manifestCount(x.ships),
      ) ?? [];
  const base =
      d?.fleet?.location ??
      d?.fleet?.plan?.home ??
      (target.owner ? rows.find((r) => r.owner === target.owner)?.id : undefined),
    home =
      d?.fleet?.plan?.home ??
      (target.owner ? rows.find((r) => r.owner === target.owner)?.id : undefined),
    reserve = !!d?.fleet && (base === targetId || home === targetId);
  if (d) {
    enemy.research = d.fleet?.research;
    enemy.tactics = d.fleet?.tactics;
    enemy.commanders = structuredClone(d.fleet?.commanders ?? []);
    enemy.assigned = defenders[0]?.commander ?? (reserve ? (d.fleet?.assigned ?? null) : null);
    for (const df of defenders) for (const k of keys) enemy.ships[k] += df.ships[k];
    if (reserve && d.fleet) {
      const ships = fleetDefenseShips(d.fleet, now, targetId);
      for (const k of keys) enemy.ships[k] += ships[k];
    }
  } else if (pirate)
    enemy.ships = {
      frigate: pirate.frigates,
      cruiser: pirate.cruisers,
      carrier: 0,
      titan: 0,
    };
  if (keys.some((k) => enemy.ships[k] > 9000))
    throw Error('Некорректный суммарный состав обороны.');
  const state: CombatState = {
    id,
    target: targetId,
    flotilla,
    name: f.name,
    startedAt: now,
    nextAt: now + LIVE_ROUND_MS,
    penalty,
    duel: createLiveDuel(
      operationFleet(p, f),
      enemy,
      { ...p.tech, formation: f.formation },
      {
        weapons: d?.tech.weapons ?? 0,
        armor: d?.tech.armor ?? 0,
        formation: defenders[0]?.formation,
      },
      target.owner ? target.garrison : 1,
      penalty,
    ),
    defenderFlotillas: defenders.map((x) => x.id),
    reserve,
    attackerCommander: f.commander,
    defenderCommander: enemy.assigned,
  };
  p.colonizationRewards = [
    ...new Set([
      ...(p.colonizationRewards ?? []),
      ...rows.filter((r) => r.owner === user).map((r) => r.id),
    ]),
  ];
  f.battle = id;
  for (const df of defenders) df.battle = id;
  publish(p, state);
  if (d) publish(d, state, true);
  return { profile: p, defender: d, state };
}
export function advanceCombat(
  profile: Empire,
  defenderProfile: Empire | undefined,
  previous: CombatState,
  rows: SectorState[],
  user: string,
  now: number,
) {
  const p = structuredClone(profile),
    d = defenderProfile ? structuredClone(defenderProfile) : undefined,
    state = structuredClone(previous);
  if (now < state.nextAt || state.duel.result)
    throw Error('Раунд ещё не наступил или бой завершён.');
  const f = p.operations?.flotillas.find((x) => x.id === state.flotilla);
  if (!f || f.battle !== state.id) throw Error('Боевая флотилия заблокирована другим приказом.');
  const before = liveManifest(state.duel.d);
  state.duel = advanceLiveDuel(state.duel);
  state.nextAt += LIVE_ROUND_MS;
  f.ships = liveManifest(state.duel.a);
  if (d) {
    const after = liveManifest(state.duel.d);
    for (const k of keys) {
      let lost = before[k] - after[k];
      for (const df of d.operations?.flotillas ?? [])
        if (state.defenderFlotillas.includes(df.id)) {
          const take = Math.min(lost, df.ships[k]);
          df.ships[k] -= take;
          lost -= take;
        }
      if (lost && state.reserve && d.fleet) {
        d.fleet.ships[k] = Math.max(0, d.fleet.ships[k] - lost);
        if (d.fleet.detachment)
          d.fleet.detachment[k] = Math.max(
            0,
            Math.min(
              d.fleet.ships[k],
              d.fleet.detachment[k] - (d.fleet.location === state.target ? lost : 0),
            ),
          );
        if (d.fleet.plan) d.fleet.plan.ships[k] = Math.min(d.fleet.plan.ships[k], d.fleet.ships[k]);
      }
    }
  }
  let sector: SectorState | undefined;
  if (state.duel.result) {
    delete f.battle;
    for (const df of d?.operations?.flotillas ?? []) if (df.battle === state.id) delete df.battle;
    const target = rows[state.target];
    if (state.duel.result === 'victory') {
      sector = {
        ...target,
        version: target.version + 1,
        garrison: target.owner ? 1 : 0,
        owner: target.owner ? user : null,
        development: target.development ?? 1,
        shieldUntil: target.owner ? state.nextAt - LIVE_ROUND_MS + 600000 : 0,
      };
      if (target.owner) {
        p.captures++;
        if (!p.colonizationRewards?.includes(state.target)) {
          p.colonizationRewards = [...(p.colonizationRewards ?? []), state.target];
          p.xp += NEW_COLONY_XP;
        }
        if (d?.outposts) delete d.outposts[state.target];
        if (d) reconcileStateMegas(d, rows.filter((r) => r.owner === target.owner && r.id !== state.target));
        if (RELIC_IDS.includes(state.target)) {
          sector.shieldUntil = state.nextAt - LIVE_ROUND_MS + 10 * 600000;
          p.exploration ??= freshExploration();
          p.exploration.relics++;
          p.exploration.relicLeases.push({
            id: state.target,
            expiresAt: sector.shieldUntil,
          });
        }
      } else {
        p.exploration ??= freshExploration();
        p.exploration.victories++;
      }
    }
    const write = (owner: Empire, defending = false) => {
      owner.operations ??= freshOperations();
      const own = defending
        ? owner.operations.flotillas.find((x) => state.defenderFlotillas.includes(x.id))
        : f;
      const result = defending
        ? state.duel.result === 'victory'
          ? 'defeat'
          : state.duel.result === 'defeat'
            ? 'victory'
            : 'draw'
        : state.duel.result!;
      const report: CombatReport = {
        id: state.id,
        target: state.target,
        flotilla: own?.id ?? 0,
        name: own?.name ?? 'Гарнизон',
        at: state.nextAt - LIVE_ROUND_MS,
        result,
        record: structuredClone(state.duel.record),
        penalty: state.penalty,
        side: defending ? 'defender' : 'attacker',
      };
      owner.operations.history = [
        report,
        ...owner.operations.history.filter((r) => r.id !== report.id),
      ].slice(0, 30);
      owner.fleet ??= freshFleet();
      owner.fleet.lastBattle = structuredClone(report.record);
      const commander = owner.fleet.commanders.find(
        (c) => c.id === (defending ? state.defenderCommander : state.attackerCommander),
      );
      if (commander)
        commander.xp = Math.min(
          900,
          commander.xp + Math.round(20 * (1 + navyBonuses(owner.fleet).xp)),
        );
      recordAchievements(
        owner,
        rows.filter((r) => r.owner === (defending ? target.owner : user)),
      );
    };
    write(p);
    if (d) write(d, true);
  }
  publish(p, state);
  if (d) publish(d, state, true);
  return { profile: p, defender: d, state, sector };
}
