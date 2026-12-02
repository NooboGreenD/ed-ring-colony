import {
  MEGA_TYPES,
  MEGA_RESOURCES,
  MEGA_SKILL_BY_ID,
} from './colonialStateMegasCatalog.ts';
import {
  MEGA_TOURISM_MODES,
  MEGA_RECIPES,
  type MegaCommand,
} from './colonialStateMegas.ts';
export function parseMegaCommand(
  raw: Record<string, unknown>,
  size: number,
): MegaCommand | null {
  const exact = (keys: string[]) =>
    Object.keys(raw).length === keys.length + 4 &&
    ['version', 'worldVersion', 'op', 'sector', ...keys].every((k) =>
      Object.hasOwn(raw, k),
    );
  if (
    !Number.isInteger(raw.sector) ||
    Number(raw.sector) < 0 ||
    Number(raw.sector) >= size
  )
    return null;
  const sector = Number(raw.sector),
    op = raw.op;
  const amount =
    Number.isSafeInteger(raw.amount) &&
    Number(raw.amount) > 0 &&
    Number(raw.amount) <= 3_000_000;
  if (
    op === 'megaBuild' &&
    exact(['kind']) &&
    typeof raw.kind === 'string' &&
    Object.hasOwn(MEGA_TYPES, raw.kind)
  )
    return { op, sector, kind: raw.kind as keyof typeof MEGA_TYPES };
  if (
    op === 'megaLearn' &&
    exact(['node']) &&
    typeof raw.node === 'string' &&
    MEGA_SKILL_BY_ID.has(raw.node)
  )
    return { op, sector, node: raw.node };
  if (
    (op === 'megaToggle' || op === 'megaAutoReserve') &&
    exact(['enabled']) &&
    typeof raw.enabled === 'boolean'
  )
    return { op, sector, enabled: raw.enabled };
  if (op === 'megaRelief' && exact([])) return { op, sector };
  if (
    op === 'megaReserve' &&
    exact(['resource', 'amount', 'mode']) &&
    MEGA_RESOURCES.includes(raw.resource as never) &&
    amount &&
    ['deposit', 'withdraw'].includes(raw.mode as string)
  )
    return {
      op,
      sector,
      resource: raw.resource as import('./colonialGame.ts').Resource,
      amount: Number(raw.amount),
      mode: raw.mode as 'deposit' | 'withdraw',
    };
  if (
    op === 'megaBank' &&
    exact(['amount', 'mode']) &&
    amount &&
    ['deposit', 'withdraw', 'collect'].includes(raw.mode as string)
  )
    return {
      op,
      sector,
      amount: Number(raw.amount),
      mode: raw.mode as 'deposit' | 'withdraw' | 'collect',
    };
  if (
    op === 'megaOrder' &&
    exact(['side', 'resource', 'quantity']) &&
    ['buy', 'sell'].includes(raw.side as string) &&
    MEGA_RESOURCES.includes(raw.resource as never) &&
    raw.resource !== 'credits' &&
    Number.isInteger(raw.quantity) &&
    Number(raw.quantity) > 0 &&
    Number(raw.quantity) <= 1000
  )
    return {
      op,
      sector,
      side: raw.side as 'buy' | 'sell',
      resource: raw.resource as Exclude<import('./colonialGame.ts').Resource, 'credits'>,
      quantity: Number(raw.quantity),
    };
  if (
    op === 'megaContract' &&
    exact(['destination', 'batches']) &&
    Number.isInteger(raw.destination) &&
    Number(raw.destination) >= 0 &&
    Number(raw.destination) < size &&
    Number.isInteger(raw.batches) &&
    Number(raw.batches) > 0 &&
    Number(raw.batches) <= 11
  )
    return {
      op,
      sector,
      destination: Number(raw.destination),
      batches: Number(raw.batches),
    };
  if (
    op === 'megaTourism' &&
    exact(['mode']) &&
    MEGA_TOURISM_MODES.includes(raw.mode as never)
  )
    return {
      op,
      sector,
      mode: raw.mode as (typeof MEGA_TOURISM_MODES)[number],
    };
  if (
    op === 'megaRecipe' &&
    exact(['recipe']) &&
    MEGA_RECIPES.includes(raw.recipe as never)
  )
    return { op, sector, recipe: raw.recipe as (typeof MEGA_RECIPES)[number] };
  return null;
}
