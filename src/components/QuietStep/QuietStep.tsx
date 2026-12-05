'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  MAX_ACTIONS,
  SAVE_KEY,
  missions,
  newCampaign,
  recordWin,
  replay,
  restore,
  startRun,
  step,
  unlocked,
} from '@/lib/quiet-step/engine';
import type { Action, Campaign, Dir, Pos } from '@/lib/quiet-step/engine';
import Board from './Board';
import StationEmblem from './StationEmblem';
import s from './QuietStep.module.css';

type Confirm = { type: 'restart' } | { type: 'switch'; index: number };
const helpCards = [
  {
    icon: '01',
    title: 'Сначала посмотрите',
    text: 'Красные клетки — текущий обзор. Пунктирные янтарные клетки и силуэты «+1» показывают следующий ход охраны. Камеры поворачиваются по часовой стрелке каждый ход.',
  },
  {
    icon: '02',
    title: 'Один шаг — один ход',
    text: 'После вашего шага, ожидания, взаимодействия или гаджета действует охрана. Стены закрывают обзор. Войти в занятую охранником клетку нельзя — даже в дыму.',
  },
  {
    icon: '03',
    title: 'Найдите путь к цели',
    text: 'Наступите на клетку пропуска. Подойдите к цели на соседнюю клетку и нажмите «Взаимодействовать». С добычей вернитесь на зелёный выход. Терминал навсегда отключает камеры.',
  },
  {
    icon: '04',
    title: 'Не всё решает маршрут',
    text: 'Дым скрывает вас на своей и четырёх соседних клетках 3 хода, включая бросок. Приманка летит на видимую клетку до 4 шагов и отвлекает патрули в радиусе 6 клеток на 3 хода. Ход можно отменить.',
  },
];
const stationDetails = [
  {
    kind: 'coriolis' as const,
    system: 'КОЛОНИЯ',
    deck: 'ГРУЗОВАЯ ПАЛУБА 07',
  },
  {
    kind: 'ocellus' as const,
    system: 'КОЛОНИЯ',
    deck: 'ИНФОРМАЦИОННОЕ ЯДРО 12',
  },
  { kind: 'orbis' as const, system: 'КОЛОНИЯ', deck: 'ЖИЛОЕ КОЛЬЦО 03' },
];
const rank = (turns: number, par: number) =>
  turns <= par ? 'Призрак' : turns <= par + 16 ? 'Профессионал' : 'Исполнитель';

