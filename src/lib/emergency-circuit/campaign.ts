import type { Circuit, Module, Direction } from "./engine.ts";

// Frozen v1 seeds/algorithm: generated layouts are save-format data, not daily randomness.
const directions = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];
const names = [
  "Полярность",
  "Релейный рубеж",
  "Силовой каскад",
  "Разрыв пространства",
  "Дальний контур",
  "Двойной барьер",
  "Кольцевая сеть",
  "Глубокий резерв",
  "Критическая шина",
  "Ядро станции",
];
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function generateCircuit(level: number): Circuit {
  if (!Number.isInteger(level) || level < 0 || level >= 100)
    throw new Error("Expansion level outside 0..99");
  const tier = Math.floor(level / 10),
    stage = level % 10,
    size = 6 + Math.floor(tier / 2),
    rng = random(0xec010000 + level * 7919);
  const pick = <T>(values: T[]): T => values[Math.floor(rng() * values.length)];
  const adjacent = (id: number) =>
    directions
      .map((d, dir) => ({
        id: id + d.x + d.y * size,
        dir,
        x: (id % size) + d.x,
        y: Math.floor(id / size) + d.y,
      }))
      .filter((n) => n.x >= 0 && n.x < size && n.y >= 0 && n.y < size);
  // Randomized DFS creates a maze tree. Prune it to selected remote consumers.
  const root = pick([0, size - 1, size * (size - 1), size * size - 1]),
    parent = new Map<number, number>(),
    order = [root],
    stack = [root],
    seen = new Set([root]);
  const reservedEnd = root === size * size - 1 ? 0 : size * size - 1;
  const reservedMid = root === size * size - 1 ? 1 : size * size - 2;
  const hazardAnchor = root === size * size - 1 ? 2 : size * size - 3;
  seen.add(reservedEnd);
  seen.add(reservedMid);
  while (stack.length) {
    const id = stack[stack.length - 1],
      choices = adjacent(id).filter((n) => !seen.has(n.id));
    if (!choices.length) {
      stack.pop();
      continue;
    }
    const next = pick(choices).id;
    seen.add(next);
    parent.set(next, id);
    order.push(next);
    stack.push(next);
  }
  const children = (id: number) => order.filter((n) => parent.get(n) === id);
  const leaves = order.filter(
    (id) => id !== root && id !== hazardAnchor && children(id).length === 0,
  );
  const wanted = Math.min(
    leaves.length,
    2 + Math.floor(tier / 2) + Math.floor(stage / 4),
  );
  // Prefer long routes, with seeded jitter to keep neighboring missions distinct.
  const depth = (id: number) => {
    let d = 0;
    while (id !== root) {
      id = parent.get(id)!;
      d++;
    }
    return d;
  };
  const selected = leaves
    .map((id) => ({ id, score: depth(id) + rng() * size }))
    .sort((a, b) => b.score - a.score)
    .slice(0, wanted)
    .map((n) => n.id);
  const active = new Set([root]);
  for (let id of [...selected, hazardAnchor]) {
    while (id !== root) {
      active.add(id);
      id = parent.get(id)!;
    }
  }
  const map = new Map<number, Module>();
  const module = (id: number): Module => {
    if (!map.has(id))
      map.set(id, {
        id,
        x: id % size,
        y: Math.floor(id / size),
        mask: 0,
        kind: "wire",
        label: "Силовой модуль",
        demand: 0,
        initialRotation: 0,
      });
    return map.get(id)!;
  };
  const connect = (a: number, b: number) => {
    const d = adjacent(a).find((n) => n.id === b)!.dir;
    module(a).mask |= 1 << d;
    module(b).mask |= 1 << ((d + 2) % 4);
  };
  for (const id of active) if (id !== root) connect(parent.get(id)!, id);
  module(root).kind = "source";
  module(root).label = "Реакторный ввод";
  selected.forEach((id, i) => {
    const m = module(id);
    m.kind = "load";
    m.label = [
      "Жизнеобеспечение",
      "Доковые захваты",
      "Охлаждение реактора",
      "Маяк навигации",
      "Медицинский блок",
      "Гравитационное кольцо",
      "Система эвакуации",
      "Узел связи",
    ][i % 8];
    m.demand = 1 + Math.floor(rng() * (2 + Math.floor(tier / 3)));
  });
  const degree = (m: Module) => [1, 2, 4, 8].filter((b) => m.mask & b).length;
  // A pair replaces a length of cable, leaving an actual physical gap. The
  // distant endpoint is powered only through its matching virtual channel.
  if (tier >= 3) {
    for (let pair = 0; pair < 1 + Math.floor((tier - 3) / 3); pair++) {
      const candidates = [...map.values()].filter(
        (m) => m.kind === "wire" && degree(m) === 2,
      );
      let linked = false;
      for (const start of candidates) {
        const chain = [start.id];
        let cursor = start.id;
        while (chain.length < 5) {
          const next = parent.get(cursor);
          const m = next === undefined ? undefined : map.get(next);
          if (!m || m.kind !== "wire" || degree(m) !== 2) break;
          chain.push(next!);
          cursor = next!;
        }
        if (chain.length < 4) continue;
        const a = module(chain[0]),
          b = module(chain[chain.length - 1]);
        for (const [m, neighbor] of [
          [a, chain[1]],
          [b, chain[chain.length - 2]],
        ] as [Module, number][]) {
          const dir = adjacent(m.id).find((n) => n.id === neighbor)!.dir;
          m.mask &= ~(1 << dir);
          m.kind = "link";
          m.label = `Передатчик ${String.fromCharCode(65 + pair)}`;
        }
        a.peer = b.id;
        b.peer = a.id;
        for (const id of chain.slice(1, -1)) map.delete(id);
        linked = true;
        break;
      }
      if (!linked) break;
    }
  }
  // Dangerous two-cell spurs need independent isolation, never remove a load.
  const hazards = 1 + Math.floor(tier / 3) + Math.floor(stage / 5);
  for (let i = 0; i < hazards; i++) {
    const choices = [...map.values()]
      .filter((m) => m.kind === "wire" && degree(m) < 4)
      .flatMap((m) =>
        adjacent(m.id)
          .filter((n) => !map.has(n.id))
          .flatMap((n) =>
            adjacent(n.id)
              .filter((end) => !map.has(end.id) && end.id !== m.id)
              .map((end) => ({ from: m.id, mid: n.id, end: end.id })),
          ),
      );
    if (i > 0 && !choices.length) break;
    const path =
      i === 0
        ? { from: hazardAnchor, mid: reservedMid, end: reservedEnd }
        : pick(choices);
    connect(path.from, path.mid);
    connect(path.mid, path.end);
    const breaker = module(path.mid);
    breaker.kind = "breaker";
    breaker.label = `Изолятор ${i + 1}`;
    const hazard = module(path.end);
    hazard.kind = i % 2 ? "drain" : "fault";
    hazard.label = i % 2 ? "Сервисный балласт" : "Пробитая шина";
    hazard.demand = i % 2 ? 3 + tier : 0;
  }
  const candidates = () =>
    [...map.values()].filter((m) => m.kind === "wire" && degree(m) === 2);
  // Relays must be explicitly enabled. Diodes admit current only at their
  // marked input. Their direction is defined by the original rooted tree.
  if (tier >= 1)
    for (let i = 0; i < 1 + Math.floor(tier / 3); i++) {
      const choices = candidates();
      if (!choices.length) break;
      const m = pick(choices);
      m.kind = "relay";
      m.label = `Силовое реле ${i + 1}`;
    }
  for (let i = 0; i < 1 + Math.floor(tier / 2); i++) {
    const choices = candidates().filter(
      (m) =>
        parent.has(m.id) &&
        !!(
          m.mask &
          (1 << adjacent(m.id).find((n) => n.id === parent.get(m.id))!.dir)
        ),
    );
    if (!choices.length) break;
    const m = pick(choices);
    m.kind = "diode";
    m.label = `Направленный диод ${i + 1}`;
    m.input = adjacent(m.id).find((n) => n.id === parent.get(m.id))!
      .dir as Direction;
  }
  for (const m of map.values())
    if (["wire", "breaker", "diode", "relay", "link"].includes(m.kind))
      m.initialRotation = 1 + Math.floor(rng() * 3);
  const modules = [...map.values()].sort((a, b) => a.id - b.id),
    capacity = modules.reduce(
      (s, m) => s + (m.kind === "load" ? m.demand : 0),
      0,
    );
  const features = [
    "Диоды пропускают ток только по стрелке.",
    ...(tier >= 1
      ? ["Реле изначально выключены — включите их кнопкой «Включить реле»."]
      : []),
    ...(tier >= 3
      ? [
          "Передатчики с одинаковой буквой соединены независимо от расстояния. Совместите их внешние контакты.",
        ]
      : []),
  ].join(" ");
  return {
    id: `expansion-${String(level + 1).padStart(3, "0")}`,
    number: String(level + 5).padStart(2, "0"),
    name: `${names[tier]} · ${stage + 1}`,
    station: ["Кориолис «Меридиан»", "Оцеллус «Предел»", "Орбис «Гелиос»"][
      tier % 3
    ],
    sector: `СЕКТОР ${String(tier + 1).padStart(2, "0")} / МИССИЯ ${stage + 1} ИЗ 10`,
    size,
    capacity,
    par: modules.length * 3 + hazards + 10,
    brief: `Ремонтный сектор ${tier + 1}, задача ${stage + 1}. Восстановите ${selected.length} систем при лимите ${capacity} МВт. Изолируйте аварийные ветви. ${features}`,
    tip: features,
    modules,
  };
}
export const expansionCircuits = Array.from({ length: 100 }, (_, i) =>
  generateCircuit(i),
);
