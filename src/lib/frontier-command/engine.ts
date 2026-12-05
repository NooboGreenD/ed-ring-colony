/** Frontier Command: bounded, deterministic single-player RTS simulation. No wall clock/offline rewards. */
export const SAVE_KEY = "ed-ring:frontier-command:v1";
export const DT = 0.25,
  WIDTH = 960,
  HEIGHT = 672,
  CELL = 48;
export type Layer = "orbit" | "surface";
export type View = Layer | "sector";
export type Resources = { credits: number; alloy: number; fuel: number };
export type Point = { x: number; y: number };
export type ShipKind = "scout" | "fighter" | "frigate";
export type GroundKind = "rover" | "tank";
export type UnitKind = ShipKind | GroundKind;
export type BuildingKind =
  "hq" | "mine" | "reactor" | "barracks" | "turret" | "uplink";
export type Skill = "tactics" | "engineering" | "logistics";
export type Side = "player" | "enemy";
export type Order = {
  type: "move" | "attack";
  point: Point;
  target?: string;
  path: Point[];
};
export type Unit = Point & {
  id: string;
  kind: UnitKind;
  side: Side;
  system: string;
  hp: number;
  shield: number;
  heading: number;
  cooldown: number;
  quiet: number;
  order: Order | null;
};
export type Building = Point & {
  id: string;
  kind: BuildingKind;
  side: Side;
  system: string;
  hp: number;
  progress: number;
};
export type Sector = {
  id: string;
  name: string;
  call: string;
  x: number;
  y: number;
  links: string[];
  tier: number;
  type: string;
  description: string;
};
export const sectors: Sector[] = [
  {
    id: "haven",
    name: "Эгида",
    call: "AEGIS / 01",
    x: 125,
    y: 350,
    links: ["belt", "relay"],
    tier: 0,
    type: "ОПОРНАЯ СИСТЕМА",
    description:
      "Последний безопасный порт экспедиции. Постройте добывающий комплекс и подготовьте флот.",
  },
  {
    id: "belt",
    name: "Пояс Кеплера",
    call: "KEPLER / 02",
    x: 320,
    y: 170,
    links: ["haven", "forge"],
    tier: 1,
    type: "ДОБЫВАЮЩИЙ ПОЯС",
    description:
      "Пираты удерживают богатый металлами пояс. Очистите орбиту и высадите наземный отряд.",
  },
  {
    id: "relay",
    name: "Ретранслятор",
    call: "RELAY / 03",
    x: 335,
    y: 500,
    links: ["haven", "forge", "rift"],
    tier: 1,
    type: "УЗЕЛ СВЯЗИ",
    description:
      "Захват узла даст ресурсы, опыт и короткий маршрут к внешним системам.",
  },
  {
    id: "forge",
    name: "Кузница",
    call: "FORGE / 04",
    x: 535,
    y: 270,
    links: ["belt", "relay", "veil"],
    tier: 2,
    type: "ПРОМЫШЛЕННЫЙ МИР",
    description:
      "Укреплённая орбита и бронетехника на поверхности. Для штурма нужен усиленный флот.",
  },
  {
    id: "rift",
    name: "Разлом",
    call: "RIFT / 05",
    x: 570,
    y: 530,
    links: ["relay", "veil", "citadel"],
    tier: 2,
    type: "ПОГРАНИЧНЫЙ АНКЛАВ",
    description:
      "Опасный обходной путь к цитадели. Развёртывание базы сократит путь подкреплений.",
  },
  {
    id: "veil",
    name: "Пелена",
    call: "VEIL / 06",
    x: 750,
    y: 160,
    links: ["forge", "rift", "citadel"],
    tier: 3,
    type: "ВОЕННЫЙ ФОРПОСТ",
    description:
      "Главная перевалочная база противника. Её потеря откроет экспедиции весь сектор.",
  },
  {
    id: "citadel",
    name: "Цитадель",
    call: "CITADEL / 07",
    x: 830,
    y: 405,
    links: ["rift", "veil"],
    tier: 4,
    type: "КОМАНДНЫЙ УЗЕЛ",
    description:
      "Уничтожьте орбитальную охрану и захватите наземный штаб. Это завершит первую кампанию.",
  },
];
export const unitSpecs: Record<
  UnitKind,
  {
    name: string;
    layer: Layer;
    hp: number;
    shield: number;
    speed: number;
    range: number;
    damage: number;
    period: number;
    seconds: number;
    cost: Resources;
  }
> = {
  scout: {
    name: "Разведчик «Искра»",
    layer: "orbit",
    hp: 75,
    shield: 35,
    speed: 96,
    range: 115,
    damage: 7,
    period: 0.8,
    seconds: 4,
    cost: { credits: 80, alloy: 35, fuel: 4 },
  },
  fighter: {
    name: "Истребитель «Клин»",
    layer: "orbit",
    hp: 130,
    shield: 65,
    speed: 68,
    range: 135,
    damage: 15,
    period: 1,
    seconds: 6,
    cost: { credits: 130, alloy: 65, fuel: 8 },
  },
  frigate: {
    name: "Фрегат «Бастион»",
    layer: "orbit",
    hp: 320,
    shield: 150,
    speed: 42,
    range: 175,
    damage: 30,
    period: 1.5,
    seconds: 10,
    cost: { credits: 230, alloy: 120, fuel: 15 },
  },
  rover: {
    name: "Штурмовой ровер",
    layer: "surface",
    hp: 150,
    shield: 0,
    speed: 62,
    range: 115,
    damage: 16,
    period: 1,
    seconds: 5,
    cost: { credits: 80, alloy: 40, fuel: 0 },
  },
  tank: {
    name: "Тяжёлый танк",
    layer: "surface",
    hp: 340,
    shield: 0,
    speed: 38,
    range: 155,
    damage: 35,
    period: 1.5,
    seconds: 9,
    cost: { credits: 155, alloy: 85, fuel: 5 },
  },
};
export const buildingSpecs: Record<
  BuildingKind,
  {
    name: string;
    hp: number;
    seconds: number;
    power: number;
    cost: Resources;
    description: string;
  }
