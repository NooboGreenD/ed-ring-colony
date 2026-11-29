import { newGame, play, status, MAX_CYCLES, type Action, type GameState } from './colonialGame.ts';

export const GAME_RULES = 2;
export const PERKS = {
  logistics: { name: 'Торговая сеть', description: '+15 кредитов на старте за ранг', max: 3 },
  reserves: { name: 'Резерв снабжения', description: '+8 снабжения на старте за ранг', max: 3 },
  engineering: { name: 'Инженерный корпус', description: '+8 сплавов на старте за ранг', max: 3 },
} as const;
export type Perk = keyof typeof PERKS;
export const ACHIEVEMENTS = {
  builder: {
    name: 'Первый фундамент',
    description: 'Построить первый объект в аккаунтной миссии.',
    icon: '⬡',
  },
  convoy: { name: 'Грузовая линия', description: 'Доставить первый конвой.', icon: '↗' },
  mechanic: { name: 'Ремонтная бригада', description: 'Провести ремонт колонии.', icon: 'ϟ' },
  first_win: { name: 'Кольцо на связи', description: 'Впервые завершить миссию победой.', icon: '⌁' },
  pristine: { name: 'Бережный координатор', description: 'Победить с целостностью не ниже 95%.', icon: '◇' },
  swift: { name: 'Раньше срока', description: 'Пройти приёмку не позднее 24-й смены (v2).', icon: '»' },
  independent: { name: 'Своя промышленность', description: 'Победить без единого конвоя.', icon: '☼' },
  ranked: { name: 'Общий старт', description: 'Победить в рейтинговой экспедиции.', icon: '★' },
  veteran: { name: 'Архитектор кольца', description: 'Одержать 5 побед в аккаунтных миссиях.', icon: '◈' },
} as const;
export type Achievement = keyof typeof ACHIEVEMENTS;
export type GameMode = 'campaign' | 'ranked';
export type AccountRun = {
  id: string;
  rules: number;
  mode: GameMode;
  state: GameState;
  metrics: { builds: number; convoys: number; repairs: number; deliveries?: number };
};
export type RunResult = {
  runId: string;
  mode: GameMode;
  won: boolean;
  score: number;
  xp: number;
  cycle: number;
  unlocked: Achievement[];
};
export type GameProfile = {
  schema: 1;
  rules: number;
  xp: number;
  wins: number;
  completed: number;
  bestScore: number;
  visible: boolean;
  upgrades: Record<Perk, number>;
  badges: Achievement[];
  run: AccountRun | null;
  lastResult: RunResult | null;
  legacy?: { rules: number; bestScore: number; retiredRunId: string | null };
};
export type GameAccount = { version: number; profile: GameProfile };
export type LeaderboardRow = {
  rank: number;
  name: string;
  score: number;
  level: number;
  wins: number;
  isYou: boolean;
};
export type AccountCommand =
  | { op: 'start'; mode: GameMode }
  | { op: 'action'; runId: string; action: Action }
  | { op: 'upgrade'; perk: Perk }
  | { op: 'visibility'; visible: boolean }
  | { op: 'abandon' };
export function freshProfile(): GameProfile {
  return {
    schema: 1,
    rules: GAME_RULES,
    xp: 0,
    wins: 0,
    completed: 0,
    bestScore: 0,
    visible: false,
    upgrades: { logistics: 0, reserves: 0, engineering: 0 },
    badges: [],
    run: null,
    lastResult: null,
  };
}
export const levelForXp = (xp: number) => 1 + Math.min(30, Math.floor(Math.max(0, xp) / 200));
export const skillPoints = (p: GameProfile) =>
  levelForXp(p.xp) - 1 - Object.values(p.upgrades).reduce((a, b) => a + b, 0);
