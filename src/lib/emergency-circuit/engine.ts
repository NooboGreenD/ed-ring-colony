import { expansionCircuits } from "./campaign.ts";
/** A deterministic, untimed circuit puzzle. No network, economy or shared game state. */
export type Direction = 0 | 1 | 2 | 3; // N E S W
export const offsets = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
] as const;
export const bits = [1, 2, 4, 8] as const;
export type Kind =
  | "source"
  | "wire"
  | "breaker"
  | "load"
  | "fault"
  | "drain"
  | "diode"
  | "relay"
  | "link";
export type Module = {
  id: number;
  x: number;
  y: number;
  mask: number;
  kind: Kind;
  label: string;
  demand: number;
  initialRotation: number;
  /** Diode input in its unrotated orientation. */
  input?: Direction;
  /** Matching energy transmitter. */
  peer?: number;
};
export type Circuit = {
  id: string;
  number: string;
  name: string;
  station: string;
  sector: string;
  brief: string;
  tip: string;
  size: number;
  capacity: number;
  par: number;
  modules: Module[];
};
type Point = [number, number];
type Device = {
  at: Point;
  kind: Exclude<Kind, "wire">;
  label: string;
  demand?: number;
};
export function rotateMask(mask: number, rotation: number): number {
  const r = ((rotation % 4) + 4) % 4;
  return ((mask << r) | (mask >> (4 - r))) & 15;
}
export const rotatable = (m: Module) =>
  m.kind === "diode" ||
  (["wire", "breaker", "relay", "link"].includes(m.kind) &&
    rotateMask(m.mask, 1) !== m.mask);