> = {
  hq: {
    name: "Экспедиционный штаб",
    hp: 1200,
    seconds: 0,
    power: 14,
    cost: { credits: 0, alloy: 0, fuel: 0 },
    description:
      "Опорный пункт: +1,5 кредита/с. Потеря штаба Эгиды завершит операцию.",
  },
  mine: {
    name: "Добывающий комплекс",
    hp: 400,
    seconds: 7,
    power: -3,
    cost: { credits: 90, alloy: 55, fuel: 0 },
    description:
      "+1,2 сплава/с. Только рядом с залежью, не более трёх в системе.",
  },
  reactor: {
    name: "Топливный реактор",
    hp: 460,
    seconds: 8,
    power: 12,
    cost: { credits: 110, alloy: 65, fuel: 0 },
    description: "+12 энергии и +0,5 топлива/с.",
  },
  barracks: {
    name: "Сборочный ангар",
    hp: 600,
    seconds: 9,
    power: -5,
    cost: { credits: 140, alloy: 85, fuel: 0 },
    description: "Производство роверов и танков; +6 к наземному лимиту.",
  },
  turret: {
    name: "Оборонительная башня",
    hp: 600,
    seconds: 6,
    power: -4,
    cost: { credits: 110, alloy: 60, fuel: 0 },
    description: "Автоматическая защита поверхности, дальность 195 м.",
  },
  uplink: {
    name: "Орбитальная верфь",
    hp: 700,
    seconds: 12,
    power: -6,
    cost: { credits: 190, alloy: 110, fuel: 5 },
    description:
      "Строительство кораблей на орбите этой системы; +4 к лимиту флота.",
  },
};
export const skillSpecs: Record<Skill, { name: string; description: string }> =
  {
    tactics: { name: "Тактика", description: "+12% урона за ранг" },
    engineering: {
      name: "Инженерия",
      description:
        "+15% корпуса за ранг; при изучении восстанавливает этот запас",
    },
    logistics: {
      name: "Логистика",
      description: "−8% стоимости производства за ранг",
    },
  };
export type QueueItem = {
  id: string;
  kind: UnitKind;
  system: string;
  remaining: number;
  total: number;
  cost: Resources;
};
export type Event = { id: number; time: number; text: string };
export type Shot = {
  id: number;
  from: Point;
  to: Point;
  layer: Layer;
  system: string;
  side: Side;
  ttl: number;
};
export type Campaign = {
  version: 1;
  tick: number;
  nextId: number;
  view: View;
  active: string;
  paused: boolean;
  speed: 1 | 2;
  status: "active" | "won" | "lost";
  resources: Resources;
  units: Unit[];
  buildings: Building[];
  owners: Record<string, Side>;
  revealed: string[];
  deployed: string[];
  capture: Record<string, number>;
  queue: QueueItem[];
  commander: { xp: number; points: number; skills: Record<Skill, number> };
  transit: null | {
    from: string;
    to: string;
    remaining: number;
    total: number;
    ids: string[];
  };
  pulse: number;
  support: number;
  events: Event[];
  shots: Shot[];
  milestones: string[];
};
export type Command =
  | { type: "view"; view: View; system?: string }
  | { type: "pause" }
  | { type: "speed" }
  | {
      type: "order";
      ids: string[];
      point: Point;
      mode: "move" | "attack";
      target?: string;
    }
  | { type: "stop"; ids: string[] }
  | { type: "jump"; to: string }
  | { type: "deploy" }
  | { type: "build"; kind: Exclude<BuildingKind, "hq">; point: Point }
  | { type: "train"; kind: UnitKind }
  | { type: "cancel"; id: string }
  | { type: "skill"; skill: Skill }
  | { type: "trade"; resource: "alloy" | "fuel" }
  | { type: "repair" }
  | { type: "pulse" }
  | { type: "support"; point: Point };
export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
export const layerOf = (u: Unit) => unitSpecs[u.kind].layer;
export const systemOf = (id: string) => sectors.find((s) => s.id === id)!;
export const owned = (s: Campaign, id: string) => s.owners[id] === "player";
export const level = (s: Campaign) =>
  1 + Math.floor(Math.sqrt(s.commander.xp / 65));
export const power = (s: Campaign, id: string) =>
  s.buildings
    .filter((b) => b.system === id && b.side === "player")
    .reduce((sum, b) => sum + buildingSpecs[b.kind].power, 0);
export const income = (s: Campaign) =>
  s.buildings
    .filter((b) => b.side === "player" && b.progress >= 1 && owned(s, b.system))
    .reduce(
      (r, b) => ({
        credits: r.credits + (b.kind === "hq" ? 1.5 : 0),
        alloy: r.alloy + (b.kind === "mine" ? 1.2 : 0),
        fuel: r.fuel + (b.kind === "reactor" ? 0.5 : 0),
      }),
      { credits: 0, alloy: 0, fuel: 0 },
    );
export const limits = (s: Campaign) => ({
  orbit: Math.min(
    24,
    6 +
      4 *
        s.buildings.filter(
          (b) => b.side === "player" && b.kind === "uplink" && b.progress >= 1,
        ).length,
  ),
  surface: Math.min(
    36,
    6 +
      6 *
        s.buildings.filter(
          (b) =>
            b.side === "player" && b.kind === "barracks" && b.progress >= 1,
        ).length,
  ),
});
export const population = (s: Campaign, l: Layer) =>
  s.units.filter((u) => u.side === "player" && layerOf(u) === l).length +
  s.queue.filter((q) => unitSpecs[q.kind].layer === l).length;
export const cost = (s: Campaign, r: Resources): Resources =>
  Object.fromEntries(
    Object.entries(r).map(([k, v]) => [
      k,
      Math.ceil(v * (1 - 0.08 * s.commander.skills.logistics)),
    ]),
  ) as Resources;
export const affordable = (s: Campaign, r: Resources) =>
  s.resources.credits >= r.credits &&
  s.resources.alloy >= r.alloy &&
  s.resources.fuel >= r.fuel;
export const maxHp = (s: Campaign, u: Unit) =>
  unitSpecs[u.kind].hp *
  (u.side === "player" ? 1 + 0.15 * s.commander.skills.engineering : 1);
export const orbitClear = (s: Campaign, id: string) =>
  !s.units.some(
    (u) => u.side === "enemy" && u.system === id && layerOf(u) === "orbit",
  );
export const deposits = (id: string): Point[] =>
  [
    { x: 264, y: 456 },
    { x: 408, y: 552 },
    { x: 648, y: 408 },
  ].map((p, i) => ({
    x: p.x + (systemOf(id).tier % 2) * 48,
    y: p.y - (i === 1 ? (systemOf(id).tier % 2) * 48 : 0),
  }));