export default function QuietStep() {
  const [campaign, setCampaign] = useState<Campaign>(newCampaign);
  const [ready, setReady] = useState(false);
  const [entered, setEntered] = useState(false);
  const [saveText, setSaveText] = useState('Загружаем операцию…');
  const [storageWarning, setStorageWarning] = useState('');
  const [canSave, setCanSave] = useState(true);
  const [aiming, setAiming] = useState(false);
  const [projection, setProjection] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [help, setHelp] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const modal = useRef<HTMLElement>(null);
  const priorFocus = useRef<HTMLElement | null>(null);
  const mission = missions.find((m) => m.id === campaign.missionId)!;
  const missionIndex = missions.indexOf(mission);
  const station = stationDetails[missionIndex];
  const run = useMemo(() => replay(mission, campaign.actions).run, [mission, campaign.actions]);
  const completed = Object.keys(campaign.completions).length;
  const modalOpen = help || !!confirm;

  useEffect(() => {
    try {
      const result = restore(localStorage.getItem(SAVE_KEY));
      setCampaign(result.campaign);
      if (result.campaign.actions.length > 0) setEntered(true);
      if (result.invalid) {
        setCanSave(false);
        setStorageWarning(
          'Сохранение повреждено или имеет другую версию. Оно не перезаписано. Чтобы заменить его, подтвердите перезапуск операции.',
        );
        setSaveText('Исходное сохранение защищено');
      }
    } catch {
      setCanSave(false);
      setStorageWarning(
        'Хранилище недоступно. Играть можно, но прогресс останется только до закрытия страницы.',
      );
      setSaveText('Только в памяти');
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || !canSave) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(campaign));
      setSaveText('Прогресс сохранён в браузере');
      setStorageWarning('');
    } catch {
      setStorageWarning(
        'Не удалось записать сохранение. Не закрывайте страницу: прогресс пока только в памяти.',
      );
      setSaveText('Ошибка сохранения');
    }
  }, [campaign, canSave, ready]);
  useEffect(() => {
    if (!ready) return;
    const focus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    const background = new Map<HTMLElement, boolean>();
    const isolate = () => {
      for (const el of Array.from(document.body.children)) {
        if (!(el instanceof HTMLElement) || el === shell.current || el.contains(shell.current))
          continue;
        if (!background.has(el)) background.set(el, el.inert);
        el.inert = true;
      }
    };
    document.body.style.overflow = 'hidden';
    isolate();
    const observer = new MutationObserver(isolate);
    observer.observe(document.body, { childList: true });
    shell.current?.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      document.body.style.overflow = overflow;
      for (const [el, inert] of background) el.inert = inert;
      if (focus?.isConnected) focus.focus({ preventScroll: true });
    };
  }, [ready]);
  useEffect(() => {
    if (!modalOpen) return;
    priorFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modal.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      if (priorFocus.current?.isConnected) priorFocus.current.focus({ preventScroll: true });
    };
  }, [modalOpen]);
  useEffect(() => {
    if (entered) shell.current?.scrollTo({ top: 0 });
  }, [entered, campaign.missionId, run.status]);

  useEffect(() => {
    if (aiming && window.matchMedia('(max-width: 800px)').matches) {
      boardRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
  }, [aiming]);

  const act = useCallback(
    (action: Action) => {
      if (modalOpen || !entered || !ready || (aiming && action.type !== 'distract')) return;
      if (campaign.actions.length >= MAX_ACTIONS) {
        setFeedback('Журнал заполнен (512 ходов). Отмените ход или перезапустите операцию.');
        return;
      }
      const result = step(mission, run, action);
      setFeedback(result.accepted ? '' : result.message);
      if (!result.accepted) return;
      setCampaign(recordWin({ ...campaign, actions: [...campaign.actions, action] }));
      setAiming(false);
    },
    [campaign, run, mission, modalOpen, entered, ready, aiming],
  );
  const undo = useCallback(() => {
    if (campaign.actions.length === 0) return;
    setCampaign({ ...campaign, actions: campaign.actions.slice(0, -1) });
    setAiming(false);
    setFeedback('Последний ход отменён.');
  }, [campaign]);
  useEffect(() => {
    if (!ready || !entered || modalOpen) return;
    const keydown = (event: KeyboardEvent) => {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.repeat ||
        (event.target instanceof HTMLElement &&
          (event.target.matches('input,textarea,select') || event.target.isContentEditable))
      )
        return;
      const dirs: Record<string, Dir> = {
        ArrowUp: 'up',
        KeyW: 'up',
        ArrowRight: 'right',
        KeyD: 'right',
        ArrowDown: 'down',
        KeyS: 'down',
        ArrowLeft: 'left',
        KeyA: 'left',
      };
      if (event.code in dirs) {
        event.preventDefault();
        act({ type: 'move', dir: dirs[event.code] });
      } else if (event.code === 'KeyQ') {
        event.preventDefault();
        act({ type: 'wait' });
      } else if (event.code === 'KeyE') {
        event.preventDefault();
        act({ type: 'interact' });
      } else if (event.code === 'KeyF') {
        event.preventDefault();
        act({ type: 'smoke' });
      } else if (event.code === 'KeyG' && run.status === 'playing' && run.noiseCharges > 0) {
        event.preventDefault();
        setAiming((value) => !value);
      } else if (event.code === 'KeyZ') {
        event.preventDefault();
        undo();
      } else if (event.key === 'Escape') setAiming(false);
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [act, undo, ready, entered, modalOpen, run.status, run.noiseCharges]);
  const chooseMission = (index: number) => {
    if (!unlocked(campaign, index)) return;
    if (index === missionIndex) return;
    if (campaign.actions.length && run.status === 'playing') {
      setConfirm({ type: 'switch', index });
      return;
    }
    setCampaign({ ...campaign, missionId: missions[index].id, actions: [] });
    setAiming(false);
    setFeedback('');
  };
  const begin = () => {
    setEntered(true);
    if (!campaign.tutorialRead) setHelp(true);
  };
  const onTarget = (target: Pos) => {
    if (aiming) act({ type: 'distract', target });
  };
  const closeModal = () => {
    if (help) setCampaign({ ...campaign, tutorialRead: true });
    setHelp(false);
    setConfirm(null);
  };

  const content = (
    <div ref={shell} className={s.shell} tabIndex={-1} lang="ru" aria-label="Игра Тихий ход">
      <header className={s.topbar}>
        <Link className={s.back} href="/mini-games" prefetch={false}>
          ← <span>Мини-игры</span>
        </Link>
        <div className={s.brand}>
          <span className={s.logo} aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <path
                d="m4 12 9 5 7-10 7 10 9-5-8 16-8 6-8-6Z"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path
                d="m13 17 7 9 7-9M9 21l11 11 11-11m-11-9v12"
                stroke="currentColor"
                strokeWidth="1.3"
              />
            </svg>
          </span>
          <span>
            ТИХИЙ ХОД<small>ОРБИТАЛЬНЫЕ КОНТРАКТЫ / СКРЫТЫЙ КАНАЛ</small>
          </span>
        </div>
        <button className={s.helpButton} onClick={() => setHelp(true)}>
          Как играть <span>?</span>
        </button>
      </header>
      {!ready ? (
        <main className={s.loading}>Синхронизация тактического интерфейса…</main>
      ) : !entered ? (
        <main className={s.landing}>
          <div className={s.orbitBackdrop} aria-hidden="true">
            <div />
            <span>COLONIA // DEEP SPACE NETWORK</span>
          </div>
          <div className={s.heroCopy}>
            <p className={s.eyebrow}>
              <i /> ПЕШЕЕ ПРОНИКНОВЕНИЕ / СЕКТОР КОЛОНИЯ
            </p>
            <h1>
              Тихий ход.
              <br />
              <em>Чистый выход.</em>
            </h1>
            <p className={s.heroText}>
              Командир, для этого контракта корабль не понадобится.
              <br />
              Проникните на закрытую палубу орбитальной станции.
              <br />
              Заберите груз. Вернитесь к шлюзу без тревоги.
            </p>
            <button className={s.primary} onClick={begin}>
              {campaign.actions.length ? 'Продолжить операцию' : 'Принять первый заказ'}{' '}
              <span>↗</span>
            </button>
            <div className={s.heroFacts}>
              <span>
                <b>03</b>операции
              </span>
              <span>
                <b>∞</b>времени на ход
              </span>
              <span>
                <b>0</b>случайностей
              </span>
            </div>
          </div>
          <div className={s.heroPlan}>
            <div className={s.planTop}>
              <span>СОЕДИНЕНИЕ / КОРИОЛИС «КОНТУР»</span>
              <i>LINK OK</i>
            </div>
            <div className={s.stationTelemetry}>
              <StationEmblem />
              <div>
                <span>ОБЪЕКТ СИНХРОНИЗИРОВАН</span>
                <b>КОРИОЛИС «КОНТУР»</b>
                <small>КОЛОНИЯ / ГРУЗОВАЯ ПАЛУБА 07</small>
              </div>
              <span className={s.telemetryBars} aria-hidden="true">
                ▂▃▅▆▇
              </span>
            </div>
            <div className={s.heroBoard}>
              <Board
                mission={missions[0]}
                run={startRun(missions[0])}
                aiming={false}
                projection={false}
                onTarget={() => {}}
              />
            </div>
            <div className={s.planBottom}>
              <span>
                <i /> ТАКТИЧЕСКАЯ ГОЛОПРОЕКЦИЯ / ШЛЮЗ ДОСТУПЕН
              </span>
              <span>01 / 03</span>
            </div>
            <div className={s.annotation}>
              <span>CMDR / ПРИОРИТЕТНЫЙ КОНТРАКТ</span>
              Обойти сканеры.
              <br />
              <b>Не оставлять следов.</b>
            </div>
          </div>
          <div className={s.heroStrip}>
            <article>
              <span>01 / НАБЛЮДАЙТЕ</span>
              <p>
                Каждый патруль предсказуем.
                <br />
                Переборки перекрывают обзор.
              </p>
            </article>
            <article>
              <span>02 / ИМПРОВИЗИРУЙТЕ</span>
              <p>
                Дым, приманки и терминалы.
                <br />
                Грубая сила не понадобится.
              </p>
            </article>
            <article>
              <span>03 / ИСЧЕЗАЙТЕ</span>
              <p>
                Пропуск. Груз. Шлюз.
                <br />
                Лучшая работа — незаметная.
              </p>
            </article>
          </div>
        </main>
      ) : (
        <main className={s.game}>
          <section className={s.missionHeader}>
            <div>
              <p className={s.eyebrow}>
                ОПЕРАЦИЯ {mission.number} <span>/</span> {mission.place}
              </p>
              <h1>{mission.title}</h1>
            </div>
            <div className={s.turnCounter}>
              <span>ТЕКУЩИЙ ХОД</span>
              <b aria-label="Номер хода">{String(run.turn).padStart(2, '0')}</b>
              <small>Вы решаете, когда двигаться</small>
            </div>
          </section>
          <nav className={s.operations} aria-label="Операции">
            {missions.map((m, index) => (
              <button
                key={m.id}
                disabled={!unlocked(campaign, index)}
                aria-current={mission.id === m.id ? 'step' : undefined}
                onClick={() => chooseMission(index)}
              >
                <span>{campaign.completions[m.id] ? '✓' : m.number}</span>
                <b>{m.title}</b>
                <small>
                  {!unlocked(campaign, index)
                    ? 'ЗАКРЫТО'
                    : campaign.completions[m.id]
                      ? `${campaign.completions[m.id].length} ХОДОВ`
                      : 'ЗАКАЗ ДОСТУПЕН'}
                </small>
              </button>
            ))}
          </nav>
          <div className={s.workspace}>
            <section className={s.mapPanel} aria-label="Тактическая карта">
              <div className={s.mapHeading}>
                <span>
                  ГОЛОСХЕМА ПАЛУБЫ{' '}
                  <b>
                    {mission.grid[0].length} × {mission.grid.length}
                  </b>
                </span>
                <label>
                  <input
                    type="checkbox"
                    checked={projection}
                    onChange={(e) => setProjection(e.target.checked)}
                  />{' '}
                  Следующий ход охраны
                </label>
              </div>
              <div className={s.deckReadout}>
                <span>{station.deck}</span>
                <span>СЛОЙ: ОБЗОР / МАРШРУТЫ</span>
                <span>TACTICAL / {mission.number}</span>
              </div>
              <div ref={boardRef} className={`${s.board} ${aiming ? s.aiming : ''}`}>
                <Board
                  mission={mission}
                  run={run}
                  aiming={aiming && run.status === 'playing'}
                  projection={projection}
                  onTarget={onTarget}
                />
              </div>
              <div className={s.legend}>
                <span>
                  <i className={s.playerDot} />
                  Вы
                </span>
                <span>
                  <i className={s.guardDot} />
                  Патруль
                </span>
                <span>
                  <i className={s.sightDot} />
                  Обзор сейчас
                </span>
                <span>
                  <i className={s.futureDot} />
                  Обзор +1
                </span>
                <span>
                  <i className={s.targetDot} />
                  Цель
                </span>
              </div>
              <p
                className={`${s.message} ${run.status === 'caught' ? s.dangerMessage : ''}`}
                role="status"
              >
                {aiming
                  ? 'Выберите подсвеченную клетку на плане. Бросок стоит один ход. Escape — отмена.'
                  : feedback || run.message}
              </p>
              {run.status !== 'playing' && (
                <div className={`${s.outcome} ${run.status === 'won' ? s.success : ''}`}>
                  <span className={s.eyebrow}>
                    {run.status === 'won' ? 'ОПЕРАЦИЯ ЗАВЕРШЕНА' : 'ПЛАН ТРЕБУЕТ ПОПРАВКИ'}
                  </span>
                  <h2>{run.status === 'won' ? 'Ни одного лишнего следа.' : 'Вас заметили.'}</h2>
                  <p>
                    {run.status === 'won'
                      ? `${mission.target} возвращён. ${run.turn} ходов · Ранг: ${rank(run.turn, mission.par)}.`
                      : 'Одна ошибка — не конец истории. Отмените ход и попробуйте другой маршрут.'}
                  </p>
                  <div className={s.outcomeActions}>
                    {run.status === 'caught' ? (
                      <button className={s.primary} onClick={undo}>
                        Отменить ход ↶
                      </button>
                    ) : missionIndex < missions.length - 1 ? (
                      <button className={s.primary} onClick={() => chooseMission(missionIndex + 1)}>
                        Следующая операция →
                      </button>
                    ) : (
                      <Link className={s.primary} href="/mini-games" prefetch={false}>
                        Кампания пройдена · Мини-игры ↗
                      </Link>
                    )}
                    <button
                      className={s.textButton}
                      onClick={() => setConfirm({ type: 'restart' })}
                    >
                      Повторить операцию
                    </button>
                  </div>
                </div>
              )}
              <div className={s.controls}>
                <div className={s.dpad} aria-label="Управление движением">
                  <button
                    disabled={run.status !== 'playing' || aiming}
                    aria-label="Шаг вверх"
                    onClick={() => act({ type: 'move', dir: 'up' })}
                  >
                    ↑
                  </button>
                  <button
                    disabled={run.status !== 'playing' || aiming}
                    aria-label="Шаг влево"
                    onClick={() => act({ type: 'move', dir: 'left' })}
                  >
                    ←
                  </button>
                  <button
                    disabled={run.status !== 'playing' || aiming}
                    aria-label="Шаг вниз"
                    onClick={() => act({ type: 'move', dir: 'down' })}
                  >
                    ↓
                  </button>
                  <button
                    disabled={run.status !== 'playing' || aiming}
                    aria-label="Шаг вправо"
                    onClick={() => act({ type: 'move', dir: 'right' })}
                  >
                    →
                  </button>
                </div>
                <div className={s.mainActions}>
                  <button
                    className={s.interact}
                    disabled={run.status !== 'playing' || aiming}
                    onClick={() => act({ type: 'interact' })}
                  >
                    <span>Взаимодействовать</span>
                    <kbd>E</kbd>
                  </button>
                  <button
                    disabled={run.status !== 'playing' || aiming}
                    onClick={() => act({ type: 'wait' })}
                  >
                    Выждать ход <kbd>Q</kbd>
                  </button>
                </div>
                <button className={s.undo} disabled={campaign.actions.length === 0} onClick={undo}>
                  ↶ <span>Отменить</span>
                  <kbd>Z</kbd>
                </button>
              </div>
              <div className={s.mobileGadgets} aria-label="Снаряжение у карты">
                <button
                  disabled={run.status !== 'playing' || run.smokeCharges === 0 || aiming}
                  onClick={() => act({ type: 'smoke' })}
                >
                  ≋ Дымовая капсула <b>{run.smokeCharges}/2</b>
                </button>
                <button
                  aria-pressed={aiming}
                  disabled={run.status !== 'playing' || run.noiseCharges === 0}
                  onClick={() => setAiming(!aiming)}
                >
                  ⌁ {aiming ? 'Отменить бросок' : 'Шумовая приманка'} <b>{run.noiseCharges}/2</b>
                </button>
              </div>
              <p className={s.keyboardHint}>
                Стрелки / WASD — движение · E — действие · Q — ждать · F — дым · G — приманка · Z —
                отмена
              </p>
            </section>
            <aside className={s.intel} aria-label="План и снаряжение">
              <section className={s.brief}>
                <p className={s.eyebrow}>ДАННЫЕ КОНТРАКТА / ЗАШИФРОВАНО</p>
                <div className={s.stationCard}>
                  <StationEmblem kind={station.kind} />
                  <div>
                    <span>
                      {station.system} / ОБЪЕКТ {mission.number}
                    </span>
                    <h2>{mission.place}</h2>
                    <small>{station.deck}</small>
                  </div>
                </div>
                <p>{mission.brief}</p>
                <ol className={s.objectives}>
                  <li className={run.key ? s.done : ''}>
                    <span>{run.key ? '✓' : '01'}</span>
                    <div>
                      <b>Найти пропуск</b>
                      <small>Подобрать, наступив на клетку</small>
                    </div>
                  </li>
                  <li className={run.loot ? s.done : ''}>
                    <span>{run.loot ? '✓' : '02'}</span>
                    <div>
                      <b>Забрать {mission.target.toLowerCase()}</b>
                      <small>Взаимодействовать с соседней клетки</small>
                    </div>
                  </li>
                  <li className={run.status === 'won' ? s.done : ''}>
                    <span>{run.status === 'won' ? '✓' : '03'}</span>
                    <div>
                      <b>Добраться до выхода</b>
                      <small>Вернуться на точку входа</small>
                    </div>
                  </li>
                </ol>
              </section>
              <section className={s.equipment}>
                <p className={s.eyebrow}>СНАРЯЖЕНИЕ СКАФАНДРА</p>
                <button
                  disabled={run.status !== 'playing' || run.smokeCharges === 0 || aiming}
                  onClick={() => act({ type: 'smoke' })}
                >
                  <span className={s.gadgetIcon}>≋</span>
                  <span>
                    <b>
                      Дымовая капсула <kbd>F</kbd>
                    </b>
                    <small>Укрытие на 3 хода</small>
                  </span>
                  <strong>
                    {run.smokeCharges}
                    <small>/ 2</small>
                  </strong>
                </button>
                <button
                  aria-pressed={aiming}
                  disabled={run.status !== 'playing' || run.noiseCharges === 0}
                  onClick={() => setAiming(!aiming)}
                >
                  <span className={s.gadgetIcon}>⌁</span>
                  <span>
                    <b>
                      {aiming ? 'Отменить бросок' : 'Шумовая приманка'} <kbd>G</kbd>
                    </b>
                    <small>Выберите клетку на карте</small>
                  </span>
                  <strong>
                    {run.noiseCharges}
                    <small>/ 2</small>
                  </strong>
                </button>
                <div className={s.securityState}>
                  <span>
                    <i className={run.camerasOff ? s.offDot : s.onDot} />
                    Камеры {run.camerasOff ? 'отключены' : 'активны'}
                  </span>
                  <span>
                    {mission.guards.length} {mission.guards.length === 1 ? 'патруль' : 'патруля'}
                  </span>
                </div>
                {run.smoke && (
                  <p className={s.effect}>
                    Дым: ещё {run.smoke.ttl} {run.smoke.ttl === 1 ? 'ход' : 'хода'} защиты
                  </p>
                )}
                {run.noise && (
                  <p className={s.effect}>
                    Приманка: ещё {run.noise.ttl} {run.noise.ttl === 1 ? 'ход' : 'хода'}
                  </p>
                )}
              </section>
              <section className={s.record}>
                <span className={s.eyebrow}>ЧИСТАЯ РАБОТА</span>
                <div>
                  <b>{campaign.completions[mission.id]?.length ?? '—'}</b>
                  <span>
                    лучший результат
                    <br />
                    <small>Ранг «Призрак»: до {mission.par} ходов</small>
                  </span>
                </div>
                <p>
                  Без спешки. Можно отменять ходы и искать лучший маршрут. Пройдено операций:{' '}
                  {completed}/3.
                </p>
              </section>
            </aside>
          </div>
        </main>
      )}
      {storageWarning && (
        <p className={s.storageWarning} role="alert">
          {storageWarning}
        </p>
      )}
      <footer className={s.footer}>
        <span>
          <i /> {saveText}
        </span>
        <button onClick={() => setConfirm({ type: 'restart' })}>Перезапустить операцию</button>
        <span>НЕОФИЦИАЛЬНАЯ МИНИ-ИГРА / В ДУХЕ ELITE DANGEROUS</span>
      </footer>
      {modalOpen && (
        <div
          className={s.modalBackdrop}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              closeModal();
            }
            if (event.key === 'Tab') {
              const buttons =
                modal.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
              if (!buttons?.length) return;
              if (event.shiftKey && document.activeElement === buttons[0]) {
                event.preventDefault();
                buttons[buttons.length - 1].focus();
              } else if (
                !event.shiftKey &&
                document.activeElement === buttons[buttons.length - 1]
              ) {
                event.preventDefault();
                buttons[0].focus();
              }
            }
          }}
        >
          <section
            ref={modal}
            className={s.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="quiet-modal-title"
            aria-describedby={help ? undefined : 'quiet-modal-description'}
          >
            {help ? (
              <>
                <p className={s.eyebrow}>ВВОДНЫЙ ИНСТРУКТАЖ</p>
                <h2 id="quiet-modal-title">Тишина — тоже тактика.</h2>
                <p className={s.modalIntro}>
                  Никто не двигается, пока вы думаете. Вы видите весь план и знаете следующий шаг
                  охраны.
                </p>
                <div className={s.helpCards}>
                  {helpCards.map((card) => (
                    <article key={card.icon}>
                      <span>{card.icon}</span>
                      <h3>{card.title}</h3>
                      <p>{card.text}</p>
                    </article>
                  ))}
                </div>
                <button className={s.primary} onClick={closeModal}>
                  Понятно, начинаем →
                </button>
              </>
            ) : (
              <>
                <p className={s.eyebrow}>ПЕРЕСМОТР ПЛАНА</p>
                <h2 id="quiet-modal-title">
                  {confirm?.type === 'switch' ? 'Сменить операцию?' : 'Начать операцию заново?'}
                </h2>
                <p id="quiet-modal-description" className={s.modalIntro}>
                  Текущие ходы будут сброшены. Пройденные операции и лучшие результаты сохранятся.
                  {!canSave && ' Нечитаемое сохранение будет заменено новым.'}
                </p>
                <div className={s.outcomeActions}>
                  <button className={s.primary} onClick={closeModal}>
                    Продолжить игру
                  </button>
                  <button
                    className={s.textButton}
                    onClick={() => {
                      setCampaign({
                        ...campaign,
                        missionId:
                          confirm?.type === 'switch'
                            ? missions[confirm.index].id
                            : campaign.missionId,
                        actions: [],
                      });
                      setCanSave(true);
                      setAiming(false);
                      setFeedback('');
                      setEntered(true);
                      setConfirm(null);
                    }}
                  >
                    Подтвердить сброс ходов
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
  return ready ? createPortal(content, document.body) : content;
}
