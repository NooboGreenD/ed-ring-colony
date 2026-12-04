import {
  NAVAL_PROGRAMS,
  NAVAL_DURATIONS,
  NAVAL_RESOURCES,
  NAVAL_TREASURY_CAP,
  type AdmiraltyCommand,
  type NavalLevel,
  type NavalResource,
} from './colonialAdmiraltyRules.ts';
export function parseAdmiraltyCommand(
  raw: Record<string, unknown>,
  size: number,
): AdmiraltyCommand | null {
  const exact = (keys: string[]) =>
    Object.keys(raw).length === keys.length + 3 &&
    ['version', 'worldVersion', 'op', ...keys].every((k) => Object.hasOwn(raw, k));
  if (raw.op === 'admiraltyStop' && exact([])) return { op: 'admiraltyStop' };
  if (!Number.isInteger(raw.sector) || Number(raw.sector) < 0 || Number(raw.sector) >= size)
    return null;
  const sector = Number(raw.sector);
  if (
    raw.op === 'admiraltyProgram' &&
    exact(['sector', 'level', 'cycles']) &&
    typeof raw.level === 'string' &&
    Object.hasOwn(NAVAL_PROGRAMS, raw.level) &&
    NAVAL_DURATIONS.includes(raw.cycles as never)
  )
    return {
      op: raw.op,
      sector,
      level: raw.level as NavalLevel,
      cycles: raw.cycles as 6 | 12 | 24,
    };
  if (
    raw.op === 'admiraltyTransfer' &&
    exact(['sector', 'resource', 'amount', 'mode']) &&
    NAVAL_RESOURCES.includes(raw.resource as never) &&
    Number.isSafeInteger(raw.amount) &&
    Number(raw.amount) > 0 &&
    Number(raw.amount) <= NAVAL_TREASURY_CAP &&
    ['deposit', 'withdraw'].includes(raw.mode as string)
  )
    return {
      op: raw.op,
      sector,
      resource: raw.resource as NavalResource,
      amount: Number(raw.amount),
      mode: raw.mode as 'deposit' | 'withdraw',
    };
  return null;
}
