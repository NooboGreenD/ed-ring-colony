"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  advance,
  command,
  newCampaign,
  restore,
  SAVE_KEY,
  DT,
  sectors,
  systemOf,
  unitSpecs,
  buildingSpecs,
  skillSpecs,
  layerOf,
  maxHp,
  owned,
  orbitClear,
  income,
  power,
  limits,
  population,
  cost,
  affordable,
  level,
  objective,
} from "@/lib/frontier-command/engine";
import type {
  Campaign,
  Command,
  Unit,
  Point,
  BuildingKind,
  UnitKind,
  Skill,
} from "@/lib/frontier-command/engine";
import Battlefield, { Ship } from "./Battlefield";
import s from "./FrontierCommand.module.css";
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0")}`;
export default function FrontierCommand() {
  const [state, setState] = useState<Campaign>(newCampaign),
    [ready, setReady] = useState(false),
    [entered, setEntered] = useState(false),
    [canSave, setCanSave] = useState(true);
  const [selected, setSelected] = useState<string[]>([]),
    [focusSystem, setFocusSystem] = useState("haven"),
    [tab, setTab] = useState<"operation" | "production" | "commander">(
      "operation",
    );
  const [build, setBuild] = useState<Exclude<BuildingKind, "hq"> | null>(null),
    [attack, setAttack] = useState(false),
    [support, setSupport] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [help, setHelp] = useState(false),
    [confirm, setConfirm] = useState(false),
    [message, setMessage] = useState("Канал командования установлен."),
    [warning, setWarning] = useState(""),
    [saveText, setSaveText] = useState("Подключение журнала…");
  const ref = useRef(state),
    shell = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLElement>(null),
    returnFocus = useRef<HTMLElement | null>(null),
    resumeHelp = useRef(false);
  const modal = help || confirm,
    sys = systemOf(state.active),
    focus = systemOf(focusSystem),
    currentLayer = state.view === "surface" ? "surface" : "orbit";
  const local = state.units.filter(
    (u) =>
      u.system === state.active &&
      u.side === "player" &&
      layerOf(u) === currentLayer &&
      !state.transit?.ids.includes(u.id),
  );
  const selection = local.filter((u) => selected.includes(u.id)),
    rates = income(state),
    capacity = limits(state),
    seconds = state.tick * DT;
  const stats = [
    { key: "credits", label: "КРЕДИТЫ", icon: "₡", rate: rates.credits },
    { key: "alloy", label: "СПЛАВЫ", icon: "⬡", rate: rates.alloy },
    { key: "fuel", label: "ТОПЛИВО", icon: "◈", rate: rates.fuel },
  ] as const;
  useEffect(() => {
    ref.current = state;
  }, [state]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVE_KEY),
        result = restore(raw);
      setState(result.state);
      setFocusSystem(result.state.active);
      if (raw !== null && !result.invalid) setEntered(true);
      if (result.invalid) {
        setCanSave(false);
        setWarning(
          "Журнал повреждён или несовместим. Исходная запись не перезаписана. Для её замены подтвердите новую кампанию.",
        );
        setSaveText("Исходный журнал защищён");
      }
    } catch {
      setCanSave(false);
      setWarning(
        "Хранилище браузера недоступно. Игра работает в памяти; прогресс может быть потерян после закрытия.",
      );
      setSaveText("Только в памяти");
    }
    setReady(true);
  }, []);
  const persist = useCallback(
    (value: Campaign) => {
      if (!canSave || !ready) return;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ ...value, shots: [] }));
        setSaveText("Журнал сохранён в браузере");
        setWarning("");
      } catch {
        setSaveText("Ошибка записи журнала");
        setWarning(
          "Не удалось сохранить прогресс. Не закрывайте страницу: текущая кампания пока только в памяти.",
        );
      }
    },
    [canSave, ready],
  );
  useEffect(() => {
    if (!ready || !entered) return;
    persist(ref.current);
    const timer = window.setInterval(() => persist(ref.current), 5000);
    const hide = () => {
      const next = { ...ref.current, paused: true };
      ref.current = next;
      setState(next);
      persist(next);
    };
    const visibility = () => {
      if (document.hidden) hide();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
    };
  }, [ready, entered, persist]);
  useEffect(() => {
    if (!ready || !entered || modal) return;
    const timer = window.setInterval(
      () => setState((prev) => advance(prev, prev.speed)),
      250,
    );
    return () => clearInterval(timer);
  }, [ready, entered, modal]);
  useEffect(() => {
    if (!ready) return;
    const prior =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null,
      overflow = document.body.style.overflow;
    const background = new Map<HTMLElement, boolean>();
    const isolate = () => {
      for (const el of Array.from(document.body.children)) {
        if (
          !(el instanceof HTMLElement) ||
          el === shell.current ||
          el.contains(shell.current)
        )
          continue;
        if (!background.has(el)) background.set(el, el.inert);
        el.inert = true;
      }
    };
    document.body.style.overflow = "hidden";
    isolate();
    const observer = new MutationObserver(isolate);
    observer.observe(document.body, { childList: true });
    shell.current?.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      document.body.style.overflow = overflow;
      for (const [el, inert] of background) el.inert = inert;
      if (prior?.isConnected) prior.focus({ preventScroll: true });
    };
  }, [ready]);
  useEffect(() => {
    if (!modal) return;
    returnFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.current?.focus({ preventScroll: true });
    dialog.current?.scrollTo({ top: 0 });
    return () => {
      returnFocus.current?.isConnected &&
        returnFocus.current.focus({ preventScroll: true });
    };
  }, [modal]);
  useEffect(() => {
    setSelected([]);
    setFocusSystem(state.active);
    setAttack(false);
  }, [state.active, state.view]);
  useEffect(() => {
    setBuild(null);
    setSupport(false);
  }, [state.active]);
  useEffect(() => {
    if (build || support) {
      const frame = requestAnimationFrame(() =>
        shell.current
          ?.querySelector('[aria-label="Тактическая карта поверхности"]')
          ?.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [build, support]);
  const dispatch = useCallback((action: Command) => {
    const result = command(ref.current, action);
    if (result.ok) {
      ref.current = result.state;
      setState(result.state);
    }
    setMessage(result.message);
    return result.ok;
  }, []);
  const choose = (u: Unit, multi: boolean) => {
    setSelected((ids) =>
      multi
        ? ids.includes(u.id)
          ? ids.filter((id) => id !== u.id)
          : [...ids, u.id]
        : [u.id],
    );
    setBuild(null);
    setSupport(false);
  };
  const order = (point: Point, target?: string) => {
    if (modal) return;
    if (build) {
      if (dispatch({ type: "build", kind: build, point })) setBuild(null);
      return;
    }
    if (support) {
      if (dispatch({ type: "support", point })) setSupport(false);
      return;
    }
    dispatch({
      type: "order",
      ids: selected,
      point,
      mode: target || attack ? "attack" : "move",
      target,
    });
  };
  const openHelp = () => {
    resumeHelp.current = !ref.current.paused;
    setState((prev) => ({ ...prev, paused: true }));
    ref.current = { ...ref.current, paused: true };
    setHelp(true);
  };
  const closeHelp = () => {
    setHelp(false);
    if (resumeHelp.current && ref.current.status === "active") {
      ref.current = { ...ref.current, paused: false };
      setState(ref.current);
    }
  };
  const start = () => {
    setEntered(true);
    resumeHelp.current = true;
    setHelp(true);
    setTab("operation");
  };
  useEffect(() => {
    if (!entered || modal || !ready) return;
    const listener = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          event.target.matches("input,select,textarea"))
      )
        return;
      if (
        event.code === "KeyP" ||
        (event.code === "Space" &&
          !(
            event.target instanceof Element &&
            event.target.closest("button,a,[role=button]")
          ))
      ) {
        event.preventDefault();
        dispatch({ type: "pause" });
      } else if (event.code === "KeyF") {
        event.preventDefault();
        setSelected(local.map((u) => u.id));
      } else if (event.code === "KeyS") {
        event.preventDefault();
        dispatch({ type: "stop", ids: selected });
      } else if (event.code === "KeyA") {
        event.preventDefault();
        setAttack(true);
        setBuild(null);
        setSupport(false);
        setMessage("Атака с ходу: укажите точку на карте или противника.");
      } else if (event.key === "Escape") {
        setBuild(null);
        setSupport(false);
        setAttack(false);
        setSelected([]);
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [entered, modal, ready, dispatch, local, selected]);
  const data = (
    <div
      ref={shell}
      className={`${s.shell} ${focusMode ? s.focusMode : ""}`}
      tabIndex={-1}
      lang="ru"
      aria-label="Игра Командование Дальний рубеж"
    >
      <header className={s.topbar}>
        <Link href="/mini-games" prefetch={false} className={s.exit}>
          ← <span>Каталог</span>
        </Link>
        <div className={s.brand}>
          <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
            <path d="m20 3 16 9v16l-16 9-16-9V12Z" stroke="currentColor" />
            <path d="m20 10 10 17-10-5-10 5Z" stroke="currentColor" />
            <path d="M20 22v9" stroke="currentColor" />
          </svg>
          <span>
            ДАЛЬНИЙ РУБЕЖ<small>КОМАНДОВАНИЕ ЭКСПЕДИЦИЕЙ</small>
          </span>
        </div>
        <div className={s.topActions}>
          {entered && (
            <>
              <span className={s.campaignClock}>
                {clock(seconds)} <i /> БОРТОВОЕ ВРЕМЯ
              </span>
              <button
                onClick={() => persist(ref.current)}
                aria-label="Сохранить кампанию"
              >
                Записать журнал
              </button>
            </>
          )}
          <button onClick={openHelp}>
            Инструктаж <span>?</span>
          </button>
        </div>
      </header>
      {!ready ? (
        <main className={s.loading}>Инициализация командного интерфейса…</main>
      ) : !entered ? (
        <main className={s.landing}>
          <div className={s.heroCopy}>
            <p className={s.eyebrow}>
              <i /> СИГНАЛ ЭКСПЕДИЦИИ / СЕКТОР 17–А
            </p>
            <h1>
              За пределами
              <br />
              известного.
              <br />
              <em>
                Под вашим
                <br />
                командованием.
              </em>
            </h1>
            <p className={s.heroDescription}>
              Семь систем. Один флот. Новое начало.
              <br />
              Постройте опорную базу, соберите эскадру
              <br />и верните контроль над Дальним рубежом.
            </p>
            <button className={s.primary} onClick={start}>
              Начать экспедицию <span>↗</span>
            </button>
            <div className={s.heroStats}>
              <span>
                <b>07</b>звёздных систем
              </span>
              <span>
                <b>03</b>масштаба командования
              </span>
              <span>
                <b>01</b>единая кампания
              </span>
            </div>
          </div>
          <div className={s.heroVisual}>
            <div className={s.heroCoordinates}>
              НАВИГАЦИОННАЯ ПРОЕКЦИЯ <span>17–А / LIVE</span>
            </div>
            <div className={s.heroMap} inert>
              <Battlefield
                state={state}
                selected={[]}
                focusSystem="haven"
                onSelect={() => {}}
                onOrder={() => {}}
                onSystem={() => {}}
                onGroup={() => {}}
                build={null}
                support={false}
              />
            </div>
            <div className={s.heroTransmission}>
              <span className={s.signalBars}>▂▅▃▇▅▃▂</span>
              <p>
                «Нам не нужен ещё один пилот.
                <br />
                Нам нужен <b>командир</b>.»
              </p>
              <small>ШТАБ ЭКСПЕДИЦИИ / ЭГИДА</small>
            </div>
            <span className={s.heroCorner}>
              СВЯЗЬ УСТАНОВЛЕНА
              <br />
              ПРИОРИТЕТ: ВОССТАНОВЛЕНИЕ СЕКТОРА
            </span>
          </div>
          <div className={s.heroFeatures}>
            <article>
              <b>01</b>
              <div>
                <h2>Сектор — ваша стратегия</h2>
                <p>Маршруты, захват систем и развитие снабжения.</p>
              </div>
            </article>
            <article>
              <b>02</b>
              <div>
                <h2>Орбита — ваша тактика</h2>
                <p>Эскадры, щиты, манёвры и огневые приказы.</p>
              </div>
            </article>
            <article>
              <b>03</b>
              <div>
                <h2>Поверхность — ваша опора</h2>
                <p>Добыча, строительство и наземный штурм.</p>
              </div>
            </article>
          </div>
        </main>
      ) : (
        <main className={s.commandDeck}>
          <section className={s.resourceBar} aria-label="Ресурсы экспедиции">
            {stats.map((r) => (
              <div key={r.key}>
                <span className={s.resourceIcon}>{r.icon}</span>
                <div>
                  <small>{r.label}</small>
                  <b aria-label={r.label}>
                    {Math.floor(state.resources[r.key]).toLocaleString("ru-RU")}
                  </b>
                </div>
                <em>+{r.rate.toFixed(1)}/с</em>
              </div>
            ))}
            <div className={s.fleetCapacity}>
              <span>
                ФЛОТ{" "}
                <b>
                  {population(state, "orbit")} / {capacity.orbit}
                </b>
              </span>
              <span>
                ДЕСАНТ{" "}
                <b>
                  {population(state, "surface")} / {capacity.surface}
                </b>
              </span>
            </div>
            <div className={s.simControls}>
              <button
                aria-pressed={state.paused}
                onClick={() => dispatch({ type: "pause" })}
                disabled={state.status !== "active"}
              >
                {state.paused ? "▶ Продолжить" : "Ⅱ Пауза"} <kbd>P</kbd>
              </button>
              <button
                onClick={() => dispatch({ type: "speed" })}
                aria-label="Скорость симуляции"
              >
                ×{state.speed}
              </button>
            </div>
          </section>
          <section className={s.missionStrip}>
            <span>ТЕКУЩАЯ ДИРЕКТИВА</span>
            <p>{objective(state)}</p>
            <b>
              {Object.keys(state.owners).length} / 7 <small>СИСТЕМ</small>
            </b>
          </section>
          {state.status !== "active" && (
            <section
              className={`${s.ending} ${state.status === "won" ? s.victory : ""}`}
              role="status"
            >
              <p className={s.eyebrow}>
                ОПЕРАЦИЯ {state.status === "won" ? "ЗАВЕРШЕНА" : "ПРЕРВАНА"}
              </p>
              <h1>
                {state.status === "won"
                  ? "Дальний рубеж под вашим контролем."
                  : "Экспедиция потеряна."}
              </h1>
              <p>
                Время: {clock(seconds)} · Уровень командира: {level(state)} ·
                Систем: {Object.keys(state.owners).length}/7. Журнал сохранён;
                перезапуск — только по вашему подтверждению.
              </p>
              <button onClick={() => setConfirm(true)} className={s.secondary}>
                Новая экспедиция
              </button>
            </section>
          )}
          <div className={s.deckGrid}>
            <section
              className={s.tacticalPanel}
              aria-label="Командная проекция"
            >
              <div className={s.panelHeading}>
                <div>
                  <span className={s.eyebrow}>
                    ЭКСПЕДИЦИЯ «ВОСХОД» / {sys.call}
                  </span>
                  <h1>
                    {state.view === "sector"
                      ? "Карта Дальнего рубежа"
                      : sys.name}
                    <small>
                      {state.view === "sector"
                        ? "СТРАТЕГИЧЕСКАЯ ПРОЕКЦИЯ"
                        : state.view === "orbit"
                          ? "ОРБИТАЛЬНАЯ ОПЕРАЦИЯ"
                          : "НАЗЕМНАЯ ОПЕРАЦИЯ"}
                    </small>
                  </h1>
                </div>
                <span
                  className={`${s.liveBadge} ${state.paused ? s.pausedBadge : ""}`}
                >
                  <i />
                  {state.paused ? "ТАКТИЧЕСКАЯ ПАУЗА" : "СИМУЛЯЦИЯ АКТИВНА"}
                </span>
                <button
                  className={s.expandButton}
                  aria-label="Тактический экран"
                  aria-pressed={focusMode}
                  onClick={() => setFocusMode(!focusMode)}
                >
                  {focusMode ? "↙" : "⛶"}
                </button>
              </div>
              <nav className={s.scales} aria-label="Масштаб командования">
                {(
                  [
                    { id: "sector", name: "Сектор", icon: "⌘" },
                    { id: "orbit", name: "Орбита", icon: "◎" },
                    { id: "surface", name: "Поверхность", icon: "⬡" },
                  ] as const
                ).map((v) => (
                  <button
                    key={v.id}
                    aria-pressed={state.view === v.id}
                    onClick={() => {
                      setBuild(null);
                      setSupport(false);
                      dispatch({ type: "view", view: v.id });
                    }}
                  >
                    <span>{v.icon}</span>
                    {v.name}
                    <small>
                      {v.id === "sector"
                        ? "01"
                        : v.id === "orbit"
                          ? "02"
                          : "03"}
                    </small>
                  </button>
                ))}
              </nav>
              <div className={s.mapFrame}>
                <Battlefield
                  state={state}
                  selected={selected}
                  focusSystem={focusSystem}
                  onSelect={choose}
                  onOrder={order}
                  onSystem={(id) => {
                    if (!state.revealed.includes(id)) {
                      setMessage(
                        "Нет телеметрии. Достигните соседней системы, чтобы разведать маршрут.",
                      );
                      return;
                    }
                    setFocusSystem(id);
                    setTab("operation");
                  }}
                  onGroup={setSelected}
                  build={build}
                  support={support}
                />
                {state.paused && (
                  <span className={s.pauseCorner}>
                    Ⅱ ПРИКАЗЫ МОЖНО ОТДАВАТЬ В ПАУЗЕ
                  </span>
                )}
              </div>
              <div className={s.orderBar}>
                {focusMode && (
                  <button onClick={() => dispatch({ type: "pause" })}>
                    {state.paused ? "▶ Продолжить" : "Ⅱ Пауза"}
                  </button>
                )}
                <div>
                  <span>
                    {state.view === "sector"
                      ? "НАВИГАЦИЯ"
                      : build
                        ? "РАЗМЕЩЕНИЕ ЗДАНИЯ"
                        : support
                          ? "ЦЕЛЕУКАЗАНИЕ"
                          : attack
                            ? "АТАКА С ХОДУ"
                            : "УПРАВЛЕНИЕ ОТРЯДОМ"}
                  </span>
                  <p>
                    {state.view === "sector"
                      ? "Выберите систему на карте. Гиперпереход отправляет весь местный флот."
                      : build
                        ? "Нажмите на свободную клетку. Добыча — рядом с бирюзовой залежью."
                        : support
                          ? "Укажите область удара. Стоимость: 15 топлива."
                          : `Выделено: ${selection.length}. Свой отряд — выбор; противник — атака; свободная точка — движение.`}
                  </p>
                </div>
                {state.view !== "sector" && (
                  <>
                    <button
                      onClick={() => {
                        setSelected(local.map((u) => u.id));
                        setBuild(null);
                        setSupport(false);
                      }}
                      aria-label="Выбрать весь отряд"
                    >
                      Выбрать всех <kbd>F</kbd>
                    </button>
                    <button
                      className={attack ? s.activeTool : ""}
                      onClick={() => {
                        setAttack(!attack);
                        setBuild(null);
                        setSupport(false);
                      }}
                    >
                      Атака <kbd>A</kbd>
                    </button>
                    <button
                      onClick={() => dispatch({ type: "stop", ids: selected })}
                    >
                      Стоп <kbd>S</kbd>
                    </button>
                  </>
                )}
              </div>
              <div className={s.selectionDock}>
                {state.view === "sector" ? (
                  <>
                    <span className={s.dockGlyph}>⌘</span>
                    <div>
                      <b>СЕКТОР 17–А</b>
                      <p>
                        Разведано {state.revealed.length}/7 систем · Орбита →
                        высадка → захват штаба
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    {(selection.length ? selection : local)
                      .slice(0, 8)
                      .map((u) => (
                        <button
                          key={u.id}
                          className={`${s.unitPortrait} ${selected.includes(u.id) ? s.portraitActive : ""}`}
                          aria-label={`Выбрать ${unitSpecs[u.kind].name} ${u.id}`}
                          onClick={(e) => choose(u, e.shiftKey)}
                        >
                          <svg
                            viewBox="-40 -40 80 80"
                            className={s.ally}
                            fill="none"
                            stroke="currentColor"
                          >
                            <Ship kind={u.kind} />
                          </svg>
                          <span>
                            {Math.ceil((u.hp / maxHp(state, u)) * 100)}%
                          </span>
                        </button>
                      ))}
                    <div>
                      <b>
                        {selection.length
                          ? selection.length === 1
                            ? unitSpecs[selection[0].kind].name
                            : `Отряд · ${selection.length} ед.`
                          : "Местные силы"}
                      </b>
                      <p>
                        {local.length
                          ? `Щиты восстанавливаются после выхода из-под огня. ${selected.length ? "Shift + нажатие — добавить к выбору." : "Выберите подразделение, чтобы отдать приказ."}`
                          : "Здесь нет ваших подразделений. Перебросьте флот или высадите десант."}
                      </p>
                    </div>
                  </>
                )}
              </div>
              <div className={s.feedback} role="status">
                <i />
                {message}
              </div>
            </section>
            <aside className={s.sidebar} aria-label="Панель командования">
              <div className={s.commanderBadge}>
                <span className={s.rankIcon}>⌁</span>
                <div>
                  <small>КОМАНДИР ЭКСПЕДИЦИИ</small>
                  <b>Позывной «Восход»</b>
                  <span>
                    УРОВЕНЬ {level(state)} · {state.commander.xp} ОПЫТА
                  </span>
                </div>
                <strong>{level(state).toString().padStart(2, "0")}</strong>
              </div>
              <nav className={s.sideTabs} aria-label="Раздел командования">
                {(
                  [
                    { id: "operation", label: "Операция" },
                    { id: "production", label: "Снабжение" },
                    { id: "commander", label: "Командир" },
                  ] as const
                ).map((v) => (
                  <button
                    key={v.id}
                    aria-pressed={tab === v.id}
                    onClick={() => setTab(v.id)}
                  >
                    {v.label}
                    {v.id === "commander" && state.commander.points > 0 && (
                      <i>{state.commander.points}</i>
                    )}
                  </button>
                ))}
              </nav>
              {tab === "operation" ? (
                <>
                  <section className={s.systemInfo}>
                    <p className={s.eyebrow}>
                      {focus.call} / {focus.type}
                    </p>
                    <h2>{focus.name}</h2>
                    <div className={s.owner}>
                      <i />
                      {owned(state, focus.id)
                        ? "ПОД КОНТРОЛЕМ ЭКСПЕДИЦИИ"
                        : "НЕЗАВИСИМЫЙ КОНТУР · ВРАЖДЕБНЫЕ СИЛЫ"}
                    </div>
                    <p>{focus.description}</p>
                    <dl>
                      <div>
                        <dt>Орбита</dt>
                        <dd>
                          {orbitClear(state, focus.id)
                            ? "Чисто"
                            : `${state.units.filter((u) => u.system === focus.id && u.side === "enemy" && layerOf(u) === "orbit").length} противника`}
                        </dd>
                      </div>
                      <div>
                        <dt>Наземная оборона</dt>
                        <dd>
                          {
                            state.units.filter(
                              (u) =>
                                u.system === focus.id &&
                                u.side === "enemy" &&
                                layerOf(u) === "surface",
                            ).length
                          }{" "}
                          ед.
                        </dd>
                      </div>
                      <div>
                        <dt>Ваш флот</dt>
                        <dd>
                          {
                            state.units.filter(
                              (u) =>
                                u.system === focus.id &&
                                u.side === "player" &&
                                layerOf(u) === "orbit" &&
                                !state.transit?.ids.includes(u.id),
                            ).length
                          }{" "}
                          корабля
                        </dd>
                      </div>
                    </dl>
                    <div className={s.systemActions}>
                      <button
                        className={s.primary}
                        disabled={!!state.transit || focus.id === state.active}
                        onClick={() => dispatch({ type: "jump", to: focus.id })}
                      >
                        Гиперпереход →
                        <small>
                          ИЗ {sys.name.toUpperCase()} ·{" "}
                          {12 +
                            state.units.filter(
                              (u) =>
                                u.system === state.active &&
                                u.side === "player" &&
                                layerOf(u) === "orbit",
                            ).length *
                              2}{" "}
                          ТОПЛИВА
                        </small>
                      </button>
                      <div>
                        <button
                          className={s.secondary}
                          onClick={() =>
                            dispatch({
                              type: "view",
                              view: "orbit",
                              system: focus.id,
                            })
                          }
                        >
                          Орбита ↗
                        </button>
                        <button
                          className={s.secondary}
                          onClick={() =>
                            dispatch({
                              type: "view",
                              view: "surface",
                              system: focus.id,
                            })
                          }
                        >
                          Поверхность ↗
                        </button>
                      </div>
                    </div>
                  </section>
                  <section className={s.operations}>
                    <h3>
                      ТАКТИЧЕСКИЕ ОПЕРАЦИИ <span>/{sys.name}</span>
                    </h3>
                    <button onClick={() => dispatch({ type: "deploy" })}>
                      <span>↧</span>
                      <div>
                        <b>Высадить десант</b>
                        <small>80 кредитов · 40 сплава · 20 топлива</small>
                      </div>
                    </button>
                    <button onClick={() => dispatch({ type: "repair" })}>
                      <span>✚</span>
                      <div>
                        <b>Ремонт местных сил</b>
                        <small>
                          Собственная безопасная система · цена от урона
                        </small>
                      </div>
                    </button>
                    <button
                      disabled={state.pulse > 0 || state.view !== "orbit"}
                      onClick={() => dispatch({ type: "pulse" })}
                    >
                      <span>ϟ</span>
                      <div>
                        <b>
                          ЭМИ-импульс{" "}
                          {state.pulse > 0
                            ? `· ${Math.ceil(state.pulse)}с`
                            : ""}
                        </b>
                        <small>Фрегат · 100 урона · радиус 300 м</small>
                      </div>
                    </button>
                    <button
                      disabled={state.support > 0 || state.view !== "surface"}
                      className={support ? s.activeOperation : ""}
                      onClick={() => {
                        setSupport(!support);
                        setBuild(null);
                        setMessage(
                          "Укажите точку орбитального удара на поверхности.",
                        );
                      }}
                    >
                      <span>⌖</span>
                      <div>
                        <b>
                          Орбитальная поддержка{" "}
                          {state.support > 0
                            ? `· ${Math.ceil(state.support)}с`
                            : ""}
                        </b>
                        <small>15 топлива · 160 урона · радиус 130 м</small>
                      </div>
                    </button>
                  </section>
                </>
              ) : tab === "production" ? (
                <section className={s.production}>
                  <div className={s.productionHeading}>
                    <p className={s.eyebrow}>ПРОМЫШЛЕННЫЙ КОНТУР</p>
                    <h2>{sys.name}</h2>
                    <p>
                      Энергорезерв: <b>{power(state, state.active)} МВт</b> ·
                      Строительство требует контроля поверхности.
                    </p>
                  </div>
                  <div className={s.trade}>
                    <button
                      className={s.secondary}
                      onClick={() =>
                        dispatch({ type: "trade", resource: "alloy" })
                      }
                    >
                      Купить 50 сплава<small>100 ₡</small>
                    </button>
                    <button
                      className={s.secondary}
                      onClick={() =>
                        dispatch({ type: "trade", resource: "fuel" })
                      }
                    >
                      Купить 35 топлива<small>100 ₡</small>
                    </button>
                  </div>
                  <h3>СТРОИТЕЛЬСТВО / ПОВЕРХНОСТЬ</h3>
                  <div className={s.buildingCards}>
                    {(
                      [
                        "mine",
                        "reactor",
                        "barracks",
                        "turret",
                        "uplink",
                      ] as const
                    ).map((kind) => (
                      <button
                        key={kind}
                        className={build === kind ? s.selectedCard : ""}
                        disabled={
                          !owned(state, state.active) ||
                          !affordable(
                            state,
                            cost(state, buildingSpecs[kind].cost),
                          )
                        }
                        onClick={() => {
                          dispatch({ type: "view", view: "surface" });
                          setBuild(kind);
                          setSupport(false);
                          setMessage(
                            `${buildingSpecs[kind].name}: укажите клетку на карте.`,
                          );
                        }}
                      >
                        <span>
                          {kind === "mine"
                            ? "⬡"
                            : kind === "reactor"
                              ? "ϟ"
                              : kind === "barracks"
                                ? "▤"
                                : kind === "turret"
                                  ? "⌖"
                                  : "◎"}
                        </span>
                        <div>
                          <b>{buildingSpecs[kind].name}</b>
                          <small>{buildingSpecs[kind].description}</small>
                          <em>
                            {price(cost(state, buildingSpecs[kind].cost))} ·{" "}
                            {buildingSpecs[kind].seconds}с
                          </em>
                        </div>
                      </button>
                    ))}
                  </div>
                  <h3>ПОПОЛНЕНИЕ ВОЙСК</h3>
                  <div className={s.unitCards}>
                    {(Object.keys(unitSpecs) as UnitKind[]).map((kind) => (
                      <button
                        key={kind}
                        disabled={
                          !affordable(
                            state,
                            cost(state, unitSpecs[kind].cost),
                          ) || !owned(state, state.active)
                        }
                        onClick={() => dispatch({ type: "train", kind })}
                      >
                        <svg
                          viewBox="-40 -40 80 80"
                          className={s.ally}
                          stroke="currentColor"
                          fill="none"
                        >
                          <Ship kind={kind} />
                        </svg>
                        <div>
                          <b>{unitSpecs[kind].name}</b>
                          <small>
                            {unitSpecs[kind].layer === "orbit"
                              ? "ОРБИТА"
                              : "ПОВЕРХНОСТЬ"}{" "}
                            · {unitSpecs[kind].seconds}с
                          </small>
                          <small>
                            КОРПУС {unitSpecs[kind].hp} · ЩИТ{" "}
                            {unitSpecs[kind].shield} · УРОН{" "}
                            {unitSpecs[kind].damage}
                          </small>
                          <em>{price(cost(state, unitSpecs[kind].cost))}</em>
                        </div>
                        <span>+</span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
                <section className={s.officer}>
                  <p className={s.eyebrow}>ЛИЧНОЕ ДЕЛО КОМАНДИРА</p>
                  <h2>Опыт решает.</h2>
                  <p>
                    Очков навыков:{" "}
                    <b aria-label="Очки навыков">{state.commander.points}</b>.
                    Опыт даётся за уничтожение противника, строительство и
                    захват систем. Бонусы действуют на всю экспедицию.
                  </p>
                  {(Object.keys(skillSpecs) as Skill[]).map((skill) => (
                    <article key={skill}>
                      <div>
                        <h3>{skillSpecs[skill].name}</h3>
                        <span>{state.commander.skills[skill]} / 3</span>
                      </div>
                      <p>{skillSpecs[skill].description}</p>
                      <div className={s.skillPips}>
                        {[1, 2, 3].map((i) => (
                          <i
                            key={i}
                            className={
                              state.commander.skills[skill] >= i
                                ? s.learned
                                : ""
                            }
                          />
                        ))}
                      </div>
                      <button
                        className={s.secondary}
                        disabled={
                          state.commander.points < 1 ||
                          state.commander.skills[skill] >= 3
                        }
                        onClick={() => dispatch({ type: "skill", skill })}
                      >
                        Изучить: {skillSpecs[skill].name} <span>1 ОН</span>
                      </button>
                    </article>
                  ))}
                </section>
              )}
              <section className={s.queue}>
                <h3>
                  ОЧЕРЕДЬ ПРОИЗВОДСТВА <span>{state.queue.length}/35</span>
                </h3>
                {state.queue.length ? (
                  state.queue.map((q) => (
                    <div key={q.id}>
                      <div>
                        <b>{unitSpecs[q.kind].name}</b>
                        <small>
                          {systemOf(q.system).name} · {Math.ceil(q.remaining)}с
                        </small>
                        <progress max={q.total} value={q.total - q.remaining} />
                      </div>
                      <button
                        aria-label={`Отменить заказ ${q.id}`}
                        onClick={() => dispatch({ type: "cancel", id: q.id })}
                      >
                        ×
                      </button>
                    </div>
                  ))
                ) : (
                  <p>
                    Нет активных заказов. Начните производство в разделе
                    «Снабжение».
                  </p>
                )}
              </section>
            </aside>
          </div>
          <section className={s.eventLog} aria-label="Бортовой журнал">
            <div>
              <span>
                <i /> БОРТОВОЙ ЖУРНАЛ
              </span>
              <small>ПОСЛЕДНИЕ СОБЫТИЯ</small>
            </div>
            {state.events.slice(0, 4).map((event) => (
              <p key={event.id}>
                <time>{clock(event.time)}</time>
                {event.text}
              </p>
            ))}
            <details>
              <summary>Полная история операции</summary>
              {state.events.slice(4).map((event) => (
                <p key={event.id}>
                  <time>{clock(event.time)}</time>
                  {event.text}
                </p>
              ))}
            </details>
          </section>
        </main>
      )}
      {warning && (
        <p className={s.storageWarning} role="alert">
          {warning}
        </p>
      )}
      <footer className={s.footer}>
        <span>
          <i />
          {saveText}
        </span>
        <button
          onClick={() => {
            if (entered) {
              resumeHelp.current = !state.paused;
              setState((prev) => ({ ...prev, paused: true }));
            }
            setConfirm(true);
          }}
        >
          Новая кампания
        </button>
        <span>
          ПЕРВАЯ КАМПАНИЯ · ОРИГИНАЛЬНАЯ НЕОФИЦИАЛЬНАЯ ИГРА В ДУХЕ ELITE
          DANGEROUS
        </span>
      </footer>
      {modal && (
        <div
          className={s.modalBackdrop}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              if (help) closeHelp();
              else {
                setConfirm(false);
                if (resumeHelp.current)
                  setState((prev) => ({ ...prev, paused: false }));
              }
            }
            if (event.key === "Tab") {
              const buttons =
                dialog.current?.querySelectorAll<HTMLButtonElement>(
                  "button:not(:disabled)",
                );
              if (!buttons?.length) return;
              if (
                event.shiftKey &&
                (document.activeElement === buttons[0] ||
                  document.activeElement === dialog.current)
              ) {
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
            ref={dialog}
            tabIndex={-1}
            className={s.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="fc-dialog-title"
          >
            {help ? (
              <>
                <p className={s.eyebrow}>ПРОТОКОЛ ПЕРЕДАЧИ КОМАНДОВАНИЯ</p>
                <h2 id="fc-dialog-title">
                  Три масштаба.
                  <br />
                  Одна экспедиция.
                </h2>
                <p>
                  Это одиночная RTS/RPG-кампания. Время идёт одновременно на
                  всех разведанных фронтах. Пауза P останавливает бой,
                  производство и перелёты, но позволяет отдавать приказы. При
                  скрытии вкладки и загрузке журнала игра встаёт на паузу;
                  офлайн-прогресса нет.
                </p>
                <div className={s.lessons}>
                  <article>
                    <b>01 / ПОВЕРХНОСТЬ</b>
                    <h3>Заложите опору</h3>
                    <p>
                      Откройте «Снабжение», выберите добывающий комплекс и
                      поставьте его у бирюзовой залежи Эгиды. Штаб даёт кредиты,
                      добыча — сплав, реактор — топливо. Ангары выпускают
                      наземные машины, верфи — корабли. Энергия и лимиты
                      ограничивают строительство.
                    </p>
                  </article>
                  <article>
                    <b>02 / ОРБИТА</b>
                    <h3>Соберите эскадру</h3>
                    <p>
                      Постройте подкрепление, выберите соседнюю систему на карте
                      сектора и выполните гиперпереход. Нажатие на свой корабль
                      — выбор, Shift добавляет к группе; рамка выделяет отряд.
                      Нажатие на противника — атака, свободная точка — движение.
                      F выбирает всех, A включает атаку с ходу, S останавливает.
                      Все приказы есть на экранных кнопках.
                    </p>
                  </article>
                  <article>
                    <b>03 / ЗАХВАТ</b>
                    <h3>Закрепите победу</h3>
                    <p>
                      Очистите орбиту, высадите десант кнопкой операции,
                      устраните наземные машины и башню. Подведите отряд к
                      вражескому штабу на 160 м и удерживайте 8 секунд. Штаб
                      захватывается, а не уничтожается. На поверхности можно
                      вызвать орбитальный удар; на орбите фрегат использует ЭМИ.
                    </p>
                  </article>
                  <article>
                    <b>04 / КОМАНДИР</b>
                    <h3>Дойдите до Цитадели</h3>
                    <p>
                      Накапливайте опыт и расходуйте очки навыков на тактику,
                      инженерию и логистику. Захваченные базы дают награды и
                      новые точки производства. Цель первой кампании — Цитадель.
                      Прогресс хранится только в этом браузере. Новая кампания
                      полностью заменяет журнал после подтверждения.
                    </p>
                  </article>
                </div>
                <button className={s.primary} onClick={closeHelp}>
                  Принять командование →
                </button>
              </>
            ) : (
              <>
                <p className={s.eyebrow}>ЗАМЕНА БОРТОВОГО ЖУРНАЛА</p>
                <h2 id="fc-dialog-title">Начать новую экспедицию?</h2>
                <p>
                  Весь прогресс этой игры, флот, базы и развитие командира будут
                  заменены новой кампанией. Другие игры не затрагиваются. Это
                  действие нельзя отменить.
                </p>
                <div className={s.confirmActions}>
                  <button
                    className={s.primary}
                    onClick={() => {
                      setConfirm(false);
                      if (resumeHelp.current)
                        setState((prev) => ({ ...prev, paused: false }));
                    }}
                  >
                    Сохранить текущую кампанию
                  </button>
                  <button
                    className={s.secondary}
                    onClick={() => {
                      const next = newCampaign();
                      ref.current = next;
                      setState(next);
                      setSelected([]);
                      setFocusSystem("haven");
                      setCanSave(true);
                      setEntered(false);
                      setConfirm(false);
                      setMessage("Канал командования установлен.");
                      try {
                        localStorage.setItem(SAVE_KEY, JSON.stringify(next));
                        setWarning("");
                        setSaveText("Новый журнал сохранён");
                      } catch {
                        setWarning(
                          "Не удалось записать новый журнал. Кампания доступна только в памяти.",
                        );
                      }
                    }}
                  >
                    Подтвердить новую кампанию
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
  return ready ? createPortal(data, document.body) : data;
}
function price(r: { credits: number; alloy: number; fuel: number }) {
  return `${r.credits} ₡ · ${r.alloy} ⬡${r.fuel ? ` · ${r.fuel} ◈` : ""}`;
}
