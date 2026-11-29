/** Stable IDs, new spiral-arm route topology. Axial coordinates are legacy metadata only. */
export const GALAXY_RADIUS = 29;
export const GALAXY_SIZE = 2611;
export const MAX_WORLD_PLAYERS = 15;
export const SPECIAL_POINTS = {
  trade: { name: 'Торговый узел', description: '+15 кредитов за смену', resource: 'credits', amount: 15 },
  archive: { name: 'Древний архив', description: '+3 исследования за смену', resource: 'data', amount: 3 },
  forge: { name: 'Промышленный реликт', description: '+4 сплава за смену', resource: 'alloy', amount: 4 },
  garden: {
    name: 'Биосферный заповедник',
    description: '+5 снабжения за смену',
    resource: 'supplies',
    amount: 5,
  },
} as const;
export type Sector = {
  id: number;
  q: number;
  r: number;
  name: string;
  resource: 'ore' | 'alloy' | 'parts' | 'supplies';
  richness: number;
  gateway: boolean;
  arm: number;
  special: keyof typeof SPECIAL_POINTS | null;
  x: number;
  y: number;
  height: number;
};
const names = [
  'Сол',
  'Сириус',
  'Вега',
  'Альтаир',
  'Эридан',
  'Тау Кита',
  'Капелла',
  'Ригель',
  'Антарес',
  'Арктур',
  'Денеб',
  'Альдебаран',
  'Процион',
  'Полярная',
  'Фомальгаут',
  'Алькор',
  'Мицар',
  'Спика',
  'Регул',
  'Беллатрикс',
  'Альферац',
  'Мира',
  'Садр',
  'Менкалинан',
  'Меропа',
  'Альциона',
  'Электра',
  'Атлас',
  'Майя',
  'Тайгета',
  'Целена',
  'Астеропа',
  'Плеона',
  'Заурак',
  'Дабих',
  'Нашира',
  'Альгеди',
  'Шаула',
  'Саргас',
  'Джаббах',
  'Акраб',
  'Лесат',
  'Граффиас',
  'Сабик',
  'Расальхаг',
  'Унукальхай',
  'Альфекка',
  'Изар',
  'Муфрид',
  'Сегин',
  'Каф',
  'Рукбах',
  'Шедар',
  'Ахернар',
  'Альнаир',
  'Авиор',
  'Миаплацидус',
  'Сухайль',
  'Наос',
  'Альсухайль',
  'Канопус',
];

const coords: [number, number][] = [];
// Historical ID enumeration, then append rings. No original owner ID changes.
for (let q = -4; q <= 4; q++)
  for (let r = -4; r <= 4; r++)
    if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 4) coords.push([q, r]);
for (let ring = 5; ring <= GALAXY_RADIUS; ring++)
  for (let q = -ring; q <= ring; q++)
    for (let r = -ring; r <= ring; r++)
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) === ring) coords.push([q, r]);
const indexToId = new Map<string, number>();
const physical: number[] = [];
for (let id = 0; id < GALAXY_SIZE; id++) {
  const arm = id % 4,
    local = Math.floor(id / 4),
    length = Math.floor((GALAXY_SIZE - 1 - arm) / 4) + 1;
  let index = local;
  // Leave four far-edge slots on each arm to appended IDs for new arrivals.
  // A bijective swap keeps the early, potentially occupied IDs on ordinary routes.
  [2, 4, 6, 7].forEach((slot, i) => {
    if (local === slot) index = length - 1 - i;
    else if (local === length - 1 - i) index = slot;
  });
  physical[id] = index;
  indexToId.set(`${arm}/${index}`, id);
}
export const GALAXY: Sector[] = coords.map(([q, r], id) => {
  const arm = id % 4,
    index = physical[id],
    row = 93 - Math.floor(index / 7),
    lane = index % 7;
  const radius = 18 + row * 1.6,
    angle = (arm * Math.PI) / 2 + 0.82 * Math.log(1 + row / 18) + ((lane - 3) * 1.35) / radius;
  const gateway = [0, 2, 4, 6, 7].includes(index);
  const special =
    !gateway && id % 89 === 40
      ? (['trade', 'archive', 'forge', 'garden'] as const)[Math.floor(id / 89) % 4]
      : null;
  return {
    id,
    q,
    r,
    name: names[id] ?? `Рубеж ${String(id + 1).padStart(3, '0')}`,
    resource: (['ore', 'alloy', 'parts', 'supplies'] as const)[id % 4],
    richness: 1 + (id % 3),
    gateway,
    arm,
    special,
    x: Math.cos(angle) * radius * 14,
    y: Math.sin(angle) * radius * 14,
    height: Math.sin(id * 12.9898) * 2.2,
  };
});
export const STARTER_IDS = GALAXY.filter((s) => s.gateway).map((s) => s.id);
export const GALAXY_ROUTES: [number, number][] = [];
for (const s of GALAXY) {
  const i = physical[s.id];
  for (const next of [i % 7 < 6 ? i + 1 : -1, i + 7]) {
    const b = indexToId.get(`${s.arm}/${next}`);
    if (b !== undefined) GALAXY_ROUTES.push([s.id, b]);
  }
}
// Only three crossing corridors between neighboring arms, not invisible hex adjacency.
for (const row of [10, 45, 80])
  for (let arm = 0; arm < 4; arm++) {
    const a = indexToId.get(`${arm}/${row * 7 + 3}`),
      b = indexToId.get(`${(arm + 1) % 4}/${row * 7 + 3}`);
    if (a !== undefined && b !== undefined) GALAXY_ROUTES.push([a, b]);
  }
export const GALAXY_NEIGHBORS: number[][] = Array.from({ length: GALAXY_SIZE }, () => []);
for (const [a, b] of GALAXY_ROUTES) {
  GALAXY_NEIGHBORS[a].push(b);
  GALAXY_NEIGHBORS[b].push(a);
}
export const adjacent = (a: number, b: number) => GALAXY_NEIGHBORS[a]?.includes(b) ?? false;
export function systemPosition(id: number): [number, number, number] {
  const s = GALAXY[id];
  return [s.x / 14, s.height, s.y / 14];
}