function define(
  config: Omit<Circuit, "modules">,
  paths: Point[][],
  devices: Device[],
  seed: number,
): Circuit {
  const map = new Map<number, Module>();
  const get = ([x, y]: Point) => {
    const id = y * config.size + x;
    if (!map.has(id))
      map.set(id, {
        id,
        x,
        y,
        mask: 0,
        kind: "wire",
        label: "Силовой модуль",
        demand: 0,
        initialRotation: 0,
      });
    return map.get(id)!;
  };
  for (const path of paths)
    for (let i = 1; i < path.length; i++) {
      const a = get(path[i - 1]),
        b = get(path[i]);
      const dir = offsets.findIndex(
        (d) => a.x + d.x === b.x && a.y + d.y === b.y,
      );
      if (dir < 0) throw new Error("Circuit paths must use adjacent cells");
      a.mask |= bits[dir];
      b.mask |= bits[(dir + 2) % 4];
    }
  for (const d of devices) {
    const m = get(d.at);
    m.kind = d.kind;
    m.label = d.label;
    m.demand = d.demand ?? 0;
  }
  for (const m of map.values())
    if (rotatable(m)) {
      const rotation = ((m.x * 3 + m.y * 5 + seed) % 3) + 1;
      m.initialRotation =
        rotateMask(m.mask, rotation) === m.mask ? 1 : rotation;
    }
  return { ...config, modules: [...map.values()].sort((a, b) => a.id - b.id) };
}
export const circuits: Circuit[] = [
  define(
    {
      id: "airlock",
      number: "01",
      name: "Дыхание станции",
      station: "Кориолис «Меридиан»",
      sector: "СЛУЖЕБНАЯ ПАЛУБА 04",
      size: 4,
      capacity: 5,
      par: 16,
      brief:
        "После скачка напряжения обесточены вентиляция и шлюз. Разверните силовые модули, чтобы подключить обе системы к реактору. Перед подачей питания закройте все разрывы на активной линии.",
      tip: "Начните от реактора. Все выходы модулей на активной линии должны стыковаться с соседними контактами.",
    },
    [
      [
        [0, 1],
        [1, 1],
        [1, 0],
        [2, 0],
        [3, 0],
      ],
      [
        [1, 1],
        [2, 1],
        [2, 2],
        [2, 3],
        [3, 3],
      ],
    ],
    [
      { at: [0, 1], kind: "source", label: "Реакторный ввод" },
      { at: [3, 0], kind: "load", label: "Жизнеобеспечение", demand: 3 },
      { at: [3, 3], kind: "load", label: "Стыковочный шлюз", demand: 2 },
    ],
    1,
  ),
  define(
    {
      id: "quarantine",
      number: "02",
      name: "Карантин шины",
      station: "Оцеллус «Предел»",
      sector: "КОММУНИКАЦИОННОЕ ЯДРО 09",
      size: 5,
      capacity: 5,
      par: 24,
      brief:
        "Пробой на нижней шине угрожает узлу связи. Восстановите питание связи и докового маяка, но не подавайте ток на повреждённый модуль. Разомкнутый изолятор безопасно обрывает ветвь.",
      tip: "Модуль с размыкателем можно и вращать, и изолировать. Его контакты должны стыковаться даже в разомкнутом состоянии.",
    },
    [
      [
        [0, 2],
        [1, 2],
        [1, 1],
        [1, 0],
        [2, 0],
        [3, 0],
        [4, 0],
      ],
      [
        [1, 2],
        [2, 2],
        [3, 2],
        [3, 3],
        [3, 4],
        [4, 4],
      ],
      [
        [2, 2],
        [2, 3],
        [2, 4],
      ],
    ],
    [
      { at: [0, 2], kind: "source", label: "Реакторный ввод" },
      { at: [4, 0], kind: "load", label: "Узел связи", demand: 2 },
      { at: [4, 4], kind: "load", label: "Доковый маяк", demand: 3 },
      { at: [2, 3], kind: "breaker", label: "Изолятор аварийной шины" },
      { at: [2, 4], kind: "fault", label: "Пробитая силовая шина" },
    ],
    2,
  ),
  define(
    {
      id: "balance",
      number: "03",
      name: "Цена ампера",
      station: "Орбис «Гелиос»",
      sector: "ВНУТРЕННЕЕ КОЛЬЦО 12",
      size: 5,
      capacity: 8,
      par: 26,
      brief:
        "Резервный ввод выдаёт только 8 МВт. Нужно запитать три системы, не превысив лимит. Сервисный балласт потребляет 4 МВт впустую — отсеките его ветвь и восстановите основную сеть.",
      tip: "Нагрузки складываются только на запитанных модулях. Отключите балласт изолятором: это сохранит питание остальных ветвей.",
    },
    [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 1],
      ],
      [
        [1, 1],
        [1, 2],
        [1, 3],
        [2, 3],
        [3, 3],
        [4, 3],
      ],
      [
        [3, 3],
        [3, 4],
        [4, 4],
      ],
      [
        [1, 3],
        [1, 4],
        [0, 4],
      ],
    ],
    [
      { at: [0, 0], kind: "source", label: "Резервный реактор" },
      { at: [4, 1], kind: "load", label: "Жизнеобеспечение", demand: 3 },
      { at: [4, 3], kind: "load", label: "Магнитные захваты", demand: 3 },
      { at: [4, 4], kind: "load", label: "Аварийное освещение", demand: 2 },
      { at: [1, 4], kind: "breaker", label: "Изолятор балласта" },
      { at: [0, 4], kind: "drain", label: "Сервисный балласт", demand: 4 },
    ],
    3,
  ),
  define(
    {
      id: "evacuation",
      number: "04",
      name: "Последний резерв",
      station: "Кориолис «Меридиан»",
      sector: "РЕАКТОРНЫЙ УЗЕЛ 01",
      size: 6,
      capacity: 10,
      par: 42,
      brief:
        "Станция готова к эвакуации. Осталось распределить последние 10 МВт между четырьмя системами, отсечь пробитую шину и отключить балласт. Командир, весь контур теперь в ваших руках.",
      tip: "Проверьте обе опасные ветви. Питание всех систем недостаточно: защита не разрешит запуск при разрыве, пробое или превышении мощности.",
    },
    [
      [
        [0, 2],
        [1, 2],
        [1, 1],
        [1, 0],
        [2, 0],
        [3, 0],
        [4, 0],
        [5, 0],
      ],
      [
        [1, 2],
        [2, 2],
        [3, 2],
        [4, 2],
        [5, 2],
      ],
      [
        [3, 2],
        [3, 3],
        [3, 4],
        [4, 4],
        [5, 4],
      ],
      [
        [3, 4],
        [3, 5],
        [4, 5],
        [5, 5],
      ],
      [
        [2, 2],
        [2, 3],
        [1, 3],
        [0, 3],
      ],
      [
        [4, 0],
        [4, 1],
        [5, 1],
      ],
    ],
    [
      { at: [0, 2], kind: "source", label: "Последний резерв" },
      { at: [5, 0], kind: "load", label: "Жизнеобеспечение", demand: 3 },
      { at: [5, 2], kind: "load", label: "Шлюз эвакуации", demand: 3 },
      { at: [5, 4], kind: "load", label: "Аварийный маяк", demand: 2 },
      { at: [5, 5], kind: "load", label: "Охлаждение реактора", demand: 2 },
      { at: [2, 3], kind: "breaker", label: "Изолятор пробоя" },
      { at: [0, 3], kind: "fault", label: "Пробитая шина" },
      { at: [4, 1], kind: "breaker", label: "Изолятор балласта" },
      { at: [5, 1], kind: "drain", label: "Сервисный балласт", demand: 4 },
    ],
    4,
  ),
];
circuits.push(...expansionCircuits);

