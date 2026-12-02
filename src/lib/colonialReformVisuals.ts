import type { PoliticalNode } from './colonialPoliticsCatalog.ts';
import { MEGA_TYPES, type MegaType } from './colonialStateMegasCatalog.ts';

/** Display-only metadata. Unlock rules remain authoritative in megaUnlock. */
export const REFORM_GLYPHS: Record<string, string> = {
  constitution: 'M4 21h16M6 21V10h12v11M3 10l9-7 9 7H3M10 14v7m4-7v7',
  treasury: 'M3 9l9-6 9 6H3m2 4v5m5-5v5m4-5v5m5-5v5M3 21h18',
  industry: 'M3 21V10l6 4V9l6 4V3h4l2 18H3m3-4h2m3 0h2m3 0h2',
  science: 'M9 3h6m-5 0v7L4 20h16l-6-10V3M8 15h8',
  welfare: 'M12 21C-6 10 5 0 12 8c7-8 18 2 0 13zM8 12h8m-4-4v8',
  security: 'M12 3l8 3v6c0 5-5 8-8 10-3-2-8-5-8-10V6l8-3zm-4 9 3 3 5-6',
  logistics: 'M3 4h6v6H3zm12 10h6v6h-6zM6 10v7h9M9 7h9v7',
  culture: 'M4 21h16M6 21V10h12v11M3 10l9-7 9 7M9 14v3m6-3v3',
  diplomacy: 'M3 7h6l6 10h6M3 17h6L15 7h6M18 4l3 3-3 3m0 4 3 3-3 3',
  justice: 'M12 3v18M6 21h12M3 7h18M6 7l-4 8h8L6 7zm12 0-4 8h8l-4-8z',
  frontier: 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7zm0 7v6m-3-3h6',
  ecology: 'M20 3C9 2 2 7 4 15c2 8 17 7 16-12zM5 20 16 8m-5 5v-5m0 5h5',
};
export const DEFAULT_REFORM_GLYPH = 'M12 3l9 9-9 9-9-9 9-9zM8 12h8m-4-4v8';
export function reformMegaTypes(branch: string): MegaType[] {
  return (Object.keys(MEGA_TYPES) as MegaType[]).filter(
    (type) => MEGA_TYPES[type].branch === branch,
  );
}
export function reformVisualState(node: PoliticalNode, learned: readonly string[]) {
  if (learned.includes(node.id)) return 'learned';
  return node.parents.every((id) => learned.includes(id)) ? 'available' : 'locked';
}
export const REFORM_STATE_LABELS = {
  learned: 'Принята',
  available: 'Предшественники приняты',
  locked: 'Нужны предшественники',
} as const;
