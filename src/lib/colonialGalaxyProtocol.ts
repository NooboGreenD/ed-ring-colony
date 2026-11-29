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
  const head = ['version', 'worldVersion', 'op'];
  let command: EmpireCommand;
  if (raw.op === 'action' && exact(raw, [...head, 'action'])) {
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
  else if (raw.op === 'visibility' && exact(raw, [...head, 'visible']) && typeof raw.visible === 'boolean')
    command = { op: 'visibility', visible: raw.visible };
  else if (raw.op === 'relief' && exact(raw, head)) command = { op: 'relief' };
  else if (
    raw.op === 'sector' &&
    exact(raw, [...head, 'sector', 'mode', 'strength']) &&
    Number.isInteger(raw.sector) &&
    (raw.sector as number) >= 0 &&
    (raw.sector as number) < GALAXY_SIZE &&
    ['claim', 'attack', 'fortify', 'develop'].includes(raw.mode as string) &&
    Number.isInteger(raw.strength) &&
    (raw.strength as number) >= 1 &&
    (raw.strength as number) <= 6
  )
    command = {
      op: 'sector',
      sector: raw.sector as number,
      mode: raw.mode as 'claim' | 'attack' | 'fortify' | 'develop',
      strength: raw.strength as number,
    };
  else throw Error('Некорректный приказ. Состояние, владельца и награды задаёт только сервер.');
  return { version: raw.version as number, worldVersion: raw.worldVersion as number, command };
}
