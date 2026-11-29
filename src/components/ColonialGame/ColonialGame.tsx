'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import {
  BUILDINGS,
  CONTRACTS,
  GAME_SAVE_KEY,
  MAX_CYCLES,
  RESOURCE_NAMES,
  SCENARIOS,
  SITES,
  actionError,
  commissionError,
  idleSites,
  marketPrice,
  newGame,
  nextEvent,
  objectives,
  play,
  powerBalance,
  production,
  restoreGame,
  status,
  type Action,
  type Building,
  type GameState,
  type Resource,
} from '@/lib/colonialGame';
import styles from './Strategy.module.css';
const ColonyScene = dynamic(() => import('./ColonyScene'), {
  ssr: false,
  loading: () => <div className={styles.sceneLoading}>Загрузка орбитальной карты…</div>,
});
export type OnlineGameSession = {
  state: GameState;
  busy: boolean;
  mode: 'campaign' | 'ranked';
  onAction: (action: Action) => void;
  onRestart: () => void;
};
const costText = (cost: Partial<Record<Resource, number>>) =>
  Object.entries(cost)
    .map(([k, v]) => `${v} ${RESOURCE_NAMES[k as Resource].toLowerCase()}`)
    .join(' · ');
export default function ColonialGame({ online }: { online?: OnlineGameSession } = {}) {
  const [local, setLocal] = useState(() => newGame());
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState(0);
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState('');
  const [map, setMap] = useState(true);
  const [help, setHelp] = useState(false);
  const networked = !!online;
  const game = online?.state ?? local;
  const locked = online ? online.busy : !ready;
  useEffect(() => {
    if (networked) return;
    try {
      const raw = localStorage.getItem(GAME_SAVE_KEY);
      if (raw) {
        const s = restoreGame(raw);
        if (s) setLocal(s);
        else setNotice('Сохранение повреждено или несовместимо. Начата новая миссия.');
      } else if (localStorage.getItem('edrc-colonial-game-v1'))
        setNotice(
          'Старое сохранение v1 оставлено в браузере. Для новой экономики начата отдельная экспедиция v2.',
        );
    } catch {
      setNotice('Хранилище недоступно. Прогресс может не сохраниться.');
    }
    setReady(true);
  }, [networked]);
  useEffect(() => {
    if (networked || !ready) return;
    try {
      localStorage.setItem(GAME_SAVE_KEY, JSON.stringify(local));
      setSaved('Прогресс сохранён на этом устройстве');
    } catch {
      setSaved('Не удалось сохранить прогресс. Не закрывайте вкладку.');
    }
  }, [networked, ready, local]);
  const send = (a: Action) => {
    if (locked) return;
    const error = actionError(game, a);
    if (error) {
      setNotice(error);
      return;
    }
    if (
      a.type === 'advance' &&
      game.cycle === MAX_CYCLES &&
      !window.confirm(
        'Смена 36 — последняя. Завершить экспедицию поражением без приёмки? Для победы выполните цели и нажмите «Провести приёмку».',
      )
    )
      return;
    setNotice('');
    if (online) online.onAction(a);
    else setLocal((s) => play(s, a).state);
  };
  const restart = () => {
    if (
      window.confirm('Начать новую экспедицию? Текущая миссия будет заменена. Карьера аккаунта сохранится.')
    ) {
      if (online) online.onRestart();
      else setLocal(newGame());
      setNotice('');
    }
  };
  const over = status(game) !== 'playing';
  const b = game.sites[selected];
  const queue = game.construction.find((q) => q.site === selected);
  const delta = production(game);
  const goal = SCENARIOS[game.scenario];
  const event = nextEvent(game);
  const idle = idleSites(game);
  const acceptance = commissionError(game);
  const button = (label: string, a: Action, primary = false) => {
    const reason = actionError(game, a);
    return (
      <div className={styles.command} key={label}>
        <button
          type="button"
          disabled={locked || !!reason}
          title={reason ?? label}
          onClick={() => send(a)}
          className={primary ? styles.primary : undefined}
        >
          {label}
        </button>
        {reason && !over && <small>{reason}</small>}
      </div>
    );
  };
  return (
    <section className={styles.strategy} aria-label="ColonialGame — Рубеж кольца">
      <header className={styles.heading}>
        <div>
          <span className={styles.kicker}>РУБЕЖ КОЛЬЦА / ЭКОНОМИЧЕСКАЯ СТРАТЕГИЯ · V2</span>
          <h1>{goal.name}</h1>
          <p>{goal.description}</p>
        </div>
        <div className={styles.shift}>
          <strong>
            {Math.min(game.cycle, MAX_CYCLES)}
            <small> / {MAX_CYCLES}</small>
          </strong>
          <span>СМЕНА ЭКСПЕДИЦИИ</span>
        </div>
      </header>
      <div className={styles.toolbar}>
        <span>
          Распоряжения: <b>{game.actions} / 4</b>
        </span>
        <span>
          Энергия: <b className={powerBalance(game) < 0 ? styles.bad : styles.good}>{powerBalance(game)}</b>
        </span>
        <span>
          Целостность: <b>{game.integrity}%</b>
        </span>
        <button type="button" onClick={() => setHelp(!help)} aria-expanded={help}>
          Как играть
        </button>
        <button type="button" disabled={locked} onClick={restart}>
          Новая экспедиция ↗
        </button>
      </div>
      {help && (
        <article className={styles.help}>
          <h2>От посадочного корабля до самостоятельной колонии</h2>
          <ol>
            <li>
              Начните с солнечного массива, добычи, металлургии и гидропоники. Стройка занимает 1–3 смены;
              ресурсы списываются при заказе.
            </li>
            <li>
              Цепочка: руда → сплавы → компоненты → исследования. Объекты обрабатываются в этом порядке за
              одну смену. При нехватке сырья объект простаивает целиком.
            </li>
            <li>
              Баланс энергии может стать отрицательным: всё потребляющее производство остановится, но
              обслуживание сохранится. Консервация отключает и потребление, и содержание.
            </li>
            <li>
              Рынок торгует партиями по 10 единиц. Четыре грузовых слота, доставка за 2 смены (1 с
              терминалом). Цена фиксируется при отправке. Продавайте излишки и выполняйте контракты.
            </li>
            <li>
              Улучшайте объекты до уровня 3: растут выпуск, расход сырья, энергии и содержание. Демонтаж
              возвращает половину базовой стоимости в сплавах.
            </li>
            <li>
              Подготовьте 3 маяка, выполните 2 контракта и остальные цели. Нужны 3 устойчивые смены подряд:
              без простоя и дефицита, с неотрицательным доходом и снабжением.
            </li>
            <li>
              Победа не автоматическая: нажмите «Провести приёмку» со смены 18 по 36 включительно. После
              завершения смены 36 — поражение. Время идёт только по вашей команде; закрытие вкладки ничего не
              отнимает.
            </li>
          </ol>
        </article>
      )}
      <div className={styles.resources}>
        {(Object.keys(RESOURCE_NAMES) as Resource[]).map((k) => (
          <div key={k}>
            <span>{RESOURCE_NAMES[k]}</span>
            <strong>{game.stock[k]}</strong>
            <small className={delta[k] < 0 ? styles.bad : styles.good}>
              {delta[k] >= 0 ? '+' : ''}
              {delta[k]} / смену
            </small>
          </div>
        ))}
      </div>
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {over && (
        <div className={game.outcome === 'won' ? styles.victory : styles.defeat} role="status">
          <h2>{game.outcome === 'won' ? 'Колония принята.' : 'Экспедиция завершена.'}</h2>
          <p>{game.reason}</p>
          <p>Для продолжения начните новую экспедицию. Завершённая миссия больше не принимает команды.</p>
        </div>
      )}
      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.panel}>
            <div className={styles.panelTitle}>
              <h2>Орбитальный сектор</h2>
              <button type="button" aria-pressed={map} onClick={() => setMap(!map)}>
                {map ? 'Выключить 3D' : 'Включить 3D'}
              </button>
            </div>
            {map && <ColonyScene game={game} selected={selected} onSelect={setSelected} />}
            <div className={styles.sectors} aria-label="Тактическая схема">
              {SITES.map((site, i) => (
                <button
                  type="button"
                  key={site.name}
                  onClick={() => setSelected(i)}
                  aria-pressed={selected === i}
                  className={selected === i ? styles.selected : undefined}
                  aria-label={`${site.name}: ${game.sites[i] ? BUILDINGS[game.sites[i]!].name : game.construction.some((q) => q.site === i) ? 'строительство' : 'свободный сектор'}`}
                >
                  <span>
                    {String(i + 1).padStart(2, '0')} / {site.name}
                  </span>
                  <b>
                    {game.sites[i]
                      ? `${BUILDINGS[game.sites[i]!].short} · ${game.levels[i]}`
                      : game.construction.some((q) => q.site === i)
                        ? 'В строительстве'
                        : site.role === 'relay'
                          ? 'Позиция маяка'
                          : 'Свободный сектор'}
                  </b>
                  {game.sites[i] && (
                    <small>
                      {!game.enabled[i] ? 'Консервация' : idle.includes(i) ? 'Простой' : 'Работает'}
                    </small>
                  )}
                </button>
              ))}
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Рынок и грузовые линии</h2>
            <p>Партия: 10 единиц. Цены меняются каждые 3 смены. Деньги от продажи приходят с рейсом.</p>
            <div className={styles.market}>
              {(['ore', 'alloy', 'parts', 'supplies'] as const).map((cargo) => (
                <div key={cargo}>
                  <b>{RESOURCE_NAMES[cargo]}</b>
                  {button(`Купить · ${10 * marketPrice(game, cargo, 'buy')} кр.`, {
                    type: 'trade',
                    cargo,
                    direction: 'buy',
                  })}
                  {button(`Продать · ${10 * marketPrice(game, cargo, 'sell')} кр.`, {
                    type: 'trade',
                    cargo,
                    direction: 'sell',
                  })}
                </div>
              ))}
            </div>
            <h3>В полёте: {game.freight.length} / 4</h3>
            {game.freight.length ? (
              game.freight.map((f, i) => (
                <p key={i}>
                  {RESOURCE_NAMES[f.cargo]}: {f.quantity} · прибытие через {f.eta} смен.
                </p>
              ))
            ) : (
              <p>Грузовые слоты свободны.</p>
            )}
          </section>
          <section className={styles.panel}>
            <h2>Контракты экспедиции</h2>
            <div className={styles.contracts}>
              {CONTRACTS.map((c, i) => (
                <article key={c.name}>
                  <h3>{c.name}</h3>
                  <p>
                    {c.quantity} {RESOURCE_NAMES[c.cargo].toLowerCase()} → {c.reward} кредитов
                  </p>
                  {game.contracts.includes(i) ? (
                    <span className={styles.good}>Выполнен</span>
                  ) : (
                    button('Передать груз', { type: 'contract', contract: i })
                  )}
                </article>
              ))}
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Журнал диспетчера</h2>
            <div className={styles.journal}>
              {game.journal.map((entry, i) => (
                <p key={i}>
                  <span>СМЕНА {entry.cycle}</span>
                  {entry.text}
                </p>
              ))}
            </div>
          </section>
        </div>
        <aside className={styles.sidebar}>
          <section className={styles.panel}>
            <span className={styles.kicker}>ВЫБРАННЫЙ СЕКТОР {selected + 1}</span>
            <h2>{SITES[selected].name}</h2>
            {queue ? (
              <p role="status">
                {BUILDINGS[queue.building].name}: до ввода {queue.eta} смен.
              </p>
            ) : b ? (
              <>
                <h3>
                  {BUILDINGS[b].name} · ур. {game.levels[selected]}
                </h3>
                <p>{BUILDINGS[b].description}</p>
                {button('Улучшить объект', { type: 'upgrade', site: selected })}
                <small>
                  Цена:{' '}
                  {costText(
                    Object.fromEntries(
                      Object.entries(BUILDINGS[b].cost).map(([k, v]) => [k, v * game.levels[selected]]),
                    ),
                  )}
                </small>
                {button(game.enabled[selected] ? 'Законсервировать' : 'Запустить объект', {
                  type: 'toggle',
                  site: selected,
                })}
                <button
                  type="button"
                  disabled={locked || over}
                  onClick={() => {
                    if (window.confirm('Демонтировать объект? Вернётся половина базовых сплавов.'))
                      send({ type: 'demolish', site: selected });
                  }}
                >
                  Демонтировать
                </button>
              </>
            ) : (
              <div className={styles.buildList}>
                {(Object.keys(BUILDINGS) as Building[])
                  .filter((key) => key !== 'dataCenter')
                  .filter((key) => (key === 'relay') === (SITES[selected].role === 'relay'))
                  .map((key) => (
                    <article key={key}>
                      <h3>{BUILDINGS[key].name}</h3>
                      <p>{BUILDINGS[key].description}</p>
                      <small>
                        {costText(BUILDINGS[key].cost)} · {BUILDINGS[key].turns} смен.
                      </small>
                      {button(`Заложить: ${BUILDINGS[key].short}`, {
                        type: 'build',
                        site: selected,
                        building: key,
                      })}
                    </article>
                  ))}
              </div>
            )}
          </section>
          <section className={styles.panel}>
            <h2>Приёмка колонии</h2>
            <p>Все пункты должны выполняться одновременно. Приёмка — отдельная команда.</p>
            <ul className={styles.goals}>
              {objectives(game).map((g) => (
                <li key={g.id} className={g.met ? styles.good : undefined}>
                  <span>
                    {g.met ? '✓' : '○'} {g.label}
                  </span>
                  <b>
                    {g.value} / {g.target}
                  </b>
                </li>
              ))}
            </ul>
            {button('Провести приёмку', { type: 'commission' }, true)}
            {!acceptance && !over && (
              <p className={styles.good}>Все условия выполнены. Колония готова к приёмке.</p>
            )}
          </section>
          <section className={styles.panel}>
            <h2>Следующая смена</h2>
            <h3>{event.title}</h3>
            <p>{event.description}</p>
            <p>
              Показанный выпуск рассчитан до события, доставки и ввода новых объектов. Простой: {idle.length}.
            </p>
            {game.construction.map((q) => (
              <p key={q.site}>
                {SITES[q.site].name}: стройка, {q.eta} смен.
              </p>
            ))}
            {button('Ремонт · 20 кр. / 6 сплавов', { type: 'repair' })}
            {button(
              game.cycle === 36 ? 'Завершить срок экспедиции' : 'Завершить смену →',
              { type: 'advance' },
              true,
            )}
            {game.cycle === 36 && !over && (
              <p className={styles.bad}>Последняя смена! Завершение смены без приёмки означает поражение.</p>
            )}
          </section>
        </aside>
      </div>
      <footer>
        {online ? 'Прогресс сохранён в аккаунте проекта' : saved} ·{' '}
        {online?.mode === 'ranked'
          ? 'Рейтинг v2 · единый сценарий'
          : online
            ? 'Кампания'
            : 'Тренировка без наград'}{' '}
        · Без фоновых таймеров
      </footer>
    </section>
  );
}