export type Action =
  | { type: "rotate"; id: number; direction: 1 | -1 }
  | { type: "isolate" | "toggle"; id: number }
  | { type: "test" | "reset" };
export type Run = {
  rotations: Record<number, number>;
  isolated: number[];
  enabled?: number[];
  moves: number;
  trips: number;
  status: "editing" | "tripped" | "restored";
  message: string;
};
export const startRun = (c: Circuit): Run => ({
  rotations: Object.fromEntries(
    c.modules.map((m) => [m.id, m.initialRotation]),
  ),
  isolated: [],
  ...(c.modules.some((m) => m.kind === "relay") ? { enabled: [] } : {}),
  moves: 0,
  trips: 0,
  status: "editing",
  message:
    "Диагностический ток включён. Разверните модули и проверьте силовую сеть.",
});
export type Analysis = {
  powered: number[];
  blocked: number[];
  leaks: { id: number; direction: number }[];
  faults: number[];
  demand: number;
  capacity: number;
  missing: number[];
  safe: boolean;
  complete: boolean;
};
export function analyze(c: Circuit, run: Run): Analysis {
  const source = c.modules.find((m) => m.kind === "source")!;
  const mask = (m: Module) => rotateMask(m.mask, run.rotations[m.id] ?? 0);
  const modules = new Map(c.modules.map((m) => [m.id, m]));
  const powered = new Set<number>([source.id]),
    queue = [source];
  const leaks: Analysis["leaks"] = [];
  const blocked = new Set<number>();
  const energize = (m: Module) => {
    blocked.delete(m.id);
    if (!powered.has(m.id)) {
      powered.add(m.id);
      queue.push(m);
    }
  };
  for (let i = 0; i < queue.length; i++) {
    const m = queue[i];
    if (m.kind === "link") {
      const peer = m.peer === undefined ? undefined : modules.get(m.peer);
      if (peer?.kind === "link" && peer.peer === m.id) energize(peer);
    }
    for (let d = 0; d < 4; d++)
      if (mask(m) & bits[d]) {
        const x = m.x + offsets[d].x,
          y = m.y + offsets[d].y;
        const neighbor =
          x >= 0 && y >= 0 && x < c.size && y < c.size
            ? modules.get(y * c.size + x)
            : undefined;
        if (!neighbor || !(mask(neighbor) & bits[(d + 2) % 4])) {
          leaks.push({ id: m.id, direction: d });
          continue;
        }
        if (run.isolated.includes(neighbor.id)) continue; // Open isolators have sealed physical contacts.
        if (
          m.kind === "diode" &&
          d === ((m.input ?? 0) + (run.rotations[m.id] ?? 0)) % 4
        )
          continue;
        if (
          (neighbor.kind === "relay" &&
            !(run.enabled ?? []).includes(neighbor.id)) ||
          (neighbor.kind === "diode" &&
            (d + 2) % 4 !==
              ((neighbor.input ?? 0) + (run.rotations[neighbor.id] ?? 0)) % 4)
        ) {
          if (!powered.has(neighbor.id)) blocked.add(neighbor.id);
          continue;
        }
        energize(neighbor);
      }
  }
  const faults = c.modules
    .filter((m) => m.kind === "fault" && powered.has(m.id))
    .map((m) => m.id);
  const demand = c.modules
    .filter((m) => powered.has(m.id))
    .reduce((sum, m) => sum + m.demand, 0);
  const missing = c.modules
    .filter((m) => m.kind === "load" && !powered.has(m.id))
    .map((m) => m.id);
  const safe =
    leaks.length === 0 && faults.length === 0 && demand <= c.capacity;
  return {
    powered: [...powered],
    blocked: [...blocked],
    leaks,
    faults,
    demand,
    capacity: c.capacity,
    missing,
    safe,
    complete: safe && missing.length === 0,
  };
}
export function legalAction(value: unknown): value is Action {
  if (!value || typeof value !== "object") return false;
  const a = value as Record<string, unknown>;
  if (a.type === "rotate")
    return Number.isInteger(a.id) && (a.direction === 1 || a.direction === -1);
  if (a.type === "isolate" || a.type === "toggle")
    return Number.isInteger(a.id);
  return a.type === "test" || a.type === "reset";
}
export function step(
  c: Circuit,
  previous: Run,
  action: Action,
): { run: Run; accepted: boolean; message: string } {
  const reject = (message: string) => ({
    run: previous,
    accepted: false,
    message,
  });
  if (!legalAction(action)) return reject("Неизвестная команда.");
  if (previous.status === "restored")
    return reject(
      "Отсек восстановлен. Можно отменить действие или повторить ремонт.",
    );
  if (previous.status === "tripped" && action.type !== "reset")
    return reject(
      "Сначала сбросьте сработавшую защиту. Схема и прогресс сохранены.",
    );
  let run: Run = { ...previous, moves: previous.moves + 1 };
  if (action.type === "rotate") {
    const m = c.modules.find((m) => m.id === action.id);
    if (!m || !rotatable(m))
      return reject(
        "Этот узел закреплён. Вращайте силовые модули и изоляторы.",
      );
    run.rotations = {
      ...previous.rotations,
      [m.id]: (previous.rotations[m.id] + action.direction + 4) % 4,
    };
    run.message = `${m.label}: поворот на 90° ${action.direction === 1 ? "по часовой" : "против часовой"} стрелке.`;
  } else if (action.type === "isolate") {
    const m = c.modules.find((m) => m.id === action.id);
    if (m?.kind !== "breaker")
      return reject("Только изолятор может безопасно разомкнуть ветвь.");
    run.isolated = previous.isolated.includes(m.id)
      ? previous.isolated.filter((id) => id !== m.id)
      : [...previous.isolated, m.id];
    run.message = run.isolated.includes(m.id)
      ? "Ветвь изолирована. Контакты размыкателя безопасно закрыты."
      : "Изолятор замкнут. Ветвь снова участвует в цепи.";
  } else if (action.type === "toggle") {
    const m = c.modules.find((m) => m.id === action.id);
    if (m?.kind !== "relay")
      return reject("Включать и выключать можно только реле.");
    run.enabled = (previous.enabled ?? []).includes(m.id)
      ? (previous.enabled ?? []).filter((id) => id !== m.id)
      : [...(previous.enabled ?? []), m.id];
    run.message = run.enabled.includes(m.id)
      ? "Реле включено: цепь проводит ток."
      : "Реле выключено: цепь разомкнута.";
  } else if (action.type === "reset") {
    if (previous.status !== "tripped")
      return reject("Защита не срабатывала. Сбрасывать нечего.");
    run.status = "editing";
    run.message =
      "Защита сброшена. Измените схему перед повторной подачей питания.";
  } else {
    const a = analyze(c, run);
    if (a.complete) {
      run.status = "restored";
      run.message =
        "Силовой запуск подтверждён. Все системы отсека работают в штатном режиме.";
    } else if (!a.safe) {
      run.status = "tripped";
      run.trips++;
      run.message = a.faults.length
        ? "Защита сработала: питание подано на пробитую шину. Изолируйте аварийную ветвь."
        : a.demand > c.capacity
          ? `Перегрузка: ${a.demand} МВт при лимите ${c.capacity} МВт. Отключите лишнюю нагрузку.`
          : `Защита сработала: незамкнутых контактов — ${a.leaks.length}. Проверьте активную линию.`;
    } else
      run.message = `Питание безопасно, но систем без питания — ${a.missing.length}. Подключите все обязательные потребители.`;
  }
  return { run, accepted: true, message: run.message };
}
export const MAX_ACTIONS = 512;
export function replay(
  c: Circuit,
  actions: Action[],
): { run: Run; valid: boolean } {
  let run = startRun(c);
  if (!Array.isArray(actions) || actions.length > MAX_ACTIONS)
    return { run, valid: false };
  for (const action of actions) {
    if (!legalAction(action)) return { run, valid: false };
    const result = step(c, run, action);
    if (!result.accepted) return { run, valid: false };
    run = result.run;
  }
  return { run, valid: true };
}
export const SAVE_KEY = "ed-ring:emergency-circuit:v1";
export type Campaign = {
  version: 1;
  circuitId: string;
  actions: Action[];
  completions: Record<string, Action[]>;
  tutorialRead: boolean;
};
export const newCampaign = (): Campaign => ({
  version: 1,
  circuitId: circuits[0].id,
  actions: [],
  completions: {},
  tutorialRead: false,
});
export const unlocked = (campaign: Campaign, index: number) =>
  index >= 0 &&
  index < circuits.length &&
  (index === 0 || !!campaign.completions[circuits[index - 1]?.id]);
