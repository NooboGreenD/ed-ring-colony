/** Deterministic, client-only stealth puzzle. All enemies act once per valid player action. */
export type Pos = { x: number; y: number };
export type Dir = 'up' | 'right' | 'down' | 'left';
export const directions: Dir[] = ['up', 'right', 'down', 'left'];
export const delta: Record<Dir, Pos> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};
export type Action =
  | { type: 'move'; dir: Dir }
  | { type: 'wait' | 'interact' | 'smoke' }
  | { type: 'distract'; target: Pos };
export type GuardSpec = { id: string; route: Pos[]; facing: Dir };
export type Mission = {
  id: string;
  number: string;
  title: string;
  place: string;
  brief: string;
  target: string;
  par: number;
  grid: string[];
  guards: GuardSpec[];
  cameras: { pos: Pos; facing: Dir }[];
};
const route = (...points: [number, number][]): Pos[] => points.map(([x, y]) => ({ x, y }));
export const missions: Mission[] = [
  {
    id: 'first',
    number: '01',
    title: 'Проба тишины',
    place: 'Кориолис «Контур»',
    target: 'Чёрный опал',
    par: 40,
    brief:
      'Командир, на грузовой палубе станции «Контур» перехватили контейнер с чёрным опалом. Верните груз заказчику. Пропуск хранится в служебном отсеке, терминал отключает камеры. Избегайте станционной охраны.',
    grid: [
      '###########',
      '#E...#...V#',
      '#....#....#',
      '#.........#',
      '#..##.##..#',
      '#.........#',
      '#....#....#',
      '#K...T....#',
      '###########',
    ],
    guards: [
      { id: 'g1', route: route([7, 3], [8, 3], [9, 3], [9, 2], [9, 3], [8, 3]), facing: 'right' },
    ],
    cameras: [{ pos: { x: 8, y: 1 }, facing: 'down' }],
  },
  {
    id: 'archive',
    number: '02',
    title: 'Чужие секреты',
    place: 'Оцеллус «Вектор»',
    target: 'Досье «Вектор»',
    par: 54,
    brief:
      'В информационном ядре «Вектора» скрыты данные о нелегальных перевозках. Два патруля, камера и узкие переходы между переборками. Извлеките досье и вернитесь к стыковочному шлюзу.',
    grid: [
      '#############',
      '#E....#....V#',
      '#.##..#..##.#',
      '#.....#.....#',
      '#..#.....#..#',
      '#..#.###.#..#',
      '#....T......#',
      '#.##.#.##...#',
      '#K...#......#',
      '#....#......#',
      '#############',
    ],
    guards: [
      { id: 'g1', route: route([4, 1], [5, 1], [5, 2], [5, 3], [4, 3], [4, 2]), facing: 'right' },
      { id: 'g2', route: route([8, 8], [9, 8], [10, 8], [10, 9], [9, 9], [8, 9]), facing: 'right' },
    ],
    cameras: [{ pos: { x: 10, y: 3 }, facing: 'down' }],
  },
  {
    id: 'penthouse',
    number: '03',
    title: 'Выше только ночь',
    place: 'Орбис «Аврора»',
    target: 'Ключ «Аврора»',
    par: 80,
    brief:
      'Последний контракт ведёт в закрытое жилое кольцо «Авроры». Верните ключ от похищенного архива. Палубу контролируют три патруля и две камеры. Используйте прогноз сканера и снаряжение скафандра.',
    grid: [
      '###############',
      '#E....#......V#',
      '#.##..#..###..#',
      '#.....#.......#',
      '###.#####.##..#',
      '#.....#.......#',
      '#..#.....#....#',
      '#..#.###.#.##.#',
      '#K...#...T....#',
      '#....#........#',
      '###############',
    ],
    guards: [
      { id: 'g1', route: route([2, 5], [3, 5], [4, 5], [4, 6], [4, 5], [3, 5]), facing: 'right' },
      {
        id: 'g2',
        route: route([10, 3], [11, 3], [12, 3], [13, 3], [13, 2], [13, 3], [12, 3], [11, 3]),
        facing: 'right',
      },
      {
        id: 'g3',
        route: route([10, 9], [11, 9], [12, 9], [13, 9], [13, 8], [12, 8], [11, 8], [10, 8]),
        facing: 'right',
      },
    ],
    cameras: [
      { pos: { x: 8, y: 5 }, facing: 'down' },
      { pos: { x: 12, y: 1 }, facing: 'down' },
    ],
  },
];
export type Guard = { id: string; pos: Pos; facing: Dir; index: number; investigating: boolean };
export type Run = {
  player: Pos;
  guards: Guard[];
  cameraDirs: Dir[];
  turn: number;
  key: boolean;
  loot: boolean;
  camerasOff: boolean;
  smokeCharges: number;
  noiseCharges: number;
  smoke: { pos: Pos; ttl: number } | null;
  noise: { pos: Pos; ttl: number } | null;
  status: 'playing' | 'caught' | 'won';
  message: string;
};
export const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y;
export const distance = (a: Pos, b: Pos) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const posKey = (p: Pos) => `${p.x},${p.y}`;
export const walkable = (m: Mission, p: Pos) =>
  Number.isInteger(p.x) &&
  Number.isInteger(p.y) &&
  p.x >= 0 &&
  p.y >= 0 &&
  p.y < m.grid.length &&
  p.x < m.grid[0].length &&
  m.grid[p.y][p.x] !== '#';
