/** Stable IDs, new spiral-arm route topology. Axial coordinates are legacy metadata only. */
export const GALAXY_RADIUS = 93;
export const GALAXY_SIZE = 26110;
export const GALAXY_ARMS = 10;
export const GALAXY_LANES = 30;
export const GALAXY_ROWS = Math.ceil(GALAXY_SIZE / GALAXY_ARMS / GALAXY_LANES);
export const LEGACY_STARTERS = [0, 1, 2, 3, ...Array.from({ length: 16 }, (_, i) => 2595 + i)];
export const MAX_WORLD_PLAYERS = 15;
export const SPECIAL_POINTS = {
  relic: {
    name: 'Инопланетная реликвия',
    description: '+50% выпуска всех ресурсов на 10 смен; затем потеря контроля и блокировка на 144 смены',
    resource: 'data',
    amount: 0,
  },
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
  radial: number;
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
// Stable IDs are assigned to a wider, densely populated ten-arm grid. Reserve
// existing starting IDs on the rim; neither ownership nor economic metadata move IDs.
const slots = new Array<number>(GALAXY_SIZE).fill(-1);
const physical: number[] = new Array(GALAXY_SIZE);
const indexToId = new Map<string, number>();
function place(id: number, arm: number, index: number) {
  slots[index * GALAXY_ARMS + arm] = id;
  physical[id] = index;
  indexToId.set(`${arm}/${index}`, id);
}
export const CORE_ID = GALAXY_SIZE - 1;
function slotPoint(arm: number, index: number) {
  const radial = 1 - Math.floor(index / GALAXY_LANES) / (GALAXY_ROWS - 1);
  const radius = 12 + 154 * radial;
  const angle =
    (arm * Math.PI * 2) / GALAXY_ARMS +
    3.8 * Math.pow(radial, 0.65) +
    ((index % GALAXY_LANES) / (GALAXY_LANES - 1) - 0.5) * 0.44;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, radial };
}
// Maximin sampling on the actual spiral disk, not ID modulo or a rim ring.
// Two starts per arm, large physical separation; special IDs keep their income type.
const candidates = Array.from({ length: GALAXY_SIZE }, (_, slot) => {
  const arm = slot % GALAXY_ARMS,
    index = Math.floor(slot / GALAXY_ARMS);
  return { slot, arm, index, ...slotPoint(arm, index) };
}).filter(
  (c) =>
    c.index % 3 === 0 && Math.floor(c.index / GALAXY_LANES) >= 5 && Math.floor(c.index / GALAXY_LANES) <= 80,
);
function spread(ids: number[], maxPerArm: number, seed: { x: number; y: number }) {
  const distances = new Float64Array(candidates.length).fill(Infinity),
    counts = new Array<number>(GALAXY_ARMS).fill(0);
  let last = seed;
  for (const id of ids) {
    let best = -1,
      score = -1;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      distances[i] = Math.min(distances[i], (c.x - last.x) ** 2 + (c.y - last.y) ** 2);
      if (slots[c.slot] === -1 && counts[c.arm] < maxPerArm && distances[i] > score) {
        score = distances[i];
        best = i;
      }
    }
    if (best < 0) throw Error('Map distribution exhausted');
    const c = candidates[best];
    place(id, c.arm, c.index);
    counts[c.arm]++;
    last = c;
    if (id === ids[0]) distances.fill(Infinity);
  }
}
place(CORE_ID, 0, (GALAXY_ROWS - 1) * GALAXY_LANES);
// A central seed encourages starts throughout the disk, including inner regions.
spread(LEGACY_STARTERS, 2, { x: 0, y: 0 });
const startIndex = physical[0],
  startArm = Array.from(indexToId.entries())
    .find(([, id]) => id === 0)![0]
    .split('/')[0];
place(4, Number(startArm), startIndex + 1); // Stable first expansion 0 → 4.
const specialIds = Array.from({ length: GALAXY_SIZE }, (_, id) => id).filter(
  (id) => !LEGACY_STARTERS.includes(id) && id % 89 === 40,
);
spread(specialIds, Math.ceil(specialIds.length / GALAXY_ARMS), { x: 0, y: 0 });
let cursor = 0;
for (let id = 0; id < GALAXY_SIZE; id++) {
  if (physical[id] !== undefined) continue;
  while (slots[cursor] !== -1) cursor++;
  place(id, cursor % GALAXY_ARMS, Math.floor(cursor / GALAXY_ARMS));
  cursor++;
}
const arms = new Array<number>(GALAXY_SIZE);
for (let i = 0; i < slots.length; i++) arms[slots[i]] = i % GALAXY_ARMS;
export const GALAXY: Sector[] = coords.slice(0, GALAXY_SIZE).map(([q, r], id) => {
  const arm = arms[id],
    index = physical[id],
    row = Math.floor(index / GALAXY_LANES),
    lane = index % GALAXY_LANES;
  const radial = 1 - row / (GALAXY_ROWS - 1);
  const jitter = Math.sin(id * 127.1 + 31.7);
  const radius = 12 + 154 * radial + jitter * 0.65;
  const angle =
    (arm * Math.PI * 2) / GALAXY_ARMS +
    3.8 * Math.pow(radial, 0.65) +
    (lane / (GALAXY_LANES - 1) - 0.5) * 0.44 +
    Math.cos(id * 91.17) * 0.004;
  const gateway = LEGACY_STARTERS.includes(id);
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
    special: id >= 12000 && id < 12010 ? 'relic' : special,
    radial,
    x: id === CORE_ID ? 0 : Math.cos(angle) * radius * 14,
    y: id === CORE_ID ? 0 : Math.sin(angle) * radius * 14,
    // Give the dense disk visible depth at local zoom, while keeping its thin
    // spiral silhouette. Shared by stars, routes, labels and influence spheres;
    // x/y positions and authoritative adjacency remain unchanged.
    height: Math.sin(id * 12.9898) * (0.25 + radial * 0.45) * 3.5,
  };
});
export const STARTER_IDS = GALAXY.filter((s) => s.gateway).map((s) => s.id);
export const GALAXY_ROUTES: [number, number][] = [];
for (const s of GALAXY) {
  const i = physical[s.id];
  for (const next of [i % GALAXY_LANES < GALAXY_LANES - 1 ? i + 1 : -1, i + GALAXY_LANES]) {
    const b = indexToId.get(`${s.arm}/${next}`);
    if (b !== undefined) GALAXY_ROUTES.push([s.id, b]);
  }
}
// Sparse, undirected corridors between each neighboring arm, plus a real
// central system joining all ten. All are authoritative expansion routes.
export const ARM_CROSSINGS: [number, number][] = [];
for (const row of [28, 58])
  for (let arm = 0; arm < GALAXY_ARMS; arm++) {
    const a = indexToId.get(`${arm}/${row * GALAXY_LANES + GALAXY_LANES - 1}`)!,
      b = indexToId.get(`${(arm + 1) % GALAXY_ARMS}/${row * GALAXY_LANES}`)!;
    ARM_CROSSINGS.push([a, b]);
  }
export const CORE_ROUTES: [number, number][] = [];
for (let arm = 1; arm < GALAXY_ARMS; arm++)
  CORE_ROUTES.push([CORE_ID, indexToId.get(`${arm}/${(GALAXY_ROWS - 1) * GALAXY_LANES}`)!]);
GALAXY_ROUTES.push(...ARM_CROSSINGS, ...CORE_ROUTES);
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

export function systemName(id: number, catalog: Record<number, string> = {}) {
  return catalog[id] ?? GALAXY[id]?.name ?? `Система ${id + 1}`;
}