export function recordWin(campaign: Campaign): Campaign {
  const c = circuits.find((c) => c.id === campaign.circuitId);
  if (!c) return campaign;
  const { run, valid } = replay(c, campaign.actions),
    prior = campaign.completions[c.id];
  return valid &&
    run.status === "restored" &&
    (!prior || campaign.actions.length < prior.length)
    ? {
        ...campaign,
        completions: { ...campaign.completions, [c.id]: [...campaign.actions] },
      }
    : campaign;
}
export function restore(raw: string | null): {
  campaign: Campaign;
  invalid: boolean;
} {
  if (raw === null) return { campaign: newCampaign(), invalid: false };
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") throw new Error("shape");
    const v = data as Campaign;
    if (
      v.version !== 1 ||
      typeof v.tutorialRead !== "boolean" ||
      !v.completions ||
      typeof v.completions !== "object" ||
      Array.isArray(v.completions)
    )
      throw new Error("version");
    const campaign = newCampaign();
    campaign.tutorialRead = v.tutorialRead;
    for (let i = 0; i < circuits.length; i++) {
      const c = circuits[i],
        actions = v.completions[c.id];
      if (actions === undefined) continue;
      const result = replay(c, actions);
      if (
        !unlocked(campaign, i) ||
        !result.valid ||
        result.run.status !== "restored"
      )
        throw new Error("completion");
      campaign.completions[c.id] = actions;
    }
    const index = circuits.findIndex((c) => c.id === v.circuitId);
    if (
      index < 0 ||
      !unlocked(campaign, index) ||
      !replay(circuits[index], v.actions).valid
    )
      throw new Error("run");
    campaign.circuitId = v.circuitId;
    campaign.actions = v.actions;
    return { campaign: recordWin(campaign), invalid: false };
  } catch {
    return { campaign: newCampaign(), invalid: true };
  }
}
