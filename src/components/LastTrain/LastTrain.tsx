'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  SAVE_KEY,
  rooms,
  suspects,
  deductions,
  theories,
  allClues,
  newGame,
  restore,
  evidence,
  inspect,
  interview,
  connect,
  accuse,
} from '@/lib/last-train/case';
import type { GameState } from '@/lib/last-train/case';
import s from './LastTrain.module.css';

type Tab = 'inspect' | 'people' | 'board' | 'verdict';
const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: 'inspect', label: 'Осмотр', icon: '⊕' },
  { id: 'people', label: 'Пассажиры', icon: '♙' },
  { id: 'board', label: 'Доска связей', icon: '⌘' },
  { id: 'verdict', label: 'Обвинение', icon: '⚖' },
];

export default function LastTrain() {
  const [state, setState] = useState<GameState>(newGame);
  const [ready, setReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState('Загрузка дела…');
  const [canSave, setCanSave] = useState(true);
  const [tab, setTab] = useState<Tab>('inspect');
  const [activeEvidence, setActiveEvidence] = useState<string | null>(null);
  const [personId, setPersonId] = useState('kramer');
  const [deductionId, setDeductionId] = useState('lie');
  const [pair, setPair] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const [hint, setHint] = useState(false);
  const [accused, setAccused] = useState('');
  const [theory, setTheory] = useState('');
  const [proof, setProof] = useState<string[]>([]);
  const [resetConfirm, setResetConfirm] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const resetTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      const saved = restore(localStorage.getItem(SAVE_KEY));
      setState(saved.state);
      if (saved.invalid) {
        setCanSave(false);
        setSaveStatus(
          'Сохранение не удалось прочитать. Оно не перезаписано. Для новой игры нажмите «Начать заново».',
        );
      }
    } catch {
      setCanSave(false);
      setSaveStatus(
        'Хранилище браузера недоступно. Прогресс останется только до закрытия страницы.',
      );
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || !canSave) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      setSaveStatus('Сохранено в этом браузере');
    } catch {
      setSaveStatus('Не удалось сохранить. Не закрывайте страницу: прогресс пока только в памяти.');
    }
  }, [state, ready, canSave]);

  useEffect(() => {
    if (!ready) return;
    const priorFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    const background = new Map<HTMLElement, boolean>();
    const isolateBackground = () => {
      for (const el of Array.from(document.body.children)) {
        if (!(el instanceof HTMLElement) || el === shell.current || el.contains(shell.current))
          continue;
        if (!background.has(el)) background.set(el, el.inert);
        el.inert = true;
      }
    };
    document.body.style.overflow = 'hidden';
    isolateBackground();
    // Navigation announcers and site portals can mount after the game.
    const observer = new MutationObserver(isolateBackground);
    observer.observe(document.body, { childList: true });
    shell.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      observer.disconnect();
      for (const [el, inert] of background) el.inert = inert;
      if (priorFocus?.isConnected) priorFocus.focus({ preventScroll: true });
    };
  }, [ready]);

  useEffect(() => {
    if (resetConfirm) cancelButton.current?.focus();
  }, [resetConfirm]);

  const room = rooms.find((r) => r.id === state.room)!;
  const person = suspects.find((p) => p.id === personId)!;
  const deduction = deductions.find((d) => d.id === deductionId)!;
  const collected = evidence(state);
  const selected = collected.find((e) => e.id === activeEvidence);
  const toggle = (list: string[], id: string, max: number) =>
    list.includes(id) ? list.filter((key) => key !== id) : list.length < max ? [...list, id] : list;
  const switchTab = (next: Tab) => {
    setTab(next);
    setFeedback('');
  };
  const closeReset = () => {
    setResetConfirm(false);
    resetTrigger.current?.focus();
  };

  const content = (
    <div
      ref={shell}
      tabIndex={-1}
      className={s.shell}
      lang="ru"
      aria-label="Детективная игра Последний рейс"
    >
      <header className={s.topbar}>
        <Link href="/mini-games" prefetch={false} className={s.back}>
          ← <span>Мини-игры</span>
        </Link>
        <div className={s.brand}>
          <span className={s.brandIcon} aria-hidden="true">
            ▥
          </span>
          <span>
            ПОСЛЕДНИЙ РЕЙС<small>ДЕТЕКТИВНОЕ БЮРО / ДЕЛО № 001</small>
          </span>
        </div>
        <span className={s.edition}>
          НОЧНОЙ ЭКСПРЕСС <b>1934</b>
        </span>
      </header>

      {!ready ? (
        <div className={s.loading}>Открываем дело…</div>
      ) : !state.started ? (
        <main className={s.landing}>
          <div className={s.heroArt} aria-hidden="true" />
          <div className={s.heroContent}>
            <div className={s.caseTag}>
              <span /> ИНТЕРАКТИВНЫЙ ДЕТЕКТИВ
            </div>
            <p className={s.heroOverline}>В ЭТОМ ПОЕЗДЕ У КАЖДОГО ЕСТЬ СЕКРЕТ</p>
            <h1>
              Последний
              <br />
              <em>рейс.</em>
            </h1>
            <p className={s.heroDescription}>
              00:17. Ночной экспресс идёт через горный перевал.
              <br />
              Пассажир седьмого купе исчез. Поезд не останавливался.
            </p>
            <p className={s.invitation}>
              Четыре вагона. Три подозреваемых.
              <br />
              Одна история, в которой что-то не сходится.
            </p>
            <button className={s.primary} onClick={() => setState({ ...state, started: true })}>
              Открыть дело <span aria-hidden="true">↗</span>
            </button>
            <div className={s.heroMeta}>
              <span>◷ 20–30 минут</span>
              <span>♙ Один игрок</span>
              <span>Без таймера</span>
            </div>
          </div>
          <div className={s.caseStrip}>
            <span>
              <b>01</b> Осмотрите поезд
            </span>
            <i />
            <span>
              <b>02</b> Сопоставьте факты
            </span>
            <i />
            <span>
              <b>03</b> Найдите виновного
            </span>
          </div>
          <footer className={s.landingFooter}>
            <span>ПЕРВОЕ ДЕЛО: «ИСЧЕЗНУВШИЙ ПАССАЖИР»</span>
            <span>Только ваши наблюдения. Никаких случайностей.</span>
          </footer>
        </main>
      ) : state.solved ? (
        <main className={s.ending}>
          <div className={s.seal} aria-hidden="true">
            ✓
          </div>
          <p className={s.eyebrow}>ДЕЛО № 001 / ЗАКРЫТО</p>
          <h1>
            Правда осталась
            <br />
            <em>на борту.</em>
          </h1>
          <p className={s.endingLead}>
            Вы доказали вину Виктора Крамера и нашли Льва Орлова живым.
          </p>
          <div className={s.resolution}>
            <h2>Что произошло этой ночью</h2>
            <p>
              Крамер подменял тормозные колодки и присваивал деньги. Орлов вёз акт в столицу, а
              журналистка Анна Белова собиралась его опубликовать. Чтобы забрать подлинник и
              заставить инженера молчать, Крамер взял «Сомнин» из аптечки, добавил его в чай и в
              00:05 принёс в купе.
            </p>
            <p>
              Уснувшего Орлова он перенёс в багажный отсек, запер мастер-ключом и потерял пуговицу.
              Но ложное алиби, журнал ключей и копия акта связали его с преступлением.
            </p>
            <p>
              Проводник открыл перегородку запасным ключом. Доктор Левин оказал Орлову помощь. На
              следующей станции Крамера передали полиции, а состав задержали для проверки тормозов.
              Анна сохранила копию — и история всё-таки вышла в печать.
            </p>
          </div>
          <div className={s.endingStats}>
            <span>
              <b>{state.clues.length}/12</b>улик найдено
            </span>
            <span>
              <b>{state.statements.length}/6</b>показаний получено
            </span>
            <span>
              <b>3/3</b>вывода доказано
            </span>
          </div>
          <Link href="/mini-games" prefetch={false} className={s.primary}>
            Вернуться к мини-играм ↗
          </Link>
        </main>
      ) : (
        <>
          <section className={s.caseHeader} aria-label="Текущее дело">
            <div>
              <p className={s.eyebrow}>
                ДЕЛО № 001 <span>•</span> НОЧНОЙ ЭКСПРЕСС
              </p>
              <h1>Исчезнувший пассажир</h1>
            </div>
            <div className={s.clock}>
              <b>00:17</b>
              <span>
                Время обнаружения
                <br />
                Поезд в движении
              </span>
            </div>
          </section>
          <div className={s.workspace}>
            <aside className={s.route} aria-label="План поезда">
              <div className={s.panelHeading}>
                <span>МАРШРУТ ОСМОТРА</span>
                <span aria-hidden="true">↟</span>
              </div>
              <div className={s.engine} aria-hidden="true">
                ▰ ━ НОЧНОЙ ЭКСПРЕСС
              </div>
              <div className={s.carriages}>
                {rooms.map((r) => {
                  const count = r.objects.filter((o) => state.clues.includes(o.id)).length;
                  return (
                    <button
                      key={r.id}
                      className={`${s.carriage} ${state.room === r.id ? s.currentCarriage : ''}`}
                      aria-pressed={state.room === r.id}
                      onClick={() => {
                        setState({ ...state, room: r.id });
                        switchTab('inspect');
                        setActiveEvidence(null);
                      }}
                    >
                      <span className={s.carNumber}>{r.number}</span>
                      <span>
                        <b>{r.name}</b>
                        <small>{r.subtitle}</small>
                      </span>
                      <span className={s.carCount}>{count}/3</span>
                    </button>
                  );
                })}
              </div>
              <div className={s.mission}>
                <span className={s.eyebrow}>ВАША ЗАДАЧА</span>
                <p>Найдите Льва Орлова и выясните, кто стоит за его исчезновением.</p>
                <span>Осматривайте предметы, задавайте вопросы и проверяйте версии.</span>
              </div>
              <div className={s.progress}>
                <span>
                  Прогресс дела <b>{state.clues.length + state.deductions.length}/15</b>
                </span>
                <div>
                  <i
                    style={{
                      width: `${((state.clues.length + state.deductions.length) / 15) * 100}%`,
                    }}
                  />
                </div>
                <small>12 улик · 3 вывода</small>
              </div>
            </aside>

            <main className={s.mainPanel}>
              <nav className={s.tabs} aria-label="Разделы расследования">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    aria-current={tab === t.id ? 'page' : undefined}
                    className={tab === t.id ? s.activeTab : ''}
                    onClick={() => switchTab(t.id)}
                  >
                    <span aria-hidden="true">{t.icon}</span>
                    {t.label}
                    {t.id === 'board' && <small>{state.deductions.length}/3</small>}
                  </button>
                ))}
              </nav>
              {tab === 'inspect' && (
                <section className={s.content} aria-labelledby="room-title">
                  <div className={s.sectionTop}>
                    <div>
                      <p className={s.eyebrow}>ВАГОН {room.number} / ОСМОТР МЕСТА</p>
                      <h2 id="room-title">{room.name}</h2>
                    </div>
                    <span className={s.pill}>
                      {room.objects.filter((o) => state.clues.includes(o.id)).length} из 3 улик
                    </span>
                  </div>
                  <div
                    className={`${s.scene} ${s[room.id]}`}
                    aria-label={`Интерактивная сцена: ${room.name}`}
                  >
                    <div className={s.sceneWindow}>
                      <i />
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className={s.sceneLight} />
                    <div className={s.sceneBench} />
                    <div className={s.sceneTable} />
                    <div className={s.sceneRug} />
                    <span className={s.sceneCaption}>
                      ЭКСПРЕСС «СЕВЕРНАЯ ЗВЕЗДА» / {room.number}
                    </span>
                    {room.objects.map((o) => (
                      <button
                        key={o.id}
                        className={`${s.hotspot} ${state.clues.includes(o.id) ? s.found : ''}`}
                        style={{ left: `${o.x}%`, top: `${o.y}%` }}
                        aria-label={`Осмотреть: ${o.label}`}
                        aria-pressed={activeEvidence === o.id}
                        onClick={() => {
                          setState(inspect(state, o.id));
                          setActiveEvidence(o.id);
                        }}
                      >
                        <span aria-hidden="true">{state.clues.includes(o.id) ? '✓' : '+'}</span>
                        <small>{o.label}</small>
                      </button>
                    ))}
                  </div>
                  <p className={s.roomDescription}>{room.description}</p>
                  <p className={s.sceneHint}>
                    ⊕ Нажимайте на отмеченные предметы, чтобы осмотреть их.
                  </p>
                  {selected && (
                    <article className={s.evidenceDetail} aria-live="polite">
                      <span className={s.eyebrow}>{selected.kind} / ДОБАВЛЕНО В БЛОКНОТ</span>
                      <h3>{selected.title}</h3>
                      <p>{selected.text}</p>
                    </article>
                  )}
                  <div className={s.nextStep}>
                    <span>Не все ответы лежат на виду.</span>
                    <button onClick={() => switchTab('people')}>Поговорить с пассажирами →</button>
                  </div>
                </section>
              )}

              {tab === 'people' && (
                <section className={s.content} aria-labelledby="people-title">
                  <p className={s.eyebrow}>ТРИ ЧЕЛОВЕКА / ТРИ ВЕРСИИ</p>
                  <h2 id="people-title">У каждого своё алиби</h2>
                  <p className={s.muted}>
                    Сначала выслушайте. Затем возвращайтесь с найденными уликами.
                  </p>
                  <div className={s.people}>
                    {suspects.map((p) => (
                      <button
                        key={p.id}
                        className={`${s.person} ${personId === p.id ? s.selectedPerson : ''}`}
                        aria-pressed={personId === p.id}
                        onClick={() => setPersonId(p.id)}
                      >
                        <span className={s.portrait} aria-hidden="true">
                          <i />
                          {p.initials}
                        </span>
                        <b>{p.name}</b>
                        <small>{p.role}</small>
                        {state.statements.includes(p.statement) && (
                          <span className={s.interviewed}>✓ Опрошен</span>
                        )}
                      </button>
                    ))}
                  </div>
                  <article className={s.interview}>
                    <span className={s.eyebrow}>{person.role}</span>
                    <h3>{person.name}</h3>
                    <p className={s.muted}>{person.detail}</p>
                    <button
                      className={s.question}
                      onClick={() => setState(interview(state, person.statement))}
                    >
                      {state.statements.includes(person.statement) ? '↻' : '＋'} {person.topic}
                    </button>
                    {state.statements.includes(person.statement) && (
                      <blockquote>«{person.quote}»</blockquote>
                    )}
                    {state.statements.includes(person.statement) && (
                      <>
                        {state.clues.includes(person.followup.requires) ? (
                          <button
                            className={s.question}
                            onClick={() => setState(interview(state, person.followup.id))}
                          >
                            ⊕ {person.followup.topic}
                          </button>
                        ) : (
                          <p className={s.locked}>
                            Найдите новые улики, чтобы задать уточняющий вопрос.
                          </p>
                        )}
                        {state.statements.includes(person.followup.id) && (
                          <blockquote>{person.followup.text}</blockquote>
                        )}
                      </>
                    )}
                  </article>
                </section>
              )}

              {tab === 'board' && (
                <section className={s.content} aria-labelledby="board-title">
                  <p className={s.eyebrow}>НЕ СОВПАДЕНИЯ. ДОКАЗАТЕЛЬСТВА.</p>
                  <h2 id="board-title">Соедините факты</h2>
                  <p className={s.muted}>
                    Выберите вопрос и два факта, которые вместе доказывают вывод. Показания тоже
                    считаются фактами.
                  </p>
                  <div className={s.deductionTabs}>
                    {deductions.map((d, i) => (
                      <button
                        key={d.id}
                        aria-pressed={d.id === deductionId}
                        onClick={() => {
                          setDeductionId(d.id);
                          setPair([]);
                          setFeedback('');
                          setHint(false);
                        }}
                      >
                        <span>{state.deductions.includes(d.id) ? '✓' : `0${i + 1}`}</span>
                        {d.title}
                      </button>
                    ))}
                  </div>
                  <div className={s.connection}>
                    <h3>{deduction.question}</h3>
                    {state.deductions.includes(deduction.id) ? (
                      <div className={s.proven}>
                        <b>✓ Вывод доказан</b>
                        <p>{deduction.conclusion}</p>
                      </div>
                    ) : (
                      <>
                        <div className={s.pair}>
                          <span>
                            {collected.find((e) => e.id === pair[0])?.title || 'Первый факт'}
                          </span>
                          <i aria-hidden="true">⟷</i>
                          <span>
                            {collected.find((e) => e.id === pair[1])?.title || 'Второй факт'}
                          </span>
                        </div>
                        <fieldset className={s.evidencePicker}>
                          <legend>Факты из блокнота ({pair.length}/2)</legend>
                          {collected.length === 0 && (
                            <p className={s.muted}>
                              Здесь появятся найденные улики и полученные показания. Начните с
                              осмотра купе.
                            </p>
                          )}
                          {collected.map((e) => (
                            <label key={e.id} className={pair.includes(e.id) ? s.checked : ''}>
                              <input
                                type="checkbox"
                                checked={pair.includes(e.id)}
                                disabled={!pair.includes(e.id) && pair.length === 2}
                                onChange={() => setPair(toggle(pair, e.id, 2))}
                              />
                              <span>
                                <small>{e.kind}</small>
                                <b>{e.title}</b>
                                <span>{e.text}</span>
                              </span>
                            </label>
                          ))}
                        </fieldset>
                        <div className={s.actionRow}>
                          <button
                            className={s.primary}
                            disabled={pair.length !== 2}
                            onClick={() => {
                              const next = connect(state, deduction.id, pair);
                              setState(next);
                              setFeedback(
                                next !== state
                                  ? 'Связь подтверждена. Вывод записан в дело.'
                                  : 'Эти факты не доказывают данный вывод вместе. Прочитайте их внимательнее и попробуйте другую пару.',
                              );
                            }}
                          >
                            Проверить связь ↗
                          </button>
                          <button className={s.textButton} onClick={() => setHint(!hint)}>
                            Нужна подсказка?
                          </button>
                        </div>
                        {hint && <p className={s.hint}>{deduction.hint}</p>}
                      </>
                    )}
                  </div>
                  {feedback && (
                    <p className={s.feedback} role="status">
                      {feedback}
                    </p>
                  )}
                  {state.deductions.length === 3 && (
                    <button className={s.primary} onClick={() => switchTab('verdict')}>
                      Перейти к обвинению →
                    </button>
                  )}
                </section>
              )}

              {tab === 'verdict' && (
                <section className={s.content} aria-labelledby="verdict-title">
                  <p className={s.eyebrow}>ПОСЛЕДНИЙ ВОПРОС</p>
                  <h2 id="verdict-title">Кто стоит за исчезновением?</h2>
                  <p className={s.muted}>
                    Назовите виновного, объясните его действия и приложите три улики: мотив, способ
                    и доступ. Ошибка не завершит расследование.
                  </p>
                  {state.deductions.length < 3 ? (
                    <div className={s.connection}>
                      <h3>Обвинение пока не готово</h3>
                      <p className={s.muted}>
                        Обосновано выводов: {state.deductions.length} из 3. Одних подозрений
                        недостаточно.
                      </p>
                      <button className={s.primary} onClick={() => switchTab('board')}>
                        Открыть доску связей →
                      </button>
                    </div>
                  ) : (
                    <form
                      className={s.accusation}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const result = accuse(state, accused, theory, proof);
                        setState(result.state);
                        setFeedback(result.message);
                      }}
                    >
                      <label className={s.selectLabel}>
                        Подозреваемый
                        <select
                          aria-label="Подозреваемый"
                          required
                          value={accused}
                          onChange={(e) => setAccused(e.target.value)}
                        >
                          <option value="">Выберите подозреваемого</option>
                          {suspects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <fieldset className={s.theoryPicker}>
                        <legend>Что произошло и зачем?</legend>
                        {theories.map((t) => (
                          <label key={t.id}>
                            <input
                              required
                              type="radio"
                              name="theory"
                              value={t.id}
                              checked={theory === t.id}
                              onChange={() => setTheory(t.id)}
                            />
                            <span>
                              <b>{t.title}</b>
                              <small>{t.text}</small>
                            </span>
                          </label>
                        ))}
                      </fieldset>
                      <fieldset className={s.proofPicker}>
                        <legend>Вещественные доказательства ({proof.length}/3)</legend>
                        {allClues
                          .filter((c) => state.clues.includes(c.id))
                          .map((c) => (
                            <label key={c.id}>
                              <input
                                type="checkbox"
                                checked={proof.includes(c.id)}
                                disabled={proof.length === 3 && !proof.includes(c.id)}
                                onChange={() => setProof(toggle(proof, c.id, 3))}
                              />
                              <span>
                                <b>{c.title}</b>
                                <small>{c.text}</small>
                              </span>
                            </label>
                          ))}
                      </fieldset>
                      <button
                        type="submit"
                        className={s.primary}
                        disabled={!accused || !theory || proof.length !== 3}
                      >
                        Предъявить обвинение ↗
                      </button>
                    </form>
                  )}
                  {feedback && (
                    <p className={s.feedback} role="status">
                      {feedback}
                    </p>
                  )}
                </section>
              )}
            </main>

            <aside className={s.notebook} aria-label="Блокнот детектива">
              <div className={s.panelHeading}>
                <span>БЛОКНОТ ДЕТЕКТИВА</span>
                <span aria-hidden="true">▤</span>
              </div>
              <div className={s.notebookStats}>
                <span>
                  <b>{state.clues.length}</b> улик
                </span>
                <span>
                  <b>{state.statements.length}</b> показаний
                </span>
              </div>
              <div className={s.notebookList}>
                {collected.length === 0 ? (
                  <div className={s.emptyNotebook}>
                    <span aria-hidden="true">⊕</span>
                    <p>Детали решают всё.</p>
                    <small>Осмотрите предметы в купе — первая улика совсем рядом.</small>
                  </div>
                ) : (
                  collected.map((e, i) => (
                    <details key={e.id}>
                      <summary>
                        <span>{String(i + 1).padStart(2, '0')}</span>
                        {e.title}
                      </summary>
                      <p>{e.text}</p>
                    </details>
                  ))
                )}
              </div>
              <label className={s.notesLabel}>
                Личные заметки
                <textarea
                  value={state.notes}
                  maxLength={3000}
                  placeholder="Что не сходится в этой истории?.."
                  onChange={(e) => setState({ ...state, notes: e.target.value })}
                />
                <small>{state.notes.length}/3000 · сохраняются вместе с делом</small>
              </label>
            </aside>
          </div>
        </>
      )}
      <footer className={s.statusbar}>
        <span role="status">{saveStatus}</span>
        <button ref={resetTrigger} onClick={() => setResetConfirm(true)}>
          Начать заново
        </button>
        <span className={s.noTimer}>БЕЗ СПЕШКИ. ЗАМЕЧАЙТЕ ДЕТАЛИ.</span>
      </footer>
      {resetConfirm && (
        <div
          className={s.modalBackdrop}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              closeReset();
            }
            if (event.key === 'Tab') {
              if (event.shiftKey && document.activeElement === cancelButton.current) {
                event.preventDefault();
                confirmButton.current?.focus();
              } else if (!event.shiftKey && document.activeElement === confirmButton.current) {
                event.preventDefault();
                cancelButton.current?.focus();
              }
            }
          }}
        >
          <section
            className={s.modal}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reset-title"
            aria-describedby="reset-description"
          >
            <p className={s.eyebrow}>НОВОЕ РАССЛЕДОВАНИЕ</p>
            <h2 id="reset-title">Начать дело заново?</h2>
            <p id="reset-description">
              Все найденные улики, выводы и личные заметки этого дела будут удалены из сохранения.
              Это действие нельзя отменить.
            </p>
            <div className={s.actionRow}>
              <button ref={cancelButton} className={s.primary} onClick={closeReset}>
                Продолжить расследование
              </button>
              <button
                ref={confirmButton}
                className={s.textButton}
                onClick={() => {
                  setState(newGame());
                  setCanSave(true);
                  setTab('inspect');
                  setFeedback('');
                  setActiveEvidence(null);
                  setPair([]);
                  setProof([]);
                  setAccused('');
                  setTheory('');
                  setPersonId('kramer');
                  setDeductionId('lie');
                  setHint(false);
                  closeReset();
                }}
              >
                Удалить прогресс
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
  return ready ? createPortal(content, document.body) : content;
}
