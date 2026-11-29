'use client';

import { useEffect, useState } from 'react';
import {
  BUILDINGS,
  GAME_SAVE_KEY,
  MAX_CYCLES,
  SITES,
  actionError,
  newGame,
  nextEvent,
  play,
  powerBalance,
  production,
  relayCount,
  restoreGame,
  status,
  type Action,
  type Building,
  type GameState,
  type Resource,
} from '@/lib/colonialGame';
import styles from './ColonialGame.module.css';

const resourceNames: Record<Resource, string> = {
  credits: 'Кредиты',
  alloy: 'Сплавы',
  supplies: 'Снабжение',
};
const resourceUnits: Record<Resource, string> = { credits: 'кр.', alloy: 'сплавов', supplies: 'снабжения' };
const symbols: Record<Building, string> = { solar: '☼', mine: '⬡', farm: '♧', relay: '⌁' };
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

export type OnlineGameSession = {
  state: GameState;
  busy: boolean;
  mode: 'campaign' | 'ranked';
  onAction: (action: Action) => void;
  onRestart: () => void;
};
export default function ColonialGame({ online }: { online?: OnlineGameSession } = {}) {
  const [localGame, setGame] = useState<GameState>(() => newGame());
  const [localReady, setReady] = useState(false);
  const networked = !!online;
  const ready = online ? !online.busy : localReady;
  const game = online?.state ?? localGame;
  const [selected, setSelected] = useState(0);
  const [notice, setNotice] = useState('');
  const [saveStatus, setSaveStatus] = useState('Загрузка локального сохранения…');
  useEffect(() => {
    if (networked) return;
    try {
      const raw = localStorage.getItem(GAME_SAVE_KEY);
      if (raw) {
        const restored = restoreGame(raw);
        if (restored) setGame(restored);
        else setNotice('Сохранение повреждено или несовместимо. Начата новая миссия.');
      }
    } catch {
      setNotice('Хранилище браузера недоступно. Играть можно, но прогресс может не сохраниться.');
    }
    setReady(true);
  }, [networked]);
  useEffect(() => {
    if (!ready || networked) return;
    try {
      localStorage.setItem(GAME_SAVE_KEY, JSON.stringify(game));
      setSaveStatus('Прогресс сохранён на этом устройстве');
    } catch {
      setSaveStatus('Не удалось сохранить прогресс. Не закрывайте вкладку.');
    }
  }, [game, ready, networked]);
  const outcome = status(game);
  const relays = relayCount(game);
  const power = powerBalance(game);
  const delta = production(game);
  const forecast = nextEvent(game);
  const current = game.sites[selected];
  const options: Building[] = SITES[selected].role === 'relay' ? ['relay'] : ['solar', 'mine', 'farm'];
  const command = (action: Action) => {
    if (!ready) return;
    if (online) {
      online.onAction(action);
      return;
    }
    setGame((previous) => {
      const result = play(previous, action);
      return result.state;
    });
    setNotice('');
  };
  const restart = () => {
    if (
      window.confirm(
        online
          ? 'Начать новую экспедицию? Текущая миссия будет заменена без награды за финал. Уровень и улучшения сохранятся.'
          : 'Начать новую экспедицию? Текущий прогресс будет заменён.',
      )
    ) {
      if (online) {
        online.onRestart();
        return;
      }
      setGame(newGame(Date.now()));
      setSelected(0);
      setNotice('');
    }
  };
  const reason = (action: Action) => (!ready ? 'Загрузка…' : actionError(game, action));
  return (
    <section className={styles.game} aria-label="ColonialGame — Рубеж кольца">
      <header className={styles.header}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.liveDot} /> COLONIALGAME{' '}
            <span className={styles.badge}>СКРЫТЫЙ ПРОТОТИП · RU</span>
          </div>
          <h1>
            Рубеж <em>кольца</em>
          </h1>
          <p>Новая колония. Один корабль. Начало большой экспедиции.</p>
        </div>
        <div className={styles.cycle}>
          <span>ДО ПРИБЫТИЯ ЭКСПЕДИЦИИ</span>
          <strong>
            {Math.max(0, MAX_CYCLES - game.cycle + 1)
              .toString()
              .padStart(2, '0')}{' '}
            <small>циклов</small>
          </strong>
          <div>
            Цикл {Math.min(game.cycle, MAX_CYCLES)} / {MAX_CYCLES}
          </div>
        </div>
      </header>
      <section className={styles.resources} aria-label="Ресурсы колонии">
        {(Object.keys(resourceNames) as Resource[]).map((key, i) => (
          <div className={styles.resource} key={key}>
            <span className={styles.resourceIcon} aria-hidden="true">
              {['◈', '⬡', '▣'][i]}
            </span>
            <div>
              <span>{resourceNames[key]}</span>
              <strong>{game.stock[key]}</strong>
            </div>
            <small className={delta[key] < 0 ? styles.warning : ''}>
              {signed(delta[key])}
              <br />
              за цикл
            </small>
          </div>
        ))}
        <div className={styles.resource}>
          <span className={styles.resourceIcon} aria-hidden="true">
            ϟ
          </span>
          <div>
            <span>Энергия · резерв</span>
            <strong>
              {power}
              <small> МВт</small>
            </strong>
          </div>
          <small>
            База +4
            <br />
            без накопления
          </small>
        </div>
      </section>
      <div className={styles.layout}>
        <section className={styles.mapPanel} aria-labelledby="colony-map-title">
          <div className={styles.panelTitle}>
            <div>
              <span className={styles.eyebrow}>СИСТЕМА PIONEER / СЕКТОР 07</span>
              <h2 id="colony-map-title">Орбита колонии</h2>
            </div>
            <span className={styles.mapTag}>ТАКТИЧЕСКАЯ СХЕМА</span>
          </div>
          <div className={styles.orbitMap}>
            <svg viewBox="0 0 620 595" className={styles.mapSvg} aria-hidden="true">
              <defs>
                <radialGradient id="colonial-planet">
                  <stop stopColor="#357b87" />
                  <stop offset=".55" stopColor="#174754" />
                  <stop offset="1" stopColor="#071d30" />
                </radialGradient>
                <radialGradient id="colonial-glow">
                  <stop stopColor="#2babc2" stopOpacity=".12" />
                  <stop offset="1" stopColor="#2babc2" stopOpacity="0" />
                </radialGradient>
                <pattern id="colonial-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M32 0H0V32" fill="none" stroke="#88afc3" strokeOpacity=".055" />
                </pattern>
              </defs>
              <rect width="620" height="595" fill="url(#colonial-grid)" />
              {Array.from({ length: 44 }, (_, i) => (
                <circle
                  key={i}
                  cx={(i * 139 + 27) % 610}
                  cy={(i * 97 + 35) % 585}
                  r={i % 5 ? 0.8 : 1.5}
                  fill="#a9ccdc"
                  opacity={0.15 + (i % 4) * 0.1}
                />
              ))}
              <circle cx="310" cy="297" r="260" fill="url(#colonial-glow)" />
              <circle cx="310" cy="297" r="211" className={styles.orbit} />
              <circle cx="310" cy="297" r="150" className={styles.innerOrbit} />
              <circle cx="310" cy="297" r="263" className={styles.innerOrbit} />
              {SITES.map((site, i) => (
                <line
                  key={site.name}
                  x1="310"
                  y1="297"
                  x2={site.x}
                  y2={site.y}
                  className={game.sites[i] ? styles.activeLink : styles.link}
                />
              ))}
              {[1, 3, 5].map((i, k, indices) => {
                const end = SITES[indices[(k + 1) % 3]];
                return (
                  <line
                    key={i}
                    x1={SITES[i].x}
                    y1={SITES[i].y}
                    x2={end.x}
                    y2={end.y}
                    className={
                      game.sites[i] === 'relay' && game.sites[indices[(k + 1) % 3]] === 'relay'
                        ? styles.relayLinkActive
                        : styles.relayLink
                    }
                  />
                );
              })}
              <circle
                cx="310"
                cy="297"
                r="60"
                fill="#e8944c"
                fillOpacity=".035"
                stroke="#6bcbd4"
                strokeOpacity=".2"
              />
              <circle
                cx="310"
                cy="297"
                r="43"
                fill="url(#colonial-planet)"
                stroke="#70c8d7"
                strokeOpacity=".45"
              />
              <path
                d="M279 283Q306 266 334 287M274 298Q309 279 347 301M281 313Q309 296 341 316"
                fill="none"
                stroke="#7bc9c0"
                strokeOpacity=".22"
                strokeWidth="5"
              />
              <text x="310" y="382" textAnchor="middle" className={styles.planetLabel}>
                PIONEER PRIME
              </text>
              <text x="310" y="399" textAnchor="middle" className={styles.planetSub}>
                ОПОРНАЯ КОЛОНИЯ
              </text>
            </svg>
            {SITES.map((site, i) => (
              <button
                key={site.name}
                type="button"
                className={`${styles.site} ${selected === i ? styles.selectedSite : ''} ${game.sites[i] ? styles.builtSite : ''}`}
                style={{ left: `${(site.x / 620) * 100}%`, top: `${(site.y / 595) * 100}%` }}
                onClick={() => {
                  setSelected(i);
                  setNotice('');
                }}
                aria-pressed={selected === i}
                aria-label={`${site.name}: ${game.sites[i] ? BUILDINGS[game.sites[i]!].name : 'свободный сектор'}`}
              >
                <span className={styles.siteSymbol} aria-hidden="true">
                  {game.sites[i] ? symbols[game.sites[i]!] : site.role === 'relay' ? '⌁' : '+'}
                </span>
                <span>{site.name}</span>
                <small>
                  {game.sites[i]
                    ? BUILDINGS[game.sites[i]!].short
                    : site.role === 'relay'
                      ? 'РЕТРАНСЛЯТОР'
                      : 'СВОБОДНЫЙ СЕКТОР'}
                </small>
              </button>
            ))}
          </div>
          <div className={styles.mapFooter}>
            <span>
              <i className={styles.legendDot} /> Действующий объект
            </span>
            <span>
              <i className={styles.legendEmpty} /> Выберите сектор для постройки
            </span>
          </div>
        </section>
        <aside className={styles.sidebar}>
          <section className={styles.objective} aria-labelledby="mission-title">
            <span className={styles.eyebrow}>МИССИЯ 01 / ПЕРВЫЙ КОНТАКТ</span>
            <h2 id="mission-title">Зажечь кольцо</h2>
            <p>Подготовьте безопасный коридор для прибывающей экспедиции.</p>
            <div className={styles.milestone}>
              <span>Ретрансляторы</span>
              <strong>
                {relays} <small>/ 3</small>
              </strong>
            </div>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-label="Ретрансляторы"
              aria-valuenow={relays}
              aria-valuemin={0}
              aria-valuemax={3}
            >
              <span style={{ width: `${(relays / 3) * 100}%` }} />
            </div>
            <div className={styles.conditions}>
              <span className={game.stock.supplies >= 8 ? styles.met : ''}>◦ Снабжение ≥ 8</span>
              <span className={game.integrity >= 50 ? styles.met : ''}>◦ Целостность ≥ 50%</span>
            </div>
          </section>
          <section className={styles.sector} aria-labelledby="selected-sector">
            <div className={styles.sectorHeading}>
              <div>
                <span className={styles.eyebrow}>ВЫБРАННЫЙ СЕКТОР</span>
                <h2 id="selected-sector">{SITES[selected].name}</h2>
              </div>
              <span className={styles.sectorNumber}>0{selected + 1}</span>
            </div>
            {current ? (
              <div className={styles.installed}>
                <span aria-hidden="true">{symbols[current]}</span>
                <h3>{BUILDINGS[current].name}</h3>
                <p>{BUILDINGS[current].description}</p>
                <small>ОБЪЕКТ ВВЕДЁН В СТРОЙ</small>
              </div>
            ) : (
              <div className={styles.buildOptions}>
                {options.map((building) => {
                  const action: Action = { type: 'build', site: selected, building };
                  const error = reason(action);
                  return (
                    <div key={building} className={styles.buildCard}>
                      <h3>
                        <span aria-hidden="true">{symbols[building]}</span> {BUILDINGS[building].name}
                      </h3>
                      <p>{BUILDINGS[building].description}</p>
                      <div className={styles.cost}>
                        {(Object.entries(BUILDINGS[building].cost) as [Resource, number][]).map(
                          ([key, value]) => (
                            <span key={key} className={game.stock[key] < value ? styles.warning : ''}>
                              {value} {resourceUnits[key]}
                            </span>
                          ),
                        )}
                      </div>
                      <button
                        className={styles.buildButton}
                        type="button"
                        disabled={!!error}
                        onClick={() => command(action)}
                      >
                        Построить <span>1 команда ↗</span>
                      </button>
                      {error && <small className={styles.disabledReason}>{error}</small>}
                    </div>
                  );
                })}
              </div>
            )}
            {!current && (
              <p className={styles.buildHint}>
                Постройка занимает сектор до конца миссии. Демонтажа пока нет.
              </p>
            )}
          </section>
        </aside>
      </div>
      <section className={styles.turnBar} aria-label="Управление циклом">
        <div className={styles.commandCount}>
          <span className={styles.eyebrow}>КОМАНДЫ</span>
          <strong>
            {game.actions}
            <small> / 2</small>
          </strong>
          <span>на текущий цикл</span>
        </div>
        <div className={styles.integrity}>
          <span>
            Целостность колонии <strong>{game.integrity}%</strong>
          </span>
          <meter
            min={0}
            max={100}
            low={50}
            optimum={100}
            value={game.integrity}
            aria-label="Целостность колонии"
          />
          <button
            type="button"
            disabled={!!reason({ type: 'repair' })}
            title={reason({ type: 'repair' }) ?? 'Восстановить 20 целостности'}
            onClick={() => command({ type: 'repair' })}
          >
            Ремонт +20 · 15 кр. / 5 сплавов · 1 команда
          </button>
        </div>
        <button
          className={styles.advanceButton}
          type="button"
          disabled={!!reason({ type: 'advance' })}
          onClick={() => command({ type: 'advance' })}
        >
          Завершить цикл <span>→</span>
          <small>
            {game.actions ? `Неиспользованных команд: ${game.actions}` : 'Производство · снабжение · событие'}
          </small>
        </button>
      </section>
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {outcome !== 'playing' && (
        <section className={`${styles.result} ${outcome === 'won' ? styles.victory : ''}`} role="status">
          <span className={styles.eyebrow}>МИССИЯ ЗАВЕРШЕНА</span>
          <h2>{outcome === 'won' ? 'Кольцо на связи.' : 'Экспедиция не дождалась.'}</h2>
          <p>
            {outcome === 'won'
              ? 'Три маяка работают. Коридор готов, а у колонии есть запас для встречи новых пилотов.'
              : game.integrity <= 0
                ? 'Критические повреждения колонии. Поддерживайте снабжение и используйте ремонтные дроны.'
                : 'Время вышло. Попробуйте раньше развернуть добычу и заранее заказать снабжение.'}
          </p>
          <button type="button" onClick={restart}>
            Новая экспедиция ↗
          </button>
        </section>
      )}
      <div className={styles.bottomGrid}>
        <section className={styles.support}>
          <span className={styles.eyebrow}>ГРУЗОВАЯ ЛИНИЯ / PIONEER</span>
          <h2>Запросить конвой</h2>
          <p>Груз прибывает сразу. Каждый рейс: 20 кредитов и 1 команда.</p>
          <div className={styles.convoys}>
            {(['alloy', 'supplies'] as const).map((cargo) => {
              const action: Action = { type: 'convoy', cargo };
              const error = reason(action);
              return (
                <div key={cargo}>
                  <button type="button" disabled={!!error} onClick={() => command(action)}>
                    +{cargo === 'alloy' ? 18 : 20} {resourceUnits[cargo]} <span>↗</span>
                  </button>
                  {error && <small>{error}</small>}
                </div>
              );
            })}
          </div>
          <div className={styles.forecast}>
            <span>ПРОГНОЗ НА КОНЕЦ ЦИКЛА</span>
            <h3>{forecast.title}</h3>
            <p>{forecast.description}</p>
          </div>
        </section>
        <section className={styles.journal}>
          <span className={styles.eyebrow}>БОРТОВОЙ ЖУРНАЛ</span>
          <h2>Хроника колонии</h2>
          <ol aria-label="Бортовой журнал">
            {game.journal.slice(0, 5).map((entry, i) => (
              <li key={`${game.journal.length}-${i}`}>
                <span>{String(entry.cycle).padStart(2, '0')}</span>
                <p>{entry.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <details className={styles.rules}>
        <summary>Как играть · правила миссии</summary>
        <div>
          <p>
            <strong>Цель:</strong> до конца 12-го цикла постройте три ретранслятора в секторах «Маяк»,
            сохраните минимум 8 снабжения и 50% целостности.
          </p>
          <p>
            В каждом цикле — две команды. Постройка, конвой или ремонт расходуют одну. Выберите узел на схеме;
            в промышленных секторах доступны энергия, добыча и гидропоника. Демонтажа пока нет — планируйте
            три промышленные площадки заранее.
          </p>
          <p>
            База даёт 4 энергии; её резерв не накапливается. Постройка с дефицитом энергии невозможна.
            Производство ресурсов и обслуживание происходят только по кнопке «Завершить цикл»;
            неиспользованные команды сгорают.
          </p>
          <p>
            База каждый цикл даёт 12 кредитов, 2 сплава, 2 снабжения и расходует 4 снабжения. Каждый маяк
            расходует ещё 1. За каждую недостающую единицу снабжения колония теряет 4 целостности. Событие из
            прогноза применяется в конце цикла.
          </p>
          <p>
            <strong>Совет:</strong> начните с солнечного массива и добывающего комплекса. Проверяйте резерв
            энергии перед постройкой маяков и запас снабжения перед завершением цикла.
          </p>
        </div>
      </details>
      <footer className={styles.footer}>
        <div>
          <strong>
            {online
              ? online.mode === 'ranked'
                ? 'Рейтинговая экспедиция · без бонусов'
                : 'Кампания · улучшения активны'
              : 'Локальная одиночная миссия · тренировка без наград'}
          </strong>
          <span role="status">
            {online
              ? online.busy
                ? 'Сервер подтверждает команду…'
                : 'Прогресс сохранён в аккаунте проекта'
              : saveStatus}
          </span>
          <span>Никакой связи с реальными ресурсами и Helper.</span>
        </div>
        <button type="button" onClick={restart} disabled={!ready}>
          Начать заново
        </button>
      </footer>
    </section>
  );
}
