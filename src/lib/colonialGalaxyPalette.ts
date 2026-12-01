/** Persistent world membership slots, never a hash of the number of colonies. */
export const PLAYER_COLORS = [
  '#f59e0b',
  '#38bdf8',
  '#e879f9',
  '#4ade80',
  '#fb7185',
  '#a78bfa',
  '#facc15',
  '#2dd4bf',
  '#f97316',
  '#818cf8',
  '#a3e635',
  '#f472b6',
  '#22d3ee',
  '#e2c6a5',
  '#c084fc',
];
export const NEUTRAL_COLOR = PLAYER_COLORS.length;
export const PIRATE_COLOR = PLAYER_COLORS.length + 1;
export const FACTION_COLORS = [...PLAYER_COLORS, '#9ca3af', '#ed4148'];
