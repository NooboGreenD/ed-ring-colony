import {
  validIdentity,
  CONSTITUTIONS,
  FACTIONS,
  EDICTS,
  LAW_OPTIONS,
  type PoliticalCommand,
  type Constitution,
  type Faction,
  type Politics,
  type LawAxis,
  type Edict,
} from './colonialPolitics.ts';
import { POLITICAL_NODE_BY_ID } from './colonialPoliticsCatalog.ts';
export function parsePoliticalCommand(
  raw: Record<string, unknown>,
  size: number,
): PoliticalCommand | null {
  const exact = (keys: string[]) =>
    Object.keys(raw).length === keys.length + 3 &&
    ['version', 'worldVersion', 'op', ...keys].every((k) => Object.hasOwn(raw, k));
  if (
    raw.op === 'realmFound' &&
    exact(['identity', 'capital', 'constitution']) &&
    validIdentity(raw.identity) &&
    Number.isInteger(raw.capital) &&
    Number(raw.capital) >= 0 &&
    Number(raw.capital) < size &&
    typeof raw.constitution === 'string' &&
    Object.hasOwn(CONSTITUTIONS, raw.constitution)
  )
    return {
      op: raw.op,
      identity: raw.identity,
      capital: Number(raw.capital),
      constitution: raw.constitution as Constitution,
    };
  if (raw.op === 'realmIdentity' && exact(['identity']) && validIdentity(raw.identity))
    return { op: raw.op, identity: raw.identity };
  if (
    raw.op === 'politicalLearn' &&
    exact(['node']) &&
    typeof raw.node === 'string' &&
    POLITICAL_NODE_BY_ID.has(raw.node)
  )
    return { op: raw.op, node: raw.node };
  if (
    raw.op === 'politicalLaw' &&
    exact(['axis', 'value']) &&
    typeof raw.axis === 'string' &&
    Object.hasOwn(LAW_OPTIONS, raw.axis) &&
    typeof raw.value === 'string' &&
    (LAW_OPTIONS[raw.axis as LawAxis] as readonly string[]).includes(raw.value)
  )
    return { op: raw.op, axis: raw.axis as LawAxis, value: raw.value };
  if (
    raw.op === 'politicalCoalition' &&
    exact(['factions']) &&
    Array.isArray(raw.factions) &&
    raw.factions.length === 2 &&
    new Set(raw.factions).size === 2 &&
    raw.factions.every((f) => FACTIONS.some((x) => x.id === f))
  )
    return { op: raw.op, factions: raw.factions as [Faction, Faction] };
  if (
    raw.op === 'politicalBudget' &&
    exact(['budget']) &&
    typeof raw.budget === 'string' &&
    ['austere', 'standard', 'generous'].includes(raw.budget)
  )
    return { op: raw.op, budget: raw.budget as Politics['budget'] };
  if (
    raw.op === 'politicalEdict' &&
    exact(['edict', 'enabled']) &&
    typeof raw.edict === 'string' &&
    Object.hasOwn(EDICTS, raw.edict) &&
    typeof raw.enabled === 'boolean'
  )
    return { op: raw.op, edict: raw.edict as Edict, enabled: raw.enabled };
  if (
    raw.op === 'politicalPetition' &&
    exact(['choice']) &&
    typeof raw.choice === 'string' &&
    ['invest', 'mediate', 'refuse'].includes(raw.choice)
  )
    return {
      op: raw.op,
      choice: raw.choice as 'invest' | 'mediate' | 'refuse',
    };
  return null;
}
