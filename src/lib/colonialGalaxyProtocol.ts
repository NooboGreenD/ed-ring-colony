import { parseAdmiraltyCommand } from './colonialAdmiraltyProtocol.ts';
import { parseMegaCommand } from './colonialStateMegasProtocol.ts';
import { parsePoliticalCommand } from './colonialPoliticsProtocol.ts';
import { NAVY_RESEARCH } from './colonialNavyResearch.ts';
import {
  COMMANDER_TALENTS,
  validBattleOrders,
  type CommanderTalent,
} from './colonialTacticalBattle.ts';
import { FORMATIONS, validManifest, type FleetPlan } from './colonialFleetOrders.ts';
import { OUTPOST_MODULES, type OutpostModule } from './colonialOutposts.ts';
import { EXPEDITION_MISSIONS, type ExpeditionMission } from './colonialExpeditions.ts';
import { EMPIRE_SKILLS, type EmpireSkill } from './colonialEmpireSkills.ts';
import { SHIPS, SPECIALTIES, type Ship, type Specialty } from './colonialFleet.ts';
import { RESOURCE_NAMES, type Resource } from './colonialGame.ts';
import { parseAccountCommand } from './colonialGameProtocol.ts';
import { GALAXY_SIZE, TECH, type EmpireCommand, type Technology } from './colonialGalaxy.ts';
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
export function parseGalaxyCommand(raw: unknown): {
  version: number;
  worldVersion: number;
  command: EmpireCommand;
} {
  if (
    !record(raw) ||
    !Number.isSafeInteger(raw.version) ||
    (raw.version as number) < 0 ||
    (raw.version as number) > 2147483646 ||
    !Number.isSafeInteger(raw.worldVersion) ||
    (raw.worldVersion as number) < 1
  )
    throw Error('Некорректная версия.');
  const naval = parseAdmiraltyCommand(raw, GALAXY_SIZE);
  if (naval) return { version: Number(raw.version), worldVersion: Number(raw.worldVersion), command: naval };
  const mega = parseMegaCommand(raw, GALAXY_SIZE);
  if (mega) return { version: Number(raw.version), worldVersion: Number(raw.worldVersion), command: mega };
  const political = parsePoliticalCommand(raw, GALAXY_SIZE);
  if (political)
    return { version: Number(raw.version), worldVersion: Number(raw.worldVersion), command: political };
  const head = ['version', 'worldVersion', 'op'];
  let command: EmpireCommand;
  if (
    raw.op === 'dyson' &&
    exact(raw, [...head, 'resource', 'amount']) &&
    typeof raw.resource === 'string' &&
    Object.hasOwn(RESOURCE_NAMES, raw.resource) &&
    Number.isSafeInteger(raw.amount) &&
    (raw.amount as number) > 0 &&
    (raw.amount as number) <= 100000
  )
    command = {
      op: 'dyson',
      resource: raw.resource as Resource,
      amount: raw.amount as number,
    };
  else if (
    raw.op === 'flotillaCreate' &&
    exact(raw, [...head, 'name', 'sector', 'ships', 'formation', 'commander']) &&
    typeof raw.name === 'string' &&
    raw.name.trim().length > 0 &&
    raw.name.trim().length <= 40 &&
    Number.isInteger(raw.sector) &&
    Number(raw.sector) >= 0 &&
    Number(raw.sector) < GALAXY_SIZE &&
    validManifest(raw.ships) &&
    typeof raw.formation === 'string' &&
    Object.hasOwn(FORMATIONS, raw.formation) &&
    (raw.commander === null ||
      (Number.isInteger(raw.commander) && Number(raw.commander) >= 1 && Number(raw.commander) <= 3))
  )
    command = {
      op: 'flotillaCreate',
      name: raw.name.trim(),
      sector: raw.sector as number,
      ships: raw.ships as import('./colonialFleetOrders.ts').ShipManifest,
      formation: raw.formation as keyof typeof FORMATIONS,
      commander: raw.commander as number | null,
    };
  else if (
    (raw.op === 'flotillaMove' || raw.op === 'flotillaBattle') &&
    exact(raw, [...head, 'id', 'sector']) &&
    Number.isSafeInteger(raw.id) &&
    Number(raw.id) > 0 &&
    Number.isInteger(raw.sector) &&
    Number(raw.sector) >= 0 &&
    Number(raw.sector) < GALAXY_SIZE
  )
    command = {
      op: raw.op,
      id: raw.id as number,
      sector: raw.sector as number,
    };
  else if (
    raw.op === 'flotillaDisband' &&
    exact(raw, [...head, 'id']) &&
    Number.isSafeInteger(raw.id) &&
    Number(raw.id) > 0
  )
    command = { op: 'flotillaDisband', id: raw.id as number };
  else if (
    raw.op === 'navyResearch' &&
    exact(raw, [...head, 'research']) &&
    NAVY_RESEARCH.some((n) => n.id === raw.research)
  )
    command = { op: 'navyResearch', research: raw.research as string };
  else if (
    raw.op === 'fleetTactics' &&
    exact(raw, [...head, 'tactics']) &&
    validBattleOrders(raw.tactics)
  )
    command = { op: 'fleetTactics', tactics: raw.tactics };
  else if (
    (raw.op === 'fleetMove' || raw.op === 'scoutBuild') &&
    exact(raw, [...head, 'sector']) &&
    Number.isInteger(raw.sector) &&
    Number(raw.sector) >= 0 &&
    Number(raw.sector) < GALAXY_SIZE
  )
    command = { op: raw.op, sector: raw.sector as number };
  else if (
    raw.op === 'scoutOrder' &&
    exact(raw, [...head, 'id', 'mode']) &&
    Number.isSafeInteger(raw.id) &&
    Number(raw.id) > 0 &&
    ['explore', 'recall', 'pause', 'scrap'].includes(String(raw.mode))
  )
    command = {
      op: 'scoutOrder',
      id: raw.id as number,
      mode: raw.mode as 'explore' | 'recall' | 'pause' | 'scrap',
    };
  else if (
    raw.op === 'commanderTalent' &&
    exact(raw, [...head, 'id', 'talent']) &&
    Number.isInteger(raw.id) &&
    Number(raw.id) >= 1 &&
    Number(raw.id) <= 3 &&
    typeof raw.talent === 'string' &&
    Object.hasOwn(COMMANDER_TALENTS, raw.talent)
  )
    command = {
      op: 'commanderTalent',
      id: raw.id as number,
      talent: raw.talent as CommanderTalent,
    };
  else if (
    raw.op === 'ship' &&
    exact(raw, [...head, 'ship', 'quantity']) &&
    typeof raw.ship === 'string' &&
    Object.hasOwn(SHIPS, raw.ship) &&
    Number.isInteger(raw.quantity) &&
    (raw.quantity as number) >= 1 &&
    (raw.quantity as number) <= 10
  )
    command = {
      op: 'ship',
      ship: raw.ship as Ship,
      quantity: raw.quantity as number,
    };
  else if (
    raw.op === 'fleetPlan' &&
    exact(raw, [...head, 'plan']) &&
    record(raw.plan) &&
    exact(raw.plan, ['ships', 'formation', 'home']) &&
    validManifest(raw.plan.ships) &&
    typeof raw.plan.formation === 'string' &&
    Object.hasOwn(FORMATIONS, raw.plan.formation) &&
    (raw.plan.home === null ||
      (Number.isInteger(raw.plan.home) &&
        (raw.plan.home as number) >= 0 &&
        (raw.plan.home as number) < GALAXY_SIZE))
  )
    command = { op: 'fleetPlan', plan: raw.plan as FleetPlan };
  else if (
    raw.op === 'recruit' &&
    exact(raw, [...head, 'specialty']) &&
    typeof raw.specialty === 'string' &&
    Object.hasOwn(SPECIALTIES, raw.specialty)
  )
    command = { op: 'recruit', specialty: raw.specialty as Specialty };
  else if (
    raw.op === 'commander' &&
    exact(raw, [...head, 'id', 'mode']) &&
    Number.isInteger(raw.id) &&
    (raw.id as number) >= 1 &&
    (raw.id as number) <= 3 &&
    ['train', 'assign'].includes(raw.mode as string)
  )
    command = {
      op: 'commander',
      id: raw.id as number,
      mode: raw.mode as 'train' | 'assign',
    };
  else if (
    raw.op === 'battle' &&
    exact(raw, [...head, 'sector']) &&
    Number.isInteger(raw.sector) &&
    (raw.sector as number) >= 0 &&
    (raw.sector as number) < GALAXY_SIZE
  )
    command = { op: 'battle', sector: raw.sector as number };
  else if (
    raw.op === 'outpost' &&
    exact(raw, [...head, 'sector', 'module']) &&
    Number.isInteger(raw.sector) &&
    (raw.sector as number) >= 0 &&
    (raw.sector as number) < GALAXY_SIZE &&
    typeof raw.module === 'string' &&
    Object.hasOwn(OUTPOST_MODULES, raw.module)
  )
    command = {
      op: 'outpost',
      sector: raw.sector as number,
      module: raw.module as OutpostModule,
    };
  else if (raw.op === 'action' && exact(raw, [...head, 'action'])) {
    const parsed = parseAccountCommand({
      version: raw.version,
      op: 'action',
      runId: '11111111-1111-4111-8111-111111111111',
      action: raw.action,
    }).command;
    if (
      parsed.op !== 'action' ||
      parsed.action.type === 'commission' ||
      parsed.action.type === 'convoy' ||
      parsed.action.type === 'contract' ||
      parsed.action.type === 'advance'
    )
      throw Error(
        'Ручные смены, миссии и мгновенные конвои отключены. Смена проходит автоматически каждые 10 минут.',
      );
    command = { op: 'action', action: parsed.action };
  } else if (
    raw.op === 'research' &&
    exact(raw, [...head, 'tech']) &&
    typeof raw.tech === 'string' &&
    Object.hasOwn(TECH, raw.tech)
  )
    command = { op: 'research', tech: raw.tech as Technology };
  else if (
    raw.op === 'skill' &&
    exact(raw, [...head, 'skill']) &&
    typeof raw.skill === 'string' &&
    Object.hasOwn(EMPIRE_SKILLS, raw.skill)
  )
    command = { op: 'skill', skill: raw.skill as EmpireSkill };
  else if (
    raw.op === 'expedition' &&
    exact(raw, [...head, 'mission']) &&
    typeof raw.mission === 'string' &&
    Object.hasOwn(EXPEDITION_MISSIONS, raw.mission)
  )
    command = { op: 'expedition', mission: raw.mission as ExpeditionMission };
  else if (
    raw.op === 'visibility' &&
    exact(raw, [...head, 'visible']) &&
    typeof raw.visible === 'boolean'
  )
    command = { op: 'visibility', visible: raw.visible };
  else if (
    raw.op === 'expansion' &&
    exact(raw, [...head, 'paused']) &&
    typeof raw.paused === 'boolean'
  )
    command = { op: 'expansion', paused: raw.paused };
  else if (raw.op === 'relief' && exact(raw, head)) command = { op: 'relief' };
  else if (
    raw.op === 'sector' &&
    exact(raw, [...head, 'sector', 'mode', 'strength']) &&
    Number.isInteger(raw.sector) &&
    (raw.sector as number) >= 0 &&
    (raw.sector as number) < GALAXY_SIZE &&
    ['claim', 'attack', 'fortify', 'develop', 'abandon'].includes(raw.mode as string) &&
    Number.isInteger(raw.strength) &&
    (raw.strength as number) >= 1 &&
    (raw.strength as number) <= 6
  )
    command = {
      op: 'sector',
      sector: raw.sector as number,
      mode: raw.mode as 'claim' | 'attack' | 'fortify' | 'develop' | 'abandon',
      strength: raw.strength as number,
    };
  else throw Error('Некорректный приказ. Состояние, владельца и награды задаёт только сервер.');
  return {
    version: raw.version as number,
    worldVersion: raw.worldVersion as number,
    command,
  };
}