export function scoreRun(s: GameState): number {
  if (status(s) !== 'won') return 0;
  return (
    1000 +
    (MAX_CYCLES + 1 - Math.min(MAX_CYCLES, s.cycle)) * 40 +
    s.integrity * 2 +
    Math.min(500, s.stock.credits + s.stock.alloy * 2 + s.stock.supplies * 3 + s.stock.parts * 5)
  );
}
export function prepareCommand(
  p: GameProfile,
  command: AccountCommand,
  start: { id: string; seed: number },
): GameProfile {
  p = upgradeProfile(p);
  const n = structuredClone(p);
  if (command.op === 'start') {
    if (command.mode !== 'campaign' && command.mode !== 'ranked') throw new Error('Неизвестный режим.');
    const state = newGame(command.mode === 'ranked' ? 731 : start.seed);
    if (command.mode === 'campaign') {
      state.stock.credits += p.upgrades.logistics * 15;
      state.stock.supplies += p.upgrades.reserves * 8;
      state.stock.alloy += p.upgrades.engineering * 8;
    }
    n.run = {
      id: start.id,
      mode: command.mode,
      rules: GAME_RULES,
      state,
      metrics: { builds: 0, convoys: 0, repairs: 0 },
    };
  } else if (command.op === 'abandon') {
    n.run = null; // Abandoning never grants XP, wins or completion rewards.
  } else if (command.op === 'visibility') {
    n.visible = command.visible;
  } else if (command.op === 'upgrade') {
    if (!Object.hasOwn(PERKS, command.perk)) throw new Error('Неизвестное улучшение.');
    if (n.run && status(n.run.state) === 'playing')
      throw new Error('Покупайте улучшения между экспедициями.');
    if (skillPoints(n) < 1) throw new Error('Недостаточно очков навыков.');
    if (n.upgrades[command.perk] >= PERKS[command.perk].max) throw new Error('Максимальный ранг улучшения.');
    n.upgrades[command.perk]++;
  } else {
    const run = n.run;
    if (!run || run.id !== command.runId) throw new Error('Эта экспедиция уже не активна. Обновите профиль.');
    if (run.rules !== GAME_RULES) throw new Error('Правила изменились. Начните новую экспедицию.');
    const arrived =
      command.action.type === 'advance'
        ? run.state.freight.filter((f) => f.eta === 1 && f.cargo !== 'credits').length
        : 0;
    const result = play(run.state, command.action);
    if (result.error) throw new Error(result.error);
    run.state = result.state;
    run.metrics.deliveries = (run.metrics.deliveries ?? 0) + arrived;
    if (command.action.type === 'build') run.metrics.builds++;
    if (
      command.action.type === 'convoy' ||
      (command.action.type === 'trade' && command.action.direction === 'buy')
    )
      run.metrics.convoys++;
    if (command.action.type === 'repair') run.metrics.repairs++;
    const before = new Set(n.badges);
    const award = (key: Achievement, condition: boolean) => {
      if (condition && !n.badges.includes(key)) n.badges.push(key);
    };
    award('builder', run.state.sites.some(Boolean));
    award('convoy', (run.metrics.deliveries ?? 0) > 0);
    award('mechanic', run.metrics.repairs > 0);
    if (status(run.state) !== 'playing') {
      const won = status(run.state) === 'won';
      const score = scoreRun(run.state);
      const xp = won ? 200 + Math.max(0, MAX_CYCLES + 1 - run.state.cycle) * 5 : 0;
      n.completed++;
      n.wins += Number(won);
      n.xp += xp;
      if (won && run.mode === 'ranked') n.bestScore = Math.max(n.bestScore, score);
      award('first_win', won);
      award('pristine', won && run.state.integrity >= 95);
      award('swift', won && run.state.cycle <= 24);
      award('independent', won && !run.metrics.convoys);
      award('ranked', won && run.mode === 'ranked');
      award('veteran', won && n.wins >= 5);
      n.lastResult = {
        runId: run.id,
        mode: run.mode,
        won,
        score,
        xp,
        cycle: Math.min(MAX_CYCLES, run.state.cycle),
        unlocked: n.badges.filter((key) => !before.has(key)),
      };
    }
  }
  return n;
}

/** Lazy server-side transition: preserve earned career, never reinterpret a v1
 * mission under new rules or compare its ranked score with season v2. The
 * converted document is persisted by the next normal CAS, not a side-effect GET. */
export function upgradeProfile(profile: GameProfile): GameProfile {
  if (profile.schema !== 1) throw new Error('incompatible profile schema');
  if (profile.rules === GAME_RULES) return profile;
  if (profile.rules !== 1) throw new Error('incompatible game rules');
  return {
    ...structuredClone(profile),
    rules: GAME_RULES,
    bestScore: 0,
    run: null,
    lastResult: null,
    legacy: { rules: 1, bestScore: profile.bestScore, retiredRunId: profile.run?.id ?? null },
  };
}
