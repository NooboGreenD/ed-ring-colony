'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { authFetch, supabase } from '@/lib/supabaseClient';
import { status } from '@/lib/colonialGame';
import {
  ACHIEVEMENTS,
  PERKS,
  levelForXp,
  skillPoints,
  type AccountCommand,
  type GameAccount,
  type GameMode,
  type LeaderboardRow,
  type Perk,
} from '@/lib/colonialGameProgression';
import ColonialGame from './ColonialGame';
import styles from './ColonialGame.module.css';

type View = 'mission' | 'upgrades' | 'badges' | 'leaderboard' | 'training';
const tabs: [View, string][] = [
  ['mission', 'Экспедиция'],
  ['upgrades', 'Прокачка'],
  ['badges', 'Ачивки'],
  ['leaderboard', 'Лидерборд'],
  ['training', 'Тренировка'],
];
export default function ColonialGameHub() {
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [account, setAccount] = useState<GameAccount | null>(null);
  const [board, setBoard] = useState<LeaderboardRow[]>([]);
  const [view, setView] = useState<View>('mission');
  const [pendingVisibility, setPendingVisibility] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rewardNotice, setRewardNotice] = useState('');
  const identity = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const restoreView = () => {
      const value = window.location.hash.slice(1);
      if (tabs.some(([key]) => key === value)) setView(value as View);
    };
    restoreView();
    window.addEventListener('hashchange', restoreView);
    return () => window.removeEventListener('hashchange', restoreView);
  }, []);
  const chooseView = (value: View) => {
    setView(value);
    window.history.replaceState(null, '', `#${value}`);
  };
  const epoch = useRef(0);
  const readTicket = useRef(0);
  const locked = useRef(false);
  useEffect(() => {
    let alive = true;
    let events = 0;
    const accept = (id: string | null) => {
      if (!alive || identity.current === id) return;
      identity.current = id;
      epoch.current++;
      readTicket.current++;
      locked.current = false;
      setUid(id);
      setAccount(null);
      setBoard([]);
      setPendingVisibility(null);
      setBusy(false);
      setLoading(false);
      setError('');
      setRewardNotice('');
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      events++;
      accept(session?.user?.id ?? null);
    });
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!events) accept(data.session?.user?.id ?? null);
      })
      .catch(() => {
        if (!events) accept(null);
      });
    return () => {
      alive = false;
      epoch.current++;
      readTicket.current++;
      subscription.unsubscribe();
    };
  }, []);
  async function refresh() {
    if (!identity.current) return;
    const generation = epoch.current;
    const ticket = ++readTicket.current;
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/colonial-game', { cache: 'no-store' });
      const data = await res.json();
      if (epoch.current !== generation || ticket !== readTicket.current) return;
      if (!res.ok) throw new Error(data.error || 'Не удалось загрузить профиль.');
      setAccount(data.account);
      setBoard(data.leaderboard ?? []);
    } catch (e) {
      if (epoch.current === generation && ticket === readTicket.current)
        setError(e instanceof Error ? e.message : 'Нет связи с сервером.');
    } finally {
      if (epoch.current === generation && ticket === readTicket.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (uid) void refresh(); /* identity changes invalidate all in-flight work */
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  async function send(command: AccountCommand) {
    if (!account || !identity.current || locked.current || loading) return;
    locked.current = true;
    const generation = epoch.current;
    readTicket.current++;
    setBusy(true);
    setError('');
    setRewardNotice('');
    try {
      const res = await authFetch('/api/colonial-game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: account.version, ...command }),
      });
      const data = await res.json();
      if (epoch.current !== generation) return;
      if (!res.ok) {
        if (res.status === 409) {
          await refresh();
          if (epoch.current === generation)
            setError(
              'Профиль обновлён с сервера. Команда не повторялась — проверьте состояние и выберите действие заново.',
            );
          return;
        }
        throw new Error(data.error || 'Команда не подтверждена.');
      }
      const next = data.account as GameAccount;
      const unlocked = next.profile.badges.filter((key) => !account.profile.badges.includes(key));
      const xpGain = next.profile.xp - account.profile.xp;
      setRewardNotice(
        [
          unlocked.length
            ? `Ачивки открыты: ${unlocked.map((key) => ACHIEVEMENTS[key].name).join(' · ')}`
            : '',
          xpGain > 0 ? `+${xpGain} XP. Уровень координатора: ${levelForXp(next.profile.xp)}.` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
      setAccount(next);
      if (command.op === 'visibility') {
        if (!command.visible) setBoard((rows) => rows.filter((row) => !row.isYou));
        await refresh();
      }
    } catch (e) {
      if (epoch.current === generation)
        setError(
          `${e instanceof Error ? e.message : 'Нет связи с сервером.'} При обрыве связи обновите профиль перед повтором.`,
        );
    } finally {
      if (epoch.current === generation) {
        locked.current = false;
        setBusy(false);
        setPendingVisibility(null);
      }
    }
  }
  const profile = account?.profile;
  const active = !!profile?.run && status(profile.run.state) === 'playing';
  const disabled = busy || loading;
  const start = (mode: GameMode) => {
    if (
      !active ||
      window.confirm(
        'Текущая миссия будет заменена без награды за финал. Уровень и ачивки сохранятся. Начать новую?',
      )
    )
      void send({ op: 'start', mode });
  };
  const abandon = () => {
    if (
      window.confirm(
        'Прервать текущую экспедицию без награды за финал? Уровень и уже открытые ачивки сохранятся.',
      )
    )
      void send({ op: 'abandon' });
  };
  return (
    <div className={styles.hub}>
      <header className={styles.accountHeader}>
        <div>
          <span className={styles.eyebrow}>COLONIALGAME / ЛИЧНЫЙ ШТАБ</span>
          <h2>Карьера координатора</h2>
          <p>Опыт и достижения — в аккаунте. Ресурсы игры не связаны с экономикой проекта.</p>
        </div>
        <div className={styles.accountStatus}>
          {uid === undefined ? 'Проверяем сессию…' : uid ? 'Сессия проекта активна' : 'Гостевой режим'}
          {uid && (
            <button type="button" disabled={disabled} onClick={() => void refresh()}>
              Обновить профиль
            </button>
          )}
        </div>
      </header>
      <nav className={styles.gameTabs} aria-label="Разделы ColonialGame">
        {tabs.map(([id, title]) => (
          <button
            type="button"
            key={id}
            aria-pressed={view === id}
            onClick={() => {
              chooseView(id);
              if (id === 'leaderboard' && uid && !busy) void refresh();
            }}
          >
            {title}
          </button>
        ))}
      </nav>
      {error && (
        <div className={styles.accountError} role="alert">
          {error}
          <br />
          <small>Сетевая экспедиция не заменяется локальным сохранением. Тренировка доступна отдельно.</small>
        </div>
      )}
      {rewardNotice && (
        <div className={styles.runReport} role="status">
          {rewardNotice}
        </div>
      )}
      {view === 'training' ? (
        <>
          <p className={styles.trainingNote}>
            Тренировка: локальное сохранение, без XP, ачивок и рейтинга. Перенести результат в аккаунт нельзя.
          </p>
          <ColonialGame key="training" />
        </>
      ) : (
        <>
          {!uid && (
            <section className={styles.accountPanel}>
              <h2>{uid === undefined ? 'Подключение к проекту' : 'Продолжите под своим CMDR'}</h2>
              <p>
                Войдите в существующий аккаунт проекта, чтобы сохранять миссии между устройствами, развивать
                координатора и открывать достижения.
              </p>
              <p>
                Лидерборд доступен вошедшим игрокам. Публикация вашего результата включается отдельно и
                показывает только публичное CMDR-имя.
              </p>
              <div className={styles.modeActions}>
                <Link href="/login">Войти в аккаунт</Link>
                <button type="button" onClick={() => chooseView('training')}>
                  Открыть тренировку
                </button>
              </div>
            </section>
          )}
          {uid && !profile && (
            <section className={styles.accountPanel} role="status">
              <h2>{loading ? 'Загружаем штаб…' : 'Профиль ещё не загружен'}</h2>
              <p>
                Аккаунтная игра требует серверного подключения и миграции ColonialGame. При ошибке можно
                обновить профиль или открыть тренировку — награды не начисляются локально.
              </p>
            </section>
          )}
          {profile && (
            <>
              <section className={styles.careerStrip} aria-label="Прогресс координатора">
                <div>
                  <span>УРОВЕНЬ КООРДИНАТОРА</span>
                  <strong>{levelForXp(profile.xp)}</strong>
                </div>
                <div className={styles.xpBlock}>
                  <span>
                    {profile.xp} XP ·{' '}
                    {levelForXp(profile.xp) >= 31
                      ? 'максимальный уровень'
                      : `${200 - (profile.xp % 200)} XP до следующего уровня`}
                  </span>
                  <progress
                    max={200}
                    value={levelForXp(profile.xp) >= 31 ? 200 : profile.xp % 200}
                    aria-label="Опыт координатора"
                  />
                  <small>
                    За победу: 200 XP + 5 XP за каждую оставшуюся смену. За уровень: 1 очко навыков.
                  </small>
                </div>
                <div>
                  <span>ОЧКИ НАВЫКОВ</span>
                  <strong>{skillPoints(profile)}</strong>
                </div>
                <div>
                  <span>ПОБЕДЫ / МИССИИ</span>
                  <strong>
                    {profile.wins}
                    <small> / {profile.completed}</small>
                  </strong>
                </div>
              </section>
              {profile.legacy && (
                <p className={styles.trainingNote}>
                  Экономика обновлена до v2. Ваша карьера и открытые ачивки сохранены (включая полученные по
                  правилам v1). Старая миссия закрыта без штрафа и новых наград. Рекорд v1:{' '}
                  {profile.legacy.bestScore}; рейтинг v2 начинается отдельно.
                </p>
              )}
              {view === 'mission' && (
                <>
                  <section className={styles.accountPanel}>
                    <div className={styles.modeHeader}>
                      <div>
                        <h2>Выберите экспедицию</h2>
                        <p>
                          Кампания использует ваши улучшения. Рейтинг v2 — фиксированный seed и одинаковые
                          стартовые ресурсы, без бонусов.
                        </p>
                      </div>
                      <div className={styles.modeActions}>
                        <button disabled={disabled} type="button" onClick={() => start('campaign')}>
                          Новая кампания
                        </button>
                        <button disabled={disabled} type="button" onClick={() => start('ranked')}>
                          Рейтинговый старт
                        </button>
                        {active && (
                          <button disabled={disabled} type="button" onClick={abandon}>
                            Прервать без наград
                          </button>
                        )}
                      </div>
                    </div>
                  </section>
                  {profile.lastResult && (
                    <section className={styles.runReport} aria-label="Последний отчёт">
                      <strong>
                        Последний отчёт: {profile.lastResult.won ? 'победа' : 'миссия не выполнена'}
                      </strong>
                      <span>
                        {profile.lastResult.mode === 'ranked' ? 'Рейтинг' : 'Кампания'} ·{' '}
                        {profile.lastResult.score} очков · +{profile.lastResult.xp} XP
                      </span>
                      {profile.lastResult.unlocked.length > 0 && (
                        <p>
                          Новые ачивки:{' '}
                          {profile.lastResult.unlocked.map((key) => ACHIEVEMENTS[key].name).join(' · ')}
                        </p>
                      )}
                    </section>
                  )}
                  {profile.run && (
                    <ColonialGame
                      key={profile.run.id}
                      online={{
                        state: profile.run.state,
                        mode: profile.run.mode,
                        busy: disabled,
                        onAction: (action) => void send({ op: 'action', runId: profile.run!.id, action }),
                        onRestart: () => void send({ op: 'start', mode: profile.run!.mode }),
                      }}
                    />
                  )}
                </>
              )}
              {view === 'upgrades' && (
                <section className={styles.accountPanel}>
                  <h2>Постоянные улучшения</h2>
                  <p>
                    Один ранг стоит одно очко навыков. Бонусы действуют только на новые кампании, никогда — на
                    рейтинговые старты. Покупка доступна между экспедициями.
                  </p>
                  {active && (
                    <p className={styles.trainingNote}>
                      Сначала завершите миссию или прервите её на вкладке «Экспедиция».
                    </p>
                  )}
                  <div className={styles.perkGrid}>
                    {(Object.keys(PERKS) as Perk[]).map((key) => (
                      <article key={key} className={styles.perkCard}>
                        <span className={styles.eyebrow}>
                          РАНГ {profile.upgrades[key]} / {PERKS[key].max}
                        </span>
                        <h3>{PERKS[key].name}</h3>
                        <p>{PERKS[key].description}</p>
                        <button
                          disabled={
                            disabled ||
                            active ||
                            skillPoints(profile) < 1 ||
                            profile.upgrades[key] >= PERKS[key].max
                          }
                          type="button"
                          onClick={() => void send({ op: 'upgrade', perk: key })}
                        >
                          {profile.upgrades[key] >= PERKS[key].max
                            ? 'Максимальный ранг'
                            : 'Улучшить · 1 очко'}
                        </button>
                      </article>
                    ))}
                  </div>
                </section>
              )}
              {view === 'badges' && (
                <section className={styles.accountPanel}>
                  <h2>
                    Достижения · {profile.badges.length} / {Object.keys(ACHIEVEMENTS).length}
                  </h2>
                  <p>
                    Открываются только подтверждёнными сервером командами и победами. Тренировка не
                    учитывается.
                  </p>
                  <div className={styles.achievementGrid}>
                    {Object.entries(ACHIEVEMENTS).map(([key, badge]) => {
                      const unlocked = profile.badges.includes(key as keyof typeof ACHIEVEMENTS);
                      return (
                        <article
                          key={key}
                          className={`${styles.achievementCard} ${unlocked ? styles.achievementUnlocked : ''}`}
                        >
                          <span aria-hidden="true">{badge.icon}</span>
                          <div>
                            <h3>{badge.name}</h3>
                            <p>{badge.description}</p>
                            <small>{unlocked ? 'ОТКРЫТО' : 'ЕЩЁ НЕ ОТКРЫТО'}</small>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
              {view === 'leaderboard' && (
                <section className={styles.accountPanel}>
                  <h2>Лидерборд · Рубеж кольца v2</h2>
                  <p>
                    Топ-50 лучших рейтинговых побед. Кампании и их улучшения не влияют на таблицу. Обновление
                    — при открытии вкладки или по кнопке «Обновить профиль».
                  </p>
                  <p>
                    Ваш лучший рейтинговый результат: <strong>{profile.bestScore || 'пока нет побед'}</strong>
                    .
                  </p>
                  <label className={styles.visibilityChoice}>
                    <input
                      type="checkbox"
                      checked={pendingVisibility ?? profile.visible}
                      disabled={disabled}
                      onChange={(e) => {
                        const value = e.target.checked;
                        setPendingVisibility(value);
                        void send({ op: 'visibility', visible: value });
                      }}
                    />
                    Показывать мой лучший результат и публичное CMDR-имя в рейтинге
                  </label>
                  <p className={styles.scoreHelp}>
                    Очки: 1000 за победу + 40 за оставшуюся смену + 2 × целостность + резерв ресурсов (до
                    500). При равенстве используется стабильный внутренний порядок, не скорость клика.
                  </p>
                  {loading && <p role="status">Обновляем таблицу…</p>}
                  {!board.length ? (
                    <p className={styles.emptyBoard}>
                      Пока нет опубликованных побед. Завершите рейтинговую экспедицию и включите участие.
                    </p>
                  ) : (
                    <div className={styles.rankingScroll}>
                      <table className={styles.ranking}>
                        <caption>Лучшие результаты — только добровольно опубликованные</caption>
                        <thead>
                          <tr>
                            <th scope="col">Место</th>
                            <th scope="col">CMDR</th>
                            <th scope="col">Уровень</th>
                            <th scope="col">Очки</th>
                            <th scope="col">Победы*</th>
                          </tr>
                        </thead>
                        <tbody>
                          {board.map((row) => (
                            <tr key={row.rank} className={row.isYou ? styles.ownRank : ''}>
                              <td>{row.rank}</td>
                              <td>
                                {row.name}
                                {row.isYou ? ' · вы' : ''}
                              </td>
                              <td>{row.level}</td>
                              <td>{row.score}</td>
                              <td>{row.wins}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <small>
                    * Победы — во всех аккаунтных режимах. Уровень и победы показаны для справки; места
                    определяет только лучший рейтинговый результат.
                  </small>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
