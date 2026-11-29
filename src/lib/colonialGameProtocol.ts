import { BUILDINGS, SITES, type Building, type Action } from './colonialGame.ts';
import { PERKS, type AccountCommand, type GameMode, type Perk } from './colonialGameProgression.ts';

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).every((k) => keys.includes(k)) && keys.every((k) => Object.hasOwn(v, k));
export function parseAccountCommand(raw: unknown): { version: number; command: AccountCommand } {
  if (
    !record(raw) ||
    !Number.isSafeInteger(raw.version) ||
    (raw.version as number) < 0 ||
    (raw.version as number) > 2147483646
  )
    throw new Error('Некорректная версия профиля.');
  const version = raw.version as number;
  const invalid = () => {
    throw new Error('Некорректная команда. Клиент не может присылать состояние или награды.');
  };
  if (
    raw.op === 'start' &&
    exact(raw, ['version', 'op', 'mode']) &&
    ['campaign', 'ranked'].includes(raw.mode as string)
  )
    return { version, command: { op: 'start', mode: raw.mode as GameMode } };
  if (raw.op === 'abandon' && exact(raw, ['version', 'op'])) return { version, command: { op: 'abandon' } };
  if (raw.op === 'visibility' && exact(raw, ['version', 'op', 'visible']) && typeof raw.visible === 'boolean')
    return { version, command: { op: 'visibility', visible: raw.visible } };
  if (
    raw.op === 'upgrade' &&
    exact(raw, ['version', 'op', 'perk']) &&
    typeof raw.perk === 'string' &&
    Object.hasOwn(PERKS, raw.perk)
  )
    return { version, command: { op: 'upgrade', perk: raw.perk as Perk } };
  if (
    raw.op !== 'action' ||
    !exact(raw, ['version', 'op', 'runId', 'action']) ||
    typeof raw.runId !== 'string' ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(raw.runId) ||
    !record(raw.action)
  )
    return invalid();
  const a = raw.action;
  let action: Action;
  if (['advance', 'commission', 'repair'].includes(a.type as string) && exact(a, ['type']))
    action = { type: a.type } as Action;
  else if (
    ['upgrade', 'toggle', 'demolish'].includes(a.type as string) &&
    exact(a, ['type', 'site']) &&
    Number.isInteger(a.site) &&
    (a.site as number) >= 0 &&
    (a.site as number) < SITES.length
  )
    action = { type: a.type, site: a.site } as Action;
  else if (
    a.type === 'contract' &&
    exact(a, ['type', 'contract']) &&
    Number.isInteger(a.contract) &&
    (a.contract as number) >= 0 &&
    (a.contract as number) < 3
  )
    action = { type: 'contract', contract: a.contract as number };
  else if (
    a.type === 'trade' &&
    exact(a, ['type', 'cargo', 'direction']) &&
    ['ore', 'alloy', 'parts', 'supplies'].includes(a.cargo as string) &&
    ['buy', 'sell'].includes(a.direction as string)
  )
    action = { type: 'trade', cargo: a.cargo, direction: a.direction } as Action;
  else if (
    a.type === 'convoy' &&
    exact(a, ['type', 'cargo']) &&
    (a.cargo === 'alloy' || a.cargo === 'supplies')
  )
    action = { type: 'convoy', cargo: a.cargo };
  else if (
    a.type === 'build' &&
    exact(a, ['type', 'site', 'building']) &&
    typeof a.site === 'number' &&
    Number.isInteger(a.site) &&
    a.site >= 0 &&
    a.site < SITES.length &&
    typeof a.building === 'string' &&
    Object.hasOwn(BUILDINGS, a.building)
  )
    action = { type: 'build', site: a.site, building: a.building as Building };
  else return invalid();
  return { version, command: { op: 'action', runId: raw.runId, action } };
}