export function marker(m: Mission, symbol: string): Pos {
  for (let y = 0; y < m.grid.length; y++) {
    const x = m.grid[y].indexOf(symbol);
    if (x >= 0) return { x, y };
  }
  throw new Error(`Missing marker ${symbol}`);
}
export function startRun(m: Mission): Run {
  return {
    player: marker(m, 'E'),
    guards: m.guards.map((g) => ({
      id: g.id,
      pos: { ...g.route[0] },
      facing: g.facing,
      index: 0,
      investigating: false,
    })),
    cameraDirs: m.cameras.map((c) => c.facing),
    turn: 0,
    key: false,
    loot: false,
    camerasOff: false,
    smokeCharges: 2,
    noiseCharges: 2,
    smoke: null,
    noise: null,
    status: 'playing',
    message: 'На объекте. Найдите пропуск, заберите цель и вернитесь к выходу.',
  };
}
/** Supercover line of sight: walls block sight and diagonal corner peeking. */
export function clearLine(m: Mission, a: Pos, b: Pos): boolean {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
  for (let i = 1; i <= steps; i++) {
    const x = a.x + (dx * i) / steps,
      y = a.y + (dy * i) / steps;
    for (const px of new Set([Math.floor(x), Math.ceil(x)]))
      for (const py of new Set([Math.floor(y), Math.ceil(y)])) {
        if (!walkable(m, { x: px, y: py })) return false;
      }
  }
  return true;
}
export function sees(m: Mission, source: Pos, facing: Dir, target: Pos, range = 3): boolean {
  const diff = { x: target.x - source.x, y: target.y - source.y },
    d = delta[facing];
  const forward = diff.x * d.x + diff.y * d.y;
  const side = Math.abs(diff.x * d.y - diff.y * d.x);
  return (
    (same(source, target) ||
      (forward > 0 && forward <= range && side <= Math.floor(forward / 2))) &&
    clearLine(m, source, target)
  );
}
function facingTo(a: Pos, b: Pos, fallback: Dir): Dir {
  return b.x > a.x
    ? 'right'
    : b.x < a.x
      ? 'left'
      : b.y > a.y
        ? 'down'
        : b.y < a.y
          ? 'up'
          : fallback;
}
/** BFS makes distractions follow corridors rather than teleport through walls. */
function nextToward(m: Mission, from: Pos, target: Pos): Pos {
  if (same(from, target)) return from;
  const queue: { pos: Pos; first: Pos }[] = [],
    seen = new Set([posKey(from)]);
  for (const dir of directions) {
    const p = { x: from.x + delta[dir].x, y: from.y + delta[dir].y };
    if (walkable(m, p)) {
      queue.push({ pos: p, first: p });
      seen.add(posKey(p));
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const { pos, first } = queue[i];
    if (same(pos, target)) return first;
    for (const dir of directions) {
      const p = { x: pos.x + delta[dir].x, y: pos.y + delta[dir].y };
      if (walkable(m, p) && !seen.has(posKey(p))) {
        seen.add(posKey(p));
        queue.push({ pos: p, first });
      }
    }
  }
  return from;
}
export function advanceSecurity(m: Mission, run: Run): Run {
  const guards = run.guards.map((g, i) => {
    const spec = m.guards[i];
    const investigating = !!run.noise && distance(g.pos, run.noise.pos) <= 6;
    let index = g.index;
    if (!investigating && same(g.pos, spec.route[index])) index = (index + 1) % spec.route.length;
    const target = investigating ? run.noise!.pos : spec.route[index];
    const pos = nextToward(m, g.pos, target);
    return { ...g, pos, index, facing: facingTo(g.pos, pos, g.facing), investigating };
  });
  return {
    ...run,
    guards,
    cameraDirs: run.cameraDirs.map((dir) => directions[(directions.indexOf(dir) + 1) % 4]),
  };
}
export function hidden(run: Run, p: Pos): boolean {
  return !!run.smoke && run.smoke.ttl > 0 && distance(run.smoke.pos, p) <= 1;
}
export function detected(m: Mission, run: Run, p: Pos): boolean {
  return (
    run.guards.some((g) => same(g.pos, p)) ||
    (!hidden(run, p) &&
      (run.guards.some((g) => sees(m, g.pos, g.facing, p)) ||
        (!run.camerasOff && m.cameras.some((c, i) => sees(m, c.pos, run.cameraDirs[i], p, 4)))))
  );
}
export function danger(m: Mission, run: Run): Set<string> {
  const result = new Set<string>();
  for (let y = 0; y < m.grid.length; y++)
    for (let x = 0; x < m.grid[0].length; x++) {
      const p = { x, y };
      if (!walkable(m, p)) continue;
      // A guard sharing the player's tile always catches them, even in smoke.
      if (detected(m, run, p)) result.add(posKey(p));
    }
  return result;
}
export function legalAction(value: unknown): value is Action {
  if (!value || typeof value !== 'object') return false;
  const a = value as Record<string, unknown>;
  if (a.type === 'move') return directions.includes(a.dir as Dir);
  if (a.type === 'distract') {
    const p = a.target as Pos | null;
    return !!p && Number.isInteger(p.x) && Number.isInteger(p.y);
  }
  return a.type === 'wait' || a.type === 'interact' || a.type === 'smoke';
}
export function step(
  m: Mission,
  previous: Run,
  action: Action,
): { run: Run; accepted: boolean; message: string } {
  const reject = (message: string) => ({ run: previous, accepted: false, message });
  if (!legalAction(action)) return reject('Неизвестное действие.');
  if (previous.status !== 'playing')
    return reject('Операция завершена. Можно отменить ход или повторить операцию.');
  let run: Run = {
    ...previous,
    turn: previous.turn + 1,
    guards: previous.guards.map((g) => ({ ...g, pos: { ...g.pos } })),
  };
  let message = 'Вы выждали один ход. Охрана продолжает маршрут.';
  if (action.type === 'move') {
    const d = delta[action.dir],
      p = { x: previous.player.x + d.x, y: previous.player.y + d.y };
    if (!walkable(m, p)) return reject('Здесь стена. Ход не потрачен.');
    run.player = p;
    message = 'Тихий шаг. Проверьте, куда смотрит охрана.';
    if (same(p, marker(m, 'K')) && !run.key) {
      run.key = true;
      message = 'Пропуск получен. Теперь можно открыть витрину.';
    }
  } else if (action.type === 'interact') {
    if (distance(run.player, marker(m, 'V')) <= 1 && !run.loot) {
      if (!run.key) return reject('Витрина закрыта. Сначала найдите пропуск. Ход не потрачен.');
      run.loot = true;
      message = `${m.target} у вас. Вернитесь к точке выхода.`;
    } else if (distance(run.player, marker(m, 'T')) <= 1 && !run.camerasOff) {
      run.camerasOff = true;
      message = 'Камеры отключены до конца операции. Патрули всё ещё на месте.';
    } else return reject('Рядом нет доступного объекта. Подойдите к терминалу или цели вплотную.');
  } else if (action.type === 'smoke') {
    if (run.smokeCharges <= 0) return reject('Дымовых капсул больше нет.');
    run.smokeCharges--;
    run.smoke = { pos: { ...run.player }, ttl: 3 };
    message = 'Дым скроет вас от обзора на 3 хода, включая этот. Не заходите на клетку охранника.';
  } else if (action.type === 'distract') {
    if (run.noiseCharges <= 0) return reject('Шумовых приманок больше нет.');
    if (
      !walkable(m, action.target) ||
      distance(run.player, action.target) > 4 ||
      !clearLine(m, run.player, action.target)
    )
      return reject('Бросок невозможен: нужна видимая клетка не дальше 4 шагов. Ход не потрачен.');
    run.noiseCharges--;
    run.noise = { pos: { ...action.target }, ttl: 3 };
    message = 'Приманка отвлекает патрули в радиусе 6 клеток на 3 хода. Камеры не реагируют.';
  }
  // Walking into a guard or swapping places with one cannot bypass detection.
  if (run.guards.some((g) => same(g.pos, run.player)))
    return {
      run: {
        ...run,
        status: 'caught',
        message: 'Вы столкнулись с охранником. Отмените ход и выберите другой путь.',
      },
      accepted: true,
      message: 'Столкновение с охраной.',
    };
  run = advanceSecurity(m, run);
  if (detected(m, run, run.player)) {
    run.status = 'caught';
    message =
      'Вас заметили. Отмените последний ход или повторите операцию — прогресс кампании сохранён.';
  } else if (run.loot && same(run.player, marker(m, 'E'))) {
    run.status = 'won';
    message = 'Чистая работа. Цель доставлена, вы вышли незамеченными.';
  }
  // ttl counts the action on which a gadget was deployed. After decrement, the visible state
  // represents exactly the protection available for the NEXT action / projected enemy turn.
  if (run.smoke) run.smoke = run.smoke.ttl > 1 ? { ...run.smoke, ttl: run.smoke.ttl - 1 } : null;
  if (run.noise) run.noise = run.noise.ttl > 1 ? { ...run.noise, ttl: run.noise.ttl - 1 } : null;
  run.message = message;
  return { run, accepted: true, message };
}
export const MAX_ACTIONS = 512;
export function replay(m: Mission, actions: Action[]): { run: Run; valid: boolean } {
  let run = startRun(m);
  if (!Array.isArray(actions) || actions.length > MAX_ACTIONS) return { run, valid: false };
  for (const action of actions) {
    if (!legalAction(action)) return { run, valid: false };
    const next = step(m, run, action);
    if (!next.accepted) return { run, valid: false };
    run = next.run;
  }
  return { run, valid: true };
}
export const SAVE_KEY = 'ed-ring:quiet-step:v1';
export type Campaign = {
  version: 1;
  missionId: string;
  actions: Action[];
  completions: Record<string, Action[]>;
  tutorialRead: boolean;
};
export const newCampaign = (): Campaign => ({
  version: 1,
  missionId: missions[0].id,
  actions: [],
  completions: {},
  tutorialRead: false,
});
export const unlocked = (campaign: Campaign, index: number) =>
  index === 0 || !!campaign.completions[missions[index - 1].id];
export function recordWin(campaign: Campaign): Campaign {
  const m = missions.find((m) => m.id === campaign.missionId)!;
  const played = replay(m, campaign.actions);
  const prior = campaign.completions[m.id];
  return played.valid &&
    played.run.status === 'won' &&
    (!prior || campaign.actions.length < prior.length)
    ? { ...campaign, completions: { ...campaign.completions, [m.id]: [...campaign.actions] } }
    : campaign;
}
export function restore(raw: string | null): { campaign: Campaign; invalid: boolean } {
  if (raw === null) return { campaign: newCampaign(), invalid: false };
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object') throw new Error('shape');
    const data = v as Campaign;
    if (
      data.version !== 1 ||
      typeof data.tutorialRead !== 'boolean' ||
      !data.completions ||
      typeof data.completions !== 'object' ||
      Array.isArray(data.completions)
    )
      throw new Error('version');
    const campaign = newCampaign();
    campaign.tutorialRead = data.tutorialRead;
    for (let i = 0; i < missions.length; i++) {
      const m = missions[i];
      const actions = data.completions[m.id];
      if (actions === undefined) continue;
      const result = replay(m, actions);
      if (!unlocked(campaign, i) || !result.valid || result.run.status !== 'won')
        throw new Error('completion');
      campaign.completions[m.id] = actions;
    }
    const index = missions.findIndex((m) => m.id === data.missionId);
    if (index < 0 || !unlocked(campaign, index) || !replay(missions[index], data.actions).valid)
      throw new Error('run');
    campaign.missionId = data.missionId;
    campaign.actions = data.actions;
    return { campaign: recordWin(campaign), invalid: false };
  } catch {
    return { campaign: newCampaign(), invalid: true };
  }
}