/** Terrain is immutable campaign data. Only these tiles and live structures block pathfinding. */
export const rocks = (id: string, layer: Layer): Point[] =>
  layer === "orbit"
    ? [
        { x: 456, y: 168 },
        { x: 504, y: 216 },
        { x: 552, y: 456 },
        { x: 792, y: 504 },
      ]
    : [
        { x: 456, y: 264 },
        { x: 504, y: 264 },
        { x: 552, y: 264 },
        { x: 456, y: 312 },
        { x: 696, y: 456 },
        { x: 744, y: 456 },
      ];
const tile = (p: Point) => Math.floor(p.y / CELL) * 20 + Math.floor(p.x / CELL);
const center = (t: number): Point => ({
  x: (t % 20) * CELL + 24,
  y: Math.floor(t / 20) * CELL + 24,
});
function blocked(s: Campaign, id: string, layer: Layer) {
  const set = new Set(rocks(id, layer).map(tile));
  if (layer === "surface")
    for (const b of s.buildings.filter((b) => b.system === id))
      set.add(tile(b));
  return set;
}
export function pathfind(
  s: Campaign,
  system: string,
  layer: Layer,
  from: Point,
  to: Point,
): Point[] {
  const solid = blocked(s, system, layer),
    start = tile(from),
    requested = tile({ x: clamp(to.x, 1, 959), y: clamp(to.y, 1, 671) });
  const candidates = Array.from({ length: 280 }, (_, i) => i)
    .filter((i) => !solid.has(i))
    .sort(
      (a, b) =>
        distance(center(a), center(requested)) -
        distance(center(b), center(requested)),
    );
  const goal = candidates[0];
  if (goal === undefined) return [];
  const queue = [start],
    parent = new Map<number, number>([[start, -1]]);
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    if (n === goal) break;
    for (const next of [n - 20, n + 1, n + 20, n - 1]) {
      if (
        next < 0 ||
        next >= 280 ||
        Math.abs((next % 20) - (n % 20)) > 1 ||
        solid.has(next) ||
        parent.has(next)
      )
        continue;
      parent.set(next, n);
      queue.push(next);
    }
  }
  if (!parent.has(goal)) return [];
  const path: Point[] = [];
  for (let n = goal; n !== start; n = parent.get(n)!) path.unshift(center(n));
  if (goal === requested)
    path.push({ x: clamp(to.x, 16, 944), y: clamp(to.y, 16, 656) });
  return path;
}
const copy = (s: Campaign): Campaign => structuredClone(s);
const uid = (s: Campaign, prefix: string) => `${prefix}${s.nextId++}`;
function log(s: Campaign, text: string) {
  s.events.unshift({ id: s.nextId++, time: s.tick * DT, text });
  s.events = s.events.slice(0, 30);
}
function xp(s: Campaign, amount: number) {
  const before = level(s);
  s.commander.xp += amount;
  const gain = level(s) - before;
  if (gain > 0) {
    s.commander.points += gain;
    log(s, `Командир: уровень ${level(s)}. Очков навыков: +${gain}.`);
  }
}
function pay(s: Campaign, r: Resources) {
  for (const k of ["credits", "alloy", "fuel"] as const) s.resources[k] -= r[k];
}
function grant(s: Campaign, r: Resources) {
  for (const k of ["credits", "alloy", "fuel"] as const)
    s.resources[k] = Math.min(999999, s.resources[k] + r[k]);
}
function spawn(
  s: Campaign,
  kind: UnitKind,
  side: Side,
  system: string,
  point: Point,
) {
  const u: Unit = {
    ...point,
    id: uid(s, "u"),
    kind,
    side,
    system,
    hp:
      unitSpecs[kind].hp *
      (side === "player" ? 1 + 0.15 * s.commander.skills.engineering : 1),
    shield: unitSpecs[kind].shield,
    heading: side === "player" ? -Math.PI / 2 : Math.PI / 2,
    cooldown: 0,
    quiet: 0,
    order: null,
  };
  s.units.push(u);
  return u;
}
function structure(
  s: Campaign,
  kind: BuildingKind,
  side: Side,
  system: string,
  point: Point,
  progress = 1,
) {
  s.buildings.push({
    ...point,
    id: uid(s, "b"),
    kind,
    side,
    system,
    hp: buildingSpecs[kind].hp,
    progress,
  });
}
export function newCampaign(): Campaign {
  const s: Campaign = {
    version: 1,
    tick: 0,
    nextId: 1,
    view: "sector",
    active: "haven",
    paused: true,
    speed: 1,
    status: "active",
    resources: { credits: 620, alloy: 340, fuel: 140 },
    units: [],
    buildings: [],
    owners: { haven: "player" },
    revealed: ["haven", "belt", "relay"],
    deployed: ["haven"],
    capture: {},
    queue: [],
    commander: {
      xp: 0,
      points: 1,
      skills: { tactics: 0, engineering: 0, logistics: 0 },
    },
    transit: null,
    pulse: 0,
    support: 0,
    events: [],
    shots: [],
    milestones: [],
  };
  structure(s, "hq", "player", "haven", { x: 168, y: 552 });
  structure(s, "barracks", "player", "haven", { x: 312, y: 552 });
  structure(s, "uplink", "player", "haven", { x: 168, y: 408 });
  structure(s, "reactor", "player", "haven", { x: 72, y: 456 });
  spawn(s, "frigate", "player", "haven", { x: 168, y: 528 });
  spawn(s, "fighter", "player", "haven", { x: 240, y: 576 });
  spawn(s, "fighter", "player", "haven", { x: 312, y: 528 });
  spawn(s, "rover", "player", "haven", { x: 216, y: 504 });
  spawn(s, "rover", "player", "haven", { x: 312, y: 456 });
  for (const sys of sectors.slice(1)) {
    for (let i = 0; i < 2 + sys.tier; i++)
      spawn(
        s,
        i >= 3 ? "frigate" : i === 0 ? "scout" : "fighter",
        "enemy",
        sys.id,
        { x: 600 + (i % 3) * 84, y: 168 + Math.floor(i / 3) * 84 },
      );
    structure(s, "hq", "enemy", sys.id, { x: 792, y: 120 });
    structure(s, "turret", "enemy", sys.id, { x: 696, y: 216 });
    for (let i = 0; i < 1 + sys.tier; i++)
      spawn(s, i % 2 ? "tank" : "rover", "enemy", sys.id, {
        x: 600 + (i % 3) * 72,
        y: 264 + Math.floor(i / 3) * 72,
      });
  }
  log(
    s,
    "Экспедиция прибыла в Эгиду. Разверните добычу и восстановите контроль над сектором.",
  );
  return s;
}
export function command(
  previous: Campaign,
  action: Command,
): { state: Campaign; ok: boolean; message: string } {
  const reject = (message: string) => ({ state: previous, ok: false, message });
  if (
    previous.status !== "active" &&
    action.type !== "view" &&
    action.type !== "pause"
  )
    return reject(
      "Операция завершена. Загрузите журнал или начните новую кампанию.",
    );
  const s = copy(previous),
    sys = s.active,
    l = s.view === "surface" ? "surface" : "orbit";
  const success = (message: string) => ({ state: s, ok: true, message });
  if (action.type === "view") {
    if (!["sector", "orbit", "surface"].includes(action.view))
      return reject("Неизвестный масштаб.");
    if (action.system) {
      if (
        !s.revealed.includes(action.system) ||
        !sectors.some((v) => v.id === action.system)
      )
        return reject("Система ещё не разведана.");
      s.active = action.system;
    }
    s.view = action.view;
    return success("Масштаб изменён.");
  }
  if (action.type === "pause") {
    s.paused = !s.paused;
    return success(
      s.paused
        ? "Тактическая пауза. Можно отдавать приказы."
        : "Симуляция продолжена.",
    );
  }
  if (action.type === "speed") {
    s.speed = s.speed === 1 ? 2 : 1;
    return success(`Скорость ×${s.speed}`);
  }
  if (action.type === "skill") {
    if (
      !Object.hasOwn(skillSpecs, action.skill) ||
      s.commander.points < 1 ||
      s.commander.skills[action.skill] >= 3
    )
      return reject("Нет очков навыков или достигнут максимальный ранг.");
    s.commander.points--;
    s.commander.skills[action.skill]++;
    if (action.skill === "engineering")
      for (const u of s.units.filter((u) => u.side === "player"))
        u.hp += unitSpecs[u.kind].hp * 0.15;
    log(
      s,
      `Изучен навык «${skillSpecs[action.skill].name}», ранг ${s.commander.skills[action.skill]}.`,
    );
    return success("Навык командира улучшен.");
  }
  if (action.type === "jump") {
    if (s.transit) return reject("Флот уже выполняет гиперпереход.");
    const destination = sectors.find((v) => v.id === action.to);
    if (
      !destination ||
      !systemOf(sys).links.includes(action.to) ||
      !s.revealed.includes(action.to)
    )
      return reject("Выберите разведанную соседнюю систему.");
    const fleet = s.units.filter(
      (u) => u.side === "player" && u.system === sys && layerOf(u) === "orbit",
    );
    if (!fleet.length) return reject("В выбранной системе нет вашего флота.");
    const price = { credits: 0, alloy: 0, fuel: 12 + fleet.length * 2 };
    if (!affordable(s, price))
      return reject("Недостаточно топлива для гиперперехода.");
    pay(s, price);
    s.transit = {
      from: sys,
      to: action.to,
      total: 8,
      remaining: 8,
      ids: fleet.map((u) => u.id),
    };
    for (const u of fleet) u.order = null;
    s.view = "sector";
    log(
      s,
      `Флот вышел в гиперпространство: ${systemOf(sys).name} → ${destination.name}.`,
    );
    return success("Гиперпереход начат. В паузе отсчёт не идёт.");
  }
  if (action.type === "deploy") {
    if (
      !orbitClear(s, sys) ||
      !s.units.some(
        (u) =>
          u.side === "player" &&
          u.system === sys &&
          layerOf(u) === "orbit" &&
          !s.transit?.ids.includes(u.id),
      )
    )
      return reject(
        "Сначала обеспечьте контроль орбиты присутствующим флотом.",
      );
    if (
      s.units.some(
        (u) =>
          u.side === "player" && u.system === sys && layerOf(u) === "surface",
      )
    ) {
      s.view = "surface";
      return success("Переход к действующему десанту.");
    }
    if (population(s, "surface") + 3 > limits(s).surface)
      return reject("Нужны свободные места для трёх наземных машин.");
    const price = { credits: 80, alloy: 40, fuel: 20 };
    if (!affordable(s, price))
      return reject("Для высадки нужно 80 кредитов, 40 сплава и 20 топлива.");
    pay(s, price);
    spawn(s, "tank", "player", sys, { x: 168, y: 552 });
    spawn(s, "rover", "player", sys, { x: 240, y: 600 });
    spawn(s, "rover", "player", sys, { x: 312, y: 552 });
    if (!s.deployed.includes(sys)) s.deployed.push(sys);
    s.view = "surface";
    log(s, `Высадка подтверждена: ${systemOf(sys).name}. Захватите штаб.`);
    return success(
      "Десант на поверхности. Орбитальная поддержка доступна за топливо.",
    );
  }
  if (action.type === "train") {
    if (!Object.hasOwn(unitSpecs, action.kind))
      return reject("Неизвестный проект.");
    const spec = unitSpecs[action.kind],
      building = spec.layer === "orbit" ? "uplink" : "barracks";
    if (
      !owned(s, sys) ||
      !s.buildings.some(
        (b) =>
          b.system === sys &&
          b.side === "player" &&
          b.kind === building &&
          b.progress >= 1,
      )
    )
      return reject(
        spec.layer === "orbit"
          ? "Нужна действующая орбитальная верфь на принадлежащей вам планете."
          : "Нужен действующий сборочный ангар.",
      );
    if (s.queue.filter((q) => q.system === sys).length >= 5)
      return reject("Очередь системы заполнена (5 заказов).");
    if (population(s, spec.layer) >= limits(s)[spec.layer])
      return reject(
        "Лимит войск исчерпан. Постройте дополнительный ангар или верфь.",
      );
    const price = cost(s, spec.cost);
    if (!affordable(s, price))
      return reject("Недостаточно ресурсов для производства.");
    pay(s, price);
    s.queue.push({
      id: uid(s, "q"),
      kind: action.kind,
      system: sys,
      remaining: spec.seconds,
      total: spec.seconds,
      cost: price,
    });
    return success(`${spec.name}: заказ добавлен в очередь.`);
  }
  if (action.type === "cancel") {
    const item = s.queue.find((q) => q.id === action.id);
    if (!item) return reject("Заказ не найден.");
    s.queue = s.queue.filter((q) => q.id !== item.id);
    grant(s, {
      credits: Math.floor(item.cost.credits * 0.75),
      alloy: Math.floor(item.cost.alloy * 0.75),
      fuel: Math.floor(item.cost.fuel * 0.75),
    });
    return success("Заказ отменён. Возвращено 75% ресурсов.");
  }
  if (action.type === "build") {
    if (
      !Object.hasOwn(buildingSpecs, action.kind) ||
      action.kind === ("hq" as string)
    )
      return reject("Недопустимое здание.");
    if (s.view !== "surface" || !owned(s, sys))
      return reject(
        "Строительство доступно на поверхности принадлежащей вам системы.",
      );
    if (!validPoint(action.point)) return reject("Недопустимые координаты.");
    const p = center(
      tile({
        x: Math.min(959, action.point.x),
        y: Math.min(671, action.point.y),
      }),
    );
    if (
      blocked(s, sys, "surface").has(tile(p)) ||
      s.units.some(
        (u) =>
          u.system === sys && layerOf(u) === "surface" && distance(u, p) < 26,
      )
    )
      return reject("Клетка занята. Выберите свободное место.");
    if (
      action.kind === "mine" &&
      !deposits(sys).some((d) => distance(d, p) <= 76)
    )
      return reject(
        "Добывающий комплекс нужно разместить рядом с бирюзовыми залежами.",
      );
    const count = s.buildings.filter(
      (b) => b.system === sys && b.side === "player" && b.kind === action.kind,
    ).length;
    if (
      count >=
      { mine: 3, reactor: 3, barracks: 2, turret: 4, uplink: 1 }[action.kind]
    )
      return reject("Лимит зданий этого типа в системе достигнут.");
    if (power(s, sys) + buildingSpecs[action.kind].power < 0)
      return reject("Недостаточно энергии. Сначала постройте реактор.");
    const price = cost(s, buildingSpecs[action.kind].cost);
    if (!affordable(s, price))
      return reject("Недостаточно ресурсов для строительства.");
    pay(s, price);
    structure(s, action.kind, "player", sys, p, 0);
    log(s, `Строительство: ${buildingSpecs[action.kind].name}.`);
    return success("Строительство началось.");
  }
  if (action.type === "trade") {
    if (
      !["alloy", "fuel"].includes(action.resource) ||
      !owned(s, sys) ||
      !orbitClear(s, sys)
    )
      return reject(
        "Снабжение доступно только в безопасной собственной системе.",
      );
    if (s.resources.credits < 100)
      return reject("Для поставки нужно 100 кредитов.");
    s.resources.credits -= 100;
    grant(
      s,
      action.resource === "alloy"
        ? { credits: 0, alloy: 50, fuel: 0 }
        : { credits: 0, alloy: 0, fuel: 35 },
    );
    return success(
      action.resource === "alloy"
        ? "Получена поставка: 50 сплава за 100 кредитов."
        : "Получена поставка: 35 топлива за 100 кредитов.",
    );
  }
  if (action.type === "repair") {
    if (!owned(s, sys) || !orbitClear(s, sys))
      return reject("Ремонт доступен в безопасной собственной системе.");
    const fleet = s.units.filter(
      (u) =>
        u.side === "player" &&
        u.system === sys &&
        !s.transit?.ids.includes(u.id),
    );
    const damage = fleet.reduce(
      (n, u) => n + maxHp(s, u) - u.hp + unitSpecs[u.kind].shield - u.shield,
      0,
    );
    if (damage < 1) return reject("Ремонт не требуется.");
    const price = {
      credits: Math.ceil(damage * 0.2),
      alloy: Math.ceil(damage * 0.08),
      fuel: 0,
    };
    if (!affordable(s, price))
      return reject("Недостаточно ресурсов для полного ремонта.");
    pay(s, price);
    for (const u of fleet) {
      u.hp = maxHp(s, u);
      u.shield = unitSpecs[u.kind].shield;
    }
    return success("Все местные войска отремонтированы.");
  }
  if (action.type === "pulse" || action.type === "support") {
    if (action.type === "pulse") {
      if (
        s.view !== "orbit" ||
        s.pulse > 0 ||
        !s.units.some(
          (u) =>
            u.kind === "frigate" &&
            u.side === "player" &&
            u.system === sys &&
            !s.transit?.ids.includes(u.id),
        )
      )
        return reject("Нужен фрегат на орбите и готовый ЭМИ-импульс.");
      const flagship = s.units.find(
        (u) =>
          u.kind === "frigate" &&
          u.side === "player" &&
          u.system === sys &&
          !s.transit?.ids.includes(u.id),
      )!;
      for (const u of s.units.filter(
        (u) =>
          u.side === "enemy" &&
          u.system === sys &&
          layerOf(u) === "orbit" &&
          distance(u, flagship) <= 300,
      )) {
        hit(s, u, 100, flagship, "orbit");
      }
      s.pulse = 40;
      log(s, "ЭМИ-импульс: удар по противникам в радиусе 300 м.");
    } else {
      if (
        !validPoint(action.point) ||
        s.view !== "surface" ||
        s.support > 0 ||
        !orbitClear(s, sys) ||
        !s.units.some(
          (u) =>
            u.side === "player" &&
            u.system === sys &&
            layerOf(u) === "orbit" &&
            !s.transit?.ids.includes(u.id),
        )
      )
        return reject(
          "Орбитальная поддержка недоступна. Нужен флот на очищенной орбите.",
        );
      if (s.resources.fuel < 15)
        return reject("Для орбитального удара нужно 15 топлива.");
      s.resources.fuel -= 15;
      s.support = 25;
      for (const target of [
        ...s.units.filter(
          (u) =>
            u.side === "enemy" && u.system === sys && layerOf(u) === "surface",
        ),
        ...s.buildings.filter(
          (b) => b.side === "enemy" && b.system === sys && b.kind !== "hq",
        ),
      ])
        if (distance(target, action.point) <= 130)
          hit(s, target, 160, action.point, "surface");
      log(s, "Орбитальный удар нанесён.");
    }
    cleanup(s);
    return success("Спецоперация выполнена.");
  }
  if (action.type === "stop" || action.type === "order") {
    if (!Array.isArray(action.ids) || action.ids.length > 60)
      return reject("Недопустимый выбор.");
    const units = s.units.filter(
      (u) =>
        action.ids.includes(u.id) &&
        u.side === "player" &&
        u.system === sys &&
        layerOf(u) === l &&
        !s.transit?.ids.includes(u.id),
    );
    if (!units.length)
      return reject("Сначала выделите свои корабли или наземные машины.");
    if (action.type === "stop") {
      for (const u of units) u.order = null;
      return success("Отряд удерживает позицию.");
    }
    if (!validPoint(action.point) || !["attack", "move"].includes(action.mode))
      return reject("Недопустимая точка приказа.");
    const target = [
      ...s.units.filter((u) => layerOf(u) === l),
      ...s.buildings.filter(() => l === "surface"),
    ].find(
      (v) =>
        v.id === action.target &&
        v.side === "enemy" &&
        v.system === sys &&
        (!("kind" in v) || v.kind !== "hq"),
    );
    for (const [i, u] of units.entries()) {
      const point = target
        ? { x: target.x, y: target.y }
        : {
            x: clamp(action.point.x + ((i % 3) - 1) * 34, 24, 936),
            y: clamp(action.point.y + Math.floor(i / 3) * 34, 24, 648),
          };
      const path = pathfind(s, sys, l, u, point);
      u.order = { type: action.mode, point, target: target?.id, path };
    }
    return success(
      action.mode === "attack"
        ? "Боевой приказ принят. Отряд атакует встреченные цели."
        : "Перемещение с сохранением строя.",
    );
  }
  return reject("Неизвестная команда.");
}
function validPoint(p: Point) {
  return (
    !!p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.x >= 0 &&
    p.x <= WIDTH &&
    p.y >= 0 &&
    p.y <= HEIGHT
  );
}
function hit(
  s: Campaign,
  target: Unit | Building,
  amount: number,
  from: Point,
  layer: Layer,
) {
  const damage =
    amount *
    (target.side === "enemy" ? 1 + 0.12 * s.commander.skills.tactics : 1);
  if ("shield" in target) {
    const shield = Math.min(target.shield, damage);
    target.shield -= shield;
    target.hp -= damage - shield;
    target.quiet = 0;
  } else target.hp -= damage;
  s.shots.push({
    id: s.nextId++,
    from: { x: from.x, y: from.y },
    to: { x: target.x, y: target.y },
    system: target.system,
    side: target.side === "enemy" ? "player" : "enemy",
    layer,
    ttl: 0.32,
  });
  s.shots = s.shots.slice(-32);
}
function cleanup(s: Campaign) {
  for (const u of s.units.filter((u) => u.hp <= 0)) {
    if (u.side === "enemy") {
      xp(s, unitSpecs[u.kind].layer === "orbit" ? 28 : 20);
      grant(s, { credits: 20, alloy: 12, fuel: 2 });
    }
    log(
      s,
      `${u.side === "player" ? "Потерян" : "Уничтожен"}: ${unitSpecs[u.kind].name}, ${systemOf(u.system).name}.`,
    );
  }
  s.units = s.units.filter((u) => u.hp > 0);
  const dead = s.buildings.filter((b) => b.hp <= 0);
  for (const b of dead) {
    log(s, `Разрушено: ${buildingSpecs[b.kind].name}.`);
    if (b.kind === "hq" && b.system === "haven" && b.side === "player") {
      s.status = "lost";
      s.paused = true;
      log(s, "Штаб экспедиции потерян. Операция завершена.");
    }
  }
  s.buildings = s.buildings.filter((b) => b.hp > 0);
  if (s.transit)
    s.transit.ids = s.transit.ids.filter((id) =>
      s.units.some((u) => u.id === id),
    );
}
function move(s: Campaign, u: Unit, target: Point, dt: number) {
  const d = distance(u, target);
  if (d < 2) return true;
  const travel = Math.min(d, unitSpecs[u.kind].speed * dt);
  u.heading = Math.atan2(target.y - u.y, target.x - u.x);
  u.x += ((target.x - u.x) / d) * travel;
  u.y += ((target.y - u.y) / d) * travel;
  return travel >= d;
}
export function advance(previous: Campaign, steps = 1): Campaign {
  if (previous.paused || previous.status !== "active") return previous;
  const s = copy(previous);
  for (
    let frame = 0;
    frame < Math.min(40, Math.max(0, Math.floor(steps)));
    frame++
  ) {
    if (s.status !== "active") break;
    s.tick++;
    s.pulse = Math.max(0, s.pulse - DT);
    s.support = Math.max(0, s.support - DT);
    s.shots = s.shots
      .map((v) => ({ ...v, ttl: v.ttl - DT }))
      .filter((v) => v.ttl > 0);
    grant(
      s,
      Object.fromEntries(
        Object.entries(income(s)).map(([k, v]) => [k, v * DT]),
      ) as Resources,
    );
    for (const b of s.buildings.filter(
      (b) => b.side === "player" && b.progress < 1,
    )) {
      b.progress = Math.min(1, b.progress + DT / buildingSpecs[b.kind].seconds);
      if (b.progress > 1 - 1e-7) b.progress = 1;
      if (b.progress >= 1) {
        log(s, `${buildingSpecs[b.kind].name}: готово.`);
        xp(s, 12);
      }
    }
    const processing = new Set<string>();
    for (const q of s.queue) {
      const station = q.system + unitSpecs[q.kind].layer;
      if (processing.has(station)) continue;
      processing.add(station);
      const facility =
        unitSpecs[q.kind].layer === "orbit" ? "uplink" : "barracks";
      if (
        !owned(s, q.system) ||
        !s.buildings.some(
          (b) =>
            b.system === q.system &&
            b.side === "player" &&
            b.kind === facility &&
            b.progress >= 1,
        )
      )
        continue;
      q.remaining = Math.max(0, q.remaining - DT);
      if (q.remaining === 0) {
        const building = s.buildings.find(
          (b) =>
            b.system === q.system && b.kind === facility && b.side === "player",
        )!;
        const point =
          unitSpecs[q.kind].layer === "orbit"
            ? { x: 120 + (s.nextId % 5) * 60, y: 552 }
            : { x: building.x, y: clamp(building.y - 65, 40, 630) };
        spawn(s, q.kind, "player", q.system, point);
        log(s, `${unitSpecs[q.kind].name}: в строю.`);
      }
    }
    s.queue = s.queue.filter((q) => q.remaining > 0);
    if (s.transit) {
      s.transit.remaining = Math.max(0, s.transit.remaining - DT);
      if (s.transit.remaining === 0) {
        const travel = s.transit;
        s.units
          .filter((u) => travel.ids.includes(u.id))
          .forEach((u, i) => {
            u.system = travel.to;
            u.x = 120 + (i % 5) * 60;
            u.y = 552 + Math.floor(i / 5) * 28;
            u.order = null;
          });
        s.active = travel.to;
        s.view = "orbit";
        s.transit = null;
        log(s, `Выход из гиперпространства: ${systemOf(travel.to).name}.`);
        for (const id of systemOf(travel.to).links)
          if (!s.revealed.includes(id)) s.revealed.push(id);
      }
    }
    const flying = new Set(s.transit?.ids ?? []);
    for (const u of s.units) {
      if (flying.has(u.id) || u.hp <= 0) continue;
      u.cooldown = Math.max(0, u.cooldown - DT);
      u.quiet += DT;
      if (u.quiet > 6)
        u.shield = Math.min(unitSpecs[u.kind].shield, u.shield + DT * 5);
      const l = layerOf(u),
        spec = unitSpecs[u.kind];
      const targets: (Unit | Building)[] = [
        ...s.units.filter(
          (v) =>
            v.side !== u.side &&
            v.system === u.system &&
            layerOf(v) === l &&
            v.hp > 0 &&
            !flying.has(v.id),
        ),
        ...s.buildings.filter(
          (b) =>
            l === "surface" &&
            b.system === u.system &&
            b.side !== u.side &&
            b.hp > 0 &&
            (b.kind !== "hq" || b.side === "player"),
        ),
      ];
      const nearest = targets.sort(
        (a, b) => distance(u, a) - distance(u, b),
      )[0];
      let target = u.order?.target
        ? targets.find((v) => v.id === u.order!.target)
        : undefined;
      if (
        !target &&
        nearest &&
        (distance(u, nearest) <= spec.range ||
          u.side === "enemy" ||
          u.order?.type === "attack")
      )
        target = nearest;
      if (target && distance(u, target) <= spec.range) {
        if (u.cooldown <= 0) {
          hit(s, target, spec.damage, u, l);
          u.cooldown = spec.period;
        }
        u.heading = Math.atan2(target.y - u.y, target.x - u.x);
        if (u.side === "enemy" || u.order?.type === "attack") continue;
      }
      if (u.side === "enemy" && target) {
        if (s.tick % 8 === 0 || !u.order?.path.length)
          u.order = {
            type: "attack",
            point: { x: target.x, y: target.y },
            path: pathfind(s, u.system, l, u, target),
          };
      } else if (target && u.order?.type === "attack" && s.tick % 8 === 0)
        u.order.path = pathfind(s, u.system, l, u, target);
      if (u.order?.path.length) {
        if (move(s, u, u.order.path[0], DT)) u.order.path.shift();
      } else if (u.order && !target) u.order = null;
    }
    for (const b of s.buildings.filter(
      (b) => b.kind === "turret" && b.progress >= 1 && b.hp > 0,
    )) {
      if (s.tick % 5 !== 0) continue;
      const target = s.units
        .filter(
          (u) =>
            u.side !== b.side &&
            u.system === b.system &&
            layerOf(u) === "surface" &&
            u.hp > 0,
        )
        .sort((a, c) => distance(b, a) - distance(b, c))[0];
      if (target && distance(b, target) <= 195)
        hit(s, target, 22, b, "surface");
    }
    cleanup(s);
    for (const sys of sectors.slice(1))
      if (!owned(s, sys.id)) {
        const base = s.buildings.find(
          (b) => b.kind === "hq" && b.system === sys.id,
        );
        if (!base) continue;
        const attackers = s.units.some(
          (u) =>
            u.side === "player" &&
            u.system === sys.id &&
            layerOf(u) === "surface" &&
            distance(u, base) < 160,
        );
        const defenders =
          s.units.some(
            (u) =>
              u.side === "enemy" &&
              u.system === sys.id &&
              layerOf(u) === "surface",
          ) ||
          s.buildings.some(
            (b) =>
              b.side === "enemy" && b.system === sys.id && b.kind === "turret",
          );
        s.capture[sys.id] = clamp(
          (s.capture[sys.id] ?? 0) +
            (attackers && !defenders && orbitClear(s, sys.id) ? DT / 8 : 0),
          0,
          1,
        );
        if (s.capture[sys.id] >= 1) {
          s.owners[sys.id] = "player";
          base.side = "player";
          base.hp = buildingSpecs.hq.hp;
          grant(s, { credits: 260, alloy: 150, fuel: 65 });
          xp(s, 150);
          log(
            s,
            `${sys.name}: система под контролем. Награда: 260 кредитов, 150 сплава, 65 топлива.`,
          );
          for (const id of sys.links)
            if (!s.revealed.includes(id)) s.revealed.push(id);
        }
      }
    if (
      !s.milestones.includes("mine") &&
      s.buildings.some(
        (b) => b.side === "player" && b.kind === "mine" && b.progress >= 1,
      )
    ) {
      s.milestones.push("mine");
      xp(s, 35);
      log(s, "Задача выполнена: добыча развёрнута. Флот готов к экспансии.");
    }
    if (owned(s, "citadel") && s.status === "active") {
      s.status = "won";
      s.paused = true;
      log(s, "Цитадель захвачена. Командование сектором восстановлено.");
    }
    // A completely lost expedition cannot soft-lock: ground forces can still
    // capture a cleared world, and an intact home shipyard can rebuild fleets.
    if (
      !s.units.some((u) => u.side === "player") &&
      !s.queue.length &&
      !s.buildings.some(
        (b) =>
          b.side === "player" && (b.kind === "uplink" || b.kind === "barracks"),
      )
    ) {
      s.status = "lost";
      s.paused = true;
    }
  }
  return s;
}
export function objective(s: Campaign): string {
  if (s.status === "won")
    return "Кампания завершена: Цитадель под вашим контролем.";
  if (s.status === "lost")
    return "Экспедиция потеряна. Можно начать новую кампанию.";
  if (!s.milestones.includes("mine"))
    return "01 / На поверхности Эгиды постройте добывающий комплекс у бирюзовой залежи.";
  if (Object.keys(s.owners).length < 2)
    return "02 / Подготовьте флот, перейдите в соседнюю систему и очистите её орбиту.";
  if (!owned(s, "citadel"))
    return "03 / Развивайте захваченные базы и доберитесь до Цитадели. Очистите орбиту, высадитесь и захватите штаб.";
  return "Контроль сектора восстановлен.";
}
/** Snapshot validation is bounded and exhaustive over simulation-critical fields.
 * It protects against malformed storage, not against a player editing a solo save. */
export function restore(raw: string | null): {
  state: Campaign;
  invalid: boolean;
} {
  if (raw === null) return { state: newCampaign(), invalid: false };
  try {
    if (raw.length > 2_000_000) throw Error("size");
    const s = JSON.parse(raw) as Campaign;
    const finite = (n: unknown, min = 0, max = 1e9) =>
      typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
    const known = (id: unknown) =>
      typeof id === "string" && sectors.some((v) => v.id === id);
    const ids = new Set<string>();
    const unique = (id: unknown) => {
      if (typeof id !== "string" || !/^\w{1,30}$/.test(id) || ids.has(id))
        throw Error("id");
      ids.add(id);
    };
    const side = (v: unknown) => v === "player" || v === "enemy";
    if (
      !s ||
      s.version !== 1 ||
      !finite(s.tick, 0, 10_000_000) ||
      !Number.isInteger(s.tick) ||
      !finite(s.nextId, 1, 1e9) ||
      !Number.isInteger(s.nextId) ||
      !known(s.active) ||
      !["sector", "orbit", "surface"].includes(s.view) ||
      typeof s.paused !== "boolean" ||
      ![1, 2].includes(s.speed) ||
      !["active", "won", "lost"].includes(s.status)
    )
      throw Error("header");
    if (
      !s.resources ||
      !["credits", "alloy", "fuel"].every((k) =>
        finite(s.resources[k as keyof Resources], 0, 999999),
      )
    )
      throw Error("resources");
    if (
      !s.commander ||
      !finite(s.commander.xp, 0, 1e7) ||
      !finite(s.commander.points, 0, 100) ||
      !s.commander.skills ||
      !Object.keys(skillSpecs).every(
        (k) =>
          Number.isInteger(s.commander.skills[k as Skill]) &&
          finite(s.commander.skills[k as Skill], 0, 3),
      )
    )
      throw Error("skills");
    if (
      !Array.isArray(s.units) ||
      s.units.length > 240 ||
      !Array.isArray(s.buildings) ||
      s.buildings.length > 150 ||
      !Array.isArray(s.queue) ||
      s.queue.length > 35
    )
      throw Error("arrays");
    for (const u of s.units) {
      unique(u.id);
      if (
        !Object.hasOwn(unitSpecs, u.kind) ||
        !known(u.system) ||
        !side(u.side) ||
        !validPoint(u) ||
        !finite(u.hp, 0.001, unitSpecs[u.kind].hp * 1.46) ||
        !finite(u.shield, 0, unitSpecs[u.kind].shield) ||
        !finite(u.heading, -100, 100) ||
        !finite(u.cooldown, 0, 10) ||
        !finite(u.quiet, 0, 1e9)
      )
        throw Error("unit");
      if (u.order) {
        if (
          !["move", "attack"].includes(u.order.type) ||
          !validPoint(u.order.point) ||
          !Array.isArray(u.order.path) ||
          u.order.path.length > 300 ||
          !u.order.path.every(validPoint) ||
          (u.order.target !== undefined && typeof u.order.target !== "string")
        )
          throw Error("order");
      }
    }
    for (const b of s.buildings) {
      unique(b.id);
      if (
        !Object.hasOwn(buildingSpecs, b.kind) ||
        !known(b.system) ||
        !side(b.side) ||
        !validPoint(b) ||
        !finite(b.hp, 0.001, buildingSpecs[b.kind].hp) ||
        !finite(b.progress, 0, 1)
      )
        throw Error("building");
    }
    for (const q of s.queue) {
      unique(q.id);
      if (
        !Object.hasOwn(unitSpecs, q.kind) ||
        !known(q.system) ||
        !finite(q.remaining, 0, 30) ||
        q.total !== unitSpecs[q.kind].seconds ||
        q.remaining > q.total ||
        !q.cost ||
        !Object.keys(s.resources).every((k) =>
          finite(q.cost[k as keyof Resources], 0, 999999),
        )
      )
        throw Error("queue");
    }
    if (
      !s.owners ||
      typeof s.owners !== "object" ||
      Array.isArray(s.owners) ||
      !Object.entries(s.owners).every(([id, v]) => known(id) && side(v))
    )
      throw Error("owners");
    for (const values of [s.revealed, s.deployed])
      if (
        !Array.isArray(values) ||
        values.length > 7 ||
        new Set(values).size !== values.length ||
        !values.every(known)
      )
        throw Error("intel");
    if (
      !s.capture ||
      typeof s.capture !== "object" ||
      !Object.entries(s.capture).every(
        ([id, v]) => known(id) && finite(v, 0, 1),
      )
    )
      throw Error("capture");
    if (
      !finite(s.pulse, 0, 40) ||
      !finite(s.support, 0, 25) ||
      !Array.isArray(s.milestones) ||
      s.milestones.length > 1 ||
      !s.milestones.every((v) => v === "mine")
    )
      throw Error("abilities");
    if (s.transit) {
      const t = s.transit;
      if (
        !known(t.from) ||
        !known(t.to) ||
        !systemOf(t.from).links.includes(t.to) ||
        t.total !== 8 ||
        !finite(t.remaining, 0, 8) ||
        !Array.isArray(t.ids) ||
        t.ids.length > 24 ||
        new Set(t.ids).size !== t.ids.length ||
        !t.ids.every((id) =>
          s.units.some(
            (u) =>
              u.id === id &&
              u.side === "player" &&
              layerOf(u) === "orbit" &&
              u.system === t.from,
          ),
        )
      )
        throw Error("transit");
    }
    if (
      !Array.isArray(s.events) ||
      s.events.length > 30 ||
      !s.events.every(
        (e) =>
          Number.isInteger(e.id) &&
          finite(e.time) &&
          typeof e.text === "string" &&
          e.text.length < 500,
      )
    )
      throw Error("events");
    if ([...ids].some((id) => Number(id.slice(1)) >= s.nextId))
      throw Error("sequence");
    s.shots = [];
    s.paused = true;
    return { state: s, invalid: false };
  } catch {
    return { state: newCampaign(), invalid: true };
  }
}
