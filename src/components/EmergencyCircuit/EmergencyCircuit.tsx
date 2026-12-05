"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  analyze,
  circuits,
  MAX_ACTIONS,
  newCampaign,
  recordWin,
  replay,
  restore,
  rotatable,
  SAVE_KEY,
  startRun,
  step,
  unlocked,
} from "@/lib/emergency-circuit/engine";
import type { Action, Campaign, Module } from "@/lib/emergency-circuit/engine";
import CircuitBoard, { coordinate } from "./CircuitBoard";
import s from "./EmergencyCircuit.module.css";

type Confirm = { type: "restart" } | { type: "switch"; index: number };
const lessons = [
  [
    "01",
    "Состыкуйте контакты",
    "Нажмите на силовой модуль, чтобы повернуть его на 90°. Реактор и потребители закреплены. Голубые линии показывают путь диагностического тока, серые — неподключённые ветви.",
  ],
  [
    "02",
    "Закройте разрывы",
    "Каждый выход запитанного модуля должен стыковаться с контактом соседа. Красные риски на краях показывают разрывы. Сканер выделит первый проблемный узел, но не исправит его за вас.",
  ],
  [
    "03",
    "Изолируйте опасное",
    "Изолятор можно повернуть и разомкнуть отдельной кнопкой. Это безопасно отсекает пробой или лишний балласт. Контакты изолятора должны стыковаться даже после размыкания.",
  ],
  [
    "04",
    "Запустите системы",
    "Подключите все обязательные системы, не превысив мощность реактора. Нажмите «Подать питание». При ошибке сработает защита: сбросьте её и продолжайте. Любое действие можно отменить.",
  ],
  [
    "05",
    "Новые элементы",
    "Диод проводит ток только по стрелке: поворот на 180° меняет полярность даже при тех же контактах. Реле изначально выключено — выберите его и нажмите «Включить реле» (I). Парные передатчики с одинаковой буквой переносят энергию через разрыв; поворачивайте их внешние контакты.",
  ],
];
const sectorFor = (index: number) =>
  index < 4 ? 0 : 1 + Math.floor((index - 4) / 10);
const sectorNames = [
  "Базовый инструктаж",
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

export default function EmergencyCircuit() {
  const [sector, setSector] = useState(0);
  const [campaign, setCampaign] = useState<Campaign>(newCampaign);
  const [ready, setReady] = useState(false),
    [entered, setEntered] = useState(false),
    [canSave, setCanSave] = useState(true);
  const [saveText, setSaveText] = useState("Чтение бортового журнала…"),
    [warning, setWarning] = useState("");
  const [selected, setSelected] = useState<number | null>(null),
    [scanned, setScanned] = useState<number | null>(null),
    [feedback, setFeedback] = useState("");
  const [help, setHelp] = useState(false),
    [confirm, setConfirm] = useState<Confirm | null>(null);
  const shell = useRef<HTMLDivElement>(null),
    modal = useRef<HTMLElement>(null),
    priorFocus = useRef<HTMLElement | null>(null);
  const circuit = circuits.find((c) => c.id === campaign.circuitId)!;
  const index = circuits.indexOf(circuit),
    run = useMemo(
      () => replay(circuit, campaign.actions).run,
      [circuit, campaign.actions],
    );
  const analysis = useMemo(() => analyze(circuit, run), [circuit, run]);
  const module = circuit.modules.find((m) => m.id === selected);
  const systems = circuit.modules.filter((m) => m.kind === "load");
  const completed = Object.keys(campaign.completions).length,
    modalOpen = help || !!confirm;

  useEffect(() => {
    setSector(sectorFor(index));
  }, [index]);

  useEffect(() => {
    try {
      const result = restore(localStorage.getItem(SAVE_KEY));
      setCampaign(result.campaign);
      if (result.campaign.actions.length) setEntered(true);
      if (result.invalid) {
        setCanSave(false);
        setSaveText("Исходный журнал защищён");
        setWarning(
          "Сохранение повреждено или имеет другую версию. Оно не перезаписано. Для замены явно подтвердите перезапуск отсека.",
        );
      }
    } catch {
      setCanSave(false);
      setSaveText("Только в памяти");
      setWarning(
        "Хранилище браузера недоступно. Играть можно, но прогресс останется только до закрытия страницы.",
      );
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || !canSave) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(campaign));
      setSaveText("Бортовой журнал сохранён в браузере");
      setWarning("");
    } catch {
      setSaveText("Ошибка сохранения");
      setWarning(
        "Не удалось записать сохранение. Не закрывайте страницу: прогресс пока только в памяти.",
      );
    }
  }, [campaign, ready, canSave]);
  useEffect(() => {
    if (!ready) return;
    const focus =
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
      if (focus?.isConnected) focus.focus({ preventScroll: true });
    };
  }, [ready]);
  useEffect(() => {
    if (!modalOpen) return;
    priorFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    modal.current?.focus({ preventScroll: true });
    modal.current?.scrollTo({ top: 0 });
    return () => {
      if (priorFocus.current?.isConnected)
        priorFocus.current.focus({ preventScroll: true });
    };
  }, [modalOpen]);
  useEffect(() => {
    if (entered) shell.current?.scrollTo({ top: 0 });
  }, [entered, campaign.circuitId, run.status]);

  const act = useCallback(
    (action: Action) => {
      if (!ready || !entered || modalOpen) return;
      if (campaign.actions.length >= MAX_ACTIONS) {
        setFeedback(
          "Журнал заполнен (512 действий). Отмените действие или перезапустите отсек.",
        );
        return;
      }
      const result = step(circuit, run, action);
      setFeedback(result.accepted ? "" : result.message);
      if (result.accepted) {
        setCampaign(
          recordWin({ ...campaign, actions: [...campaign.actions, action] }),
        );
        setScanned(null);
      }
    },
    [ready, entered, modalOpen, campaign, circuit, run],
  );
  const undo = useCallback(() => {
    if (!campaign.actions.length) return;
    setCampaign({ ...campaign, actions: campaign.actions.slice(0, -1) });
    setFeedback("Последнее действие отменено.");
    setScanned(null);
  }, [campaign]);
  useEffect(() => {
    if (!entered || !ready || modalOpen) return;
    const keydown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          event.target.matches("input,textarea,select"))
      )
        return;
      if (event.code === "KeyZ") {
        event.preventDefault();
        undo();
      } else if (event.code === "KeyP") {
        event.preventDefault();
        act({ type: run.status === "tripped" ? "reset" : "test" });
      } else if (
        (event.code === "KeyR" || event.code === "KeyF") &&
        selected !== null
      ) {
        event.preventDefault();
        act({
          type: "rotate",
          id: selected,
          direction: event.code === "KeyR" ? 1 : -1,
        });
      } else if (event.code === "KeyI" && selected !== null) {
        event.preventDefault();
        act({
          type:
            circuit.modules.find((m) => m.id === selected)?.kind === "relay"
              ? "toggle"
              : "isolate",
          id: selected,
        });
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [act, undo, entered, ready, modalOpen, selected, run.status, circuit]);
  const choose = (next: number) => {
    if (next === index || !unlocked(campaign, next)) return;
    if (campaign.actions.length && run.status !== "restored") {
      setConfirm({ type: "switch", index: next });
      return;
    }
    setCampaign({ ...campaign, circuitId: circuits[next].id, actions: [] });
    setSelected(null);
    setScanned(null);
    setFeedback("");
  };
  const closeModal = () => {
    if (help) setCampaign({ ...campaign, tutorialRead: true });
    setHelp(false);
    setConfirm(null);
  };
  const selectModule = (m: Module) => {
    setSelected(m.id);
    setScanned(null);
    if (rotatable(m)) act({ type: "rotate", id: m.id, direction: 1 });
    else
      setFeedback(
        `${m.label}: закреплённый узел. ${m.kind === "load" ? `Нагрузка ${m.demand} МВт.` : m.kind === "fault" ? "Не подавайте питание на пробитую шину." : m.kind === "drain" ? "Изолируйте балласт, если мощности недостаточно." : "Разверните соседние силовые модули."}`,
      );
  };
  const scan = () => {
    const id =
      analysis.faults[0] ??
      analysis.leaks[0]?.id ??
      (analysis.demand > circuit.capacity
        ? circuit.modules.find(
            (m) => m.kind === "drain" && analysis.powered.includes(m.id),
          )?.id
        : undefined) ??
      analysis.blocked[0] ??
      analysis.missing[0];
    if (id === undefined) {
      setFeedback(
        "Диагностика завершена: все линии готовы. Можно подать питание.",
      );
      return;
    }
    setSelected(id);
    setScanned(id);
    const m = circuit.modules.find((m) => m.id === id)!;
    setFeedback(
      `Сканер: ${coordinate(m)} — ${m.label}. ${analysis.faults.includes(id) ? "Изолируйте повреждённую ветвь." : analysis.leaks.some((leak) => leak.id === id) ? "Проверьте контакты на красных краях модуля." : m.kind === "drain" ? "Балласт перегружает источник." : m.kind === "relay" ? "Включите реле, если ветвь нужна для питания систем." : m.kind === "diode" ? "Проверьте направление стрелки: ток входит со стороны основания." : "Проследите путь питания от реактора до этого потребителя."}`,
    );
  };
  const begin = () => {
    setEntered(true);
    if (!campaign.tutorialRead) setHelp(true);
  };

  const content = (
    <div
      ref={shell}
      tabIndex={-1}
      className={s.shell}
      lang="ru"
      aria-label="Игра Аварийный контур"
    >
      <header className={s.topbar}>
        <Link href="/mini-games" prefetch={false} className={s.back}>
          ← <span>Мини-игры</span>
        </Link>
        <div className={s.brand}>
          <span className={s.brandMark} aria-hidden="true">
            ϟ
          </span>
          <span>
            АВАРИЙНЫЙ КОНТУР<small>ОРБИТАЛЬНАЯ ИНЖЕНЕРНАЯ СЛУЖБА</small>
          </span>
        </div>
        <button className={s.helpButton} onClick={() => setHelp(true)}>
          Инструктаж <span>?</span>
        </button>
      </header>
      {!ready ? (
        <main className={s.loading}>Синхронизация энергоузла…</main>
      ) : !entered ? (
        <main className={s.landing}>
          <div className={s.heroCopy}>
            <p className={s.eyebrow}>
              <i /> СИГНАЛ БЕДСТВИЯ / СЕКТОР КОЛОНИЯ
            </p>
            <h1>
              Верните станции
              <br />
              <em>дыхание.</em>
            </h1>
            <p className={s.heroDescription}>
              Свет погас. Шлюзы заблокированы.
              <br />
              Между реактором и жизнью — разорванная цепь.
              <br />
              Командир, восстановите контур.
            </p>
            <button className={s.primary} onClick={begin}>
              Принять аварийный вызов <span>↗</span>
            </button>
            <div className={s.heroStats}>
              <span>
                <b>{circuits.length}</b>уровня кампании
              </span>
              <span>
                <b>∞</b>времени на решение
              </span>
              <span>
                <b>0</b>случайных исходов
              </span>
            </div>
          </div>
          <div className={s.heroSchematic}>
            <div className={s.panelLabel}>
              <span>МЕРИДИАН / СИЛОВАЯ МАГИСТРАЛЬ</span>
              <b>OFFLINE</b>
            </div>
            <div className={s.reactorReadout}>
              <svg viewBox="0 0 140 140" fill="none" aria-hidden="true">
                <circle
                  cx="70"
                  cy="70"
                  r="61"
                  stroke="currentColor"
                  strokeOpacity=".15"
                  strokeDasharray="2 6"
                />
                <circle
                  cx="70"
                  cy="70"
                  r="48"
                  stroke="currentColor"
                  strokeOpacity=".35"
                />
                {Array.from({ length: 12 }, (_, i) => (
                  <path
                    key={i}
                    d="M70 14v9"
                    stroke="currentColor"
                    strokeWidth="3"
                    transform={`rotate(${i * 30} 70 70)`}
                  />
                ))}
                <path
                  d="m70 36 29 17v34l-29 17-29-17V53Z"
                  stroke="currentColor"
                />
                <path
                  d="m74 47-18 26h15l-5 22 23-32H73Z"
                  fill="currentColor"
                  fillOpacity=".8"
                />
              </svg>
              <div>
                <span>РЕЗЕРВНЫЙ РЕАКТОР</span>
                <b>
                  05 <small>МВт</small>
                </b>
                <span>МОЩНОСТЬ ЕСТЬ. ЦЕПЬ РАЗОРВАНА.</span>
              </div>
            </div>
            <div className={s.heroBoard}>
              <CircuitBoard
                circuit={circuits[0]}
                run={startRun(circuits[0])}
                analysis={analyze(circuits[0], startRun(circuits[0]))}
                selected={null}
                scanned={null}
                preview
                onSelect={() => {}}
              />
            </div>
            <div className={s.heroWarning}>
              <span>!</span>
              <div>
                ЖИЗНЕОБЕСПЕЧЕНИЕ НЕ В СЕТИ
                <small>Ручная коммутация необходима</small>
              </div>
              <span>01 / {circuits.length}</span>
            </div>
          </div>
          <div className={s.heroSteps}>
            <span>
              <b>01</b> Поверните модули
            </span>
            <i />
            <span>
              <b>02</b> Изолируйте пробой
            </span>
            <i />
            <span>
              <b>03</b> Подайте питание
            </span>
          </div>
        </main>
      ) : (
        <main className={s.game}>
          <section className={s.header}>
            <div>
              <p className={s.eyebrow}>
                ЭНЕРГОУЗЕЛ {circuit.number} / {circuit.station}
              </p>
              <h1>{circuit.name}</h1>
              <p className={s.sector}>
                {circuit.sector} <span>•</span> РУЧНАЯ КОММУТАЦИЯ
              </p>
            </div>
            <div className={s.moveCounter}>
              <span>ДЕЙСТВИЙ</span>
              <b aria-label="Число действий">
                {String(run.moves).padStart(2, "0")}
              </b>
            </div>
          </section>
          <section className={s.campaignNav} aria-label="Прогресс кампании">
            <label>
              РЕМОНТНЫЙ СЕКТОР
              <select
                aria-label="Выбор сектора"
                value={sector}
                onChange={(event) => setSector(Number(event.target.value))}
              >
                {sectorNames.map((name, i) => (
                  <option key={name} value={i}>
                    {i === 0 ? "00" : String(i).padStart(2, "0")} · {name} (
                    {
                      circuits.filter(
                        (c, j) =>
                          sectorFor(j) === i && campaign.completions[c.id],
                      ).length
                    }
                    /{i === 0 ? 4 : 10})
                  </option>
                ))}
              </select>
            </label>
            <div>
              <span>
                КАМПАНИЯ: {completed} / {circuits.length}
              </span>
              <progress
                aria-label="Восстановлено уровней"
                max={circuits.length}
                value={completed}
              />
              <button
                className={s.textButton}
                onClick={() => setSector(sectorFor(index))}
              >
                К текущему уровню {circuit.number} →
              </button>
            </div>
          </section>
          <nav
            className={`${s.chapters} ${sector === 0 ? s.trainingChapters : ""}`}
            aria-label="Отсеки станции"
          >
            {circuits
              .map((c, i) => ({ c, i }))
              .filter(({ i }) => sectorFor(i) === sector)
              .map(({ c, i }) => (
                <button
                  key={c.id}
                  disabled={!unlocked(campaign, i)}
                  aria-current={c.id === circuit.id ? "step" : undefined}
                  onClick={() => choose(i)}
                >
                  <span>
                    {c.number}
                    {campaign.completions[c.id] ? " ✓" : ""}
                  </span>
                  <b>{c.name}</b>
                  <small>
                    {campaign.completions[c.id]
                      ? "ВОССТАНОВЛЕН"
                      : unlocked(campaign, i)
                        ? "ДОСТУПЕН"
                        : "НЕТ ДОСТУПА"}
                  </small>
                </button>
              ))}
          </nav>
          <div className={s.workspace}>
            <section className={s.console} aria-label="Панель коммутации">
              <div className={s.consoleHeading}>
                <span>
                  <i
                    className={
                      run.status === "tripped" ? s.redLight : s.cyanLight
                    }
                  />{" "}
                  {run.status === "restored"
                    ? "ШТАТНОЕ ПИТАНИЕ"
                    : run.status === "tripped"
                      ? "ЗАЩИТА СРАБОТАЛА"
                      : "НИЗКОВОЛЬТНАЯ ДИАГНОСТИКА"}
                </span>
                <span>
                  СЕТКА {circuit.size} × {circuit.size}
                </span>
              </div>
              <div className={s.readouts}>
                <div>
                  <span>СИСТЕМЫ В ЦЕПИ</span>
                  <b>
                    {systems.length - analysis.missing.length}
                    <small> / {systems.length}</small>
                  </b>
                </div>
                <div
                  className={analysis.demand > circuit.capacity ? s.alarm : ""}
                >
                  <span>РАСЧЁТНАЯ НАГРУЗКА</span>
                  <b>
                    {analysis.demand}
                    <small> / {circuit.capacity} МВт</small>
                  </b>
                  <i>
                    <em
                      style={{
                        width: `${Math.min(100, (analysis.demand / circuit.capacity) * 100)}%`,
                      }}
                    />
                  </i>
                </div>
                <div className={analysis.leaks.length ? s.alarm : ""}>
                  <span>РАЗРЫВЫ ЛИНИИ</span>
                  <b>{analysis.leaks.length.toString().padStart(2, "0")}</b>
                </div>
              </div>
              {circuit.size > 6 && (
                <p className={s.panHint}>
                  ↔ Большая схема: прокручивайте внутри панели. Размер контактов
                  сохранён для точных нажатий.
                </p>
              )}
              <div className={s.boardStage}>
                <div className={s.gridCoordinates} aria-hidden="true">
                  ENGINEERING / POWER DISTRIBUTION
                </div>
                <CircuitBoard
                  circuit={circuit}
                  run={run}
                  analysis={analysis}
                  selected={selected}
                  scanned={scanned}
                  onSelect={selectModule}
                />
              </div>
              <div className={s.legend}>
                <span>
                  <i className={s.cyanLight} />
                  Есть цепь
                </span>
                <span>
                  <i className={s.dimLight} />
                  Нет цепи
                </span>
                <span>
                  <i className={s.redLight} />
                  Разрыв / пробой
                </span>
                <span>
                  <i className={s.amberLight} />
                  Изолятор
                </span>
              </div>
              <p
                className={`${s.message} ${run.status === "tripped" ? s.errorMessage : ""}`}
                role="status"
              >
                {feedback || run.message}
              </p>
              {run.status === "restored" ? (
                <div className={s.success}>
                  <p className={s.eyebrow}>
                    ЭНЕРГОУЗЕЛ {circuit.number} / ONLINE
                  </p>
                  <h2>Питание восстановлено.</h2>
                  <p>
                    {run.moves} действий ·{" "}
                    {run.moves <= circuit.par
                      ? "Точная коммутация"
                      : "Контур стабилен"}{" "}
                    · Срабатываний защиты: {run.trips}
                  </p>
                  <div>
                    {index < circuits.length - 1 ? (
                      <button
                        className={s.primary}
                        onClick={() => choose(index + 1)}
                      >
                        Следующий отсек →
                      </button>
                    ) : (
                      <Link
                        className={s.primary}
                        href="/mini-games"
                        prefetch={false}
                      >
                        Станция спасена · Мини-игры ↗
                      </Link>
                    )}
                    <button
                      className={s.textButton}
                      onClick={() => setConfirm({ type: "restart" })}
                    >
                      Повторить ремонт
                    </button>
                  </div>
                </div>
              ) : (
                <div className={s.powerControls}>
                  <button
                    className={s.primary}
                    onClick={() =>
                      act({ type: run.status === "tripped" ? "reset" : "test" })
                    }
                  >
                    {run.status === "tripped"
                      ? "Сбросить защиту"
                      : "Подать питание"}{" "}
                    <kbd>P</kbd>
                  </button>
                  <button className={s.secondary} onClick={scan}>
                    Сканер разрывов
                  </button>
                </div>
              )}
              <div className={s.toolDock}>
                <button
                  disabled={
                    !module || !rotatable(module) || run.status !== "editing"
                  }
                  onClick={() =>
                    module &&
                    act({ type: "rotate", id: module.id, direction: -1 })
                  }
                >
                  <span>↶</span> Поворот −90°<kbd>F</kbd>
                </button>
                <button
                  disabled={
                    !module || !rotatable(module) || run.status !== "editing"
                  }
                  onClick={() =>
                    module &&
                    act({ type: "rotate", id: module.id, direction: 1 })
                  }
                >
                  <span>↻</span> Поворот +90°<kbd>R</kbd>
                </button>
                <button
                  className={
                    module?.kind === "breaker" || module?.kind === "relay"
                      ? s.isolateTool
                      : ""
                  }
                  disabled={
                    (module?.kind !== "breaker" && module?.kind !== "relay") ||
                    run.status !== "editing"
                  }
                  onClick={() =>
                    module &&
                    act({
                      type: module.kind === "relay" ? "toggle" : "isolate",
                      id: module.id,
                    })
                  }
                >
                  {module?.kind === "relay"
                    ? (run.enabled ?? []).includes(module.id)
                      ? "Выключить реле"
                      : "Включить реле"
                    : module && run.isolated.includes(module.id)
                      ? "Замкнуть ветвь"
                      : "Изолировать ветвь"}
                  <kbd>I</kbd>
                </button>
                <button disabled={!campaign.actions.length} onClick={undo}>
                  Отменить<kbd>Z</kbd>
                </button>
              </div>
              <p className={s.inputHint}>
                Нажатие на модуль — поворот на 90°. На закреплённый узел —
                просмотр. Схемы 7×7 и больше прокручиваются вбок. F / R —
                поворот · I — изолятор / реле · P — питание · Z — отмена.
              </p>
            </section>
            <aside className={s.sidebar} aria-label="Инженерный журнал">
              <section className={s.brief}>
                <p className={s.eyebrow}>АВАРИЙНАЯ ЗАДАЧА / КАНАЛ ЗАШИФРОВАН</p>
                <h2>
                  Каждый контакт
                  <br />
                  имеет значение.
                </h2>
                <p>{circuit.brief}</p>
              </section>
              {index >= 4 && (
                <section className={s.newElements}>
                  <span>НОВЫЕ ЭЛЕМЕНТЫ СЕТИ</span>
                  <p>▷ Диод — проводимость только по стрелке.</p>
                  {index >= 14 && (
                    <p>⏻ Реле — включается отдельно кнопкой I.</p>
                  )}
                  {index >= 34 && (
                    <p>
                      ◎ Передатчик — связь с парой той же буквы через разрыв
                      схемы.
                    </p>
                  )}
                </section>
              )}
              <section className={s.systems}>
                <div className={s.sideHeading}>
                  <span>ОБЯЗАТЕЛЬНЫЕ СИСТЕМЫ</span>
                  <b>
                    {systems.length - analysis.missing.length}/{systems.length}
                  </b>
                </div>
                {systems.map((m) => (
                  <div
                    key={m.id}
                    className={
                      analysis.powered.includes(m.id) ? s.connectedSystem : ""
                    }
                  >
                    <span>{analysis.powered.includes(m.id) ? "✓" : "○"}</span>
                    <div>
                      <b>{m.label}</b>
                      <small>
                        {coordinate(m)} /{" "}
                        {run.status === "restored"
                          ? "ПИТАНИЕ СТАБИЛЬНО"
                          : analysis.powered.includes(m.id)
                            ? "ПОДКЛЮЧЁН"
                            : "ОЖИДАЕТ ПИТАНИЯ"}
                      </small>
                    </div>
                    <strong>
                      {m.demand}
                      <small>МВт</small>
                    </strong>
                  </div>
                ))}
              </section>
              <section className={s.inspector}>
                <p className={s.eyebrow}>ВЫБРАННЫЙ МОДУЛЬ</p>
                {module ? (
                  <>
                    <div className={s.inspectorTitle}>
                      <b>{coordinate(module)}</b>
                      <h3>{module.label}</h3>
                    </div>
                    <p>
                      {module.kind === "diode"
                        ? "Диод проводит ток только по стрелке. Поворот на 180° меняет направление, даже если контакты выглядят одинаково."
                        : module.kind === "relay"
                          ? `Реле ${(run.enabled ?? []).includes(module.id) ? "включено" : "выключено"}. Совместите контакты и нажмите кнопку включения реле (I).`
                          : module.kind === "link"
                            ? `Парный передатчик: второй конец — ${coordinate(circuit.modules.find((m) => m.id === module.peer)!)}. Энергия передаётся между узлами с одинаковой буквой; внешние контакты должны стыковаться.`
                            : module.kind === "breaker"
                              ? `Изолятор ${run.isolated.includes(module.id) ? "разомкнут: ток в ветвь не проходит." : "замкнут: ветвь проводит ток."} Сначала совместите контакты, затем решите, нужно ли отключить ветвь.`
                              : module.kind === "wire"
                                ? "Поворот меняет направление контактов. Светящиеся линии показывают путь диагностического тока."
                                : module.kind === "fault"
                                  ? "Повреждённая шина. Её нельзя безопасно запитывать — отсеките ветвь изолятором."
                                  : module.kind === "drain"
                                    ? `Необязательная нагрузка ${module.demand} МВт. Балласт можно отсечь для экономии мощности.`
                                    : module.kind === "source"
                                      ? `Доступная мощность: ${circuit.capacity} МВт. Все активные контакты должны стыковаться.`
                                      : `Обязательная система. Для запуска нужно ${module.demand} МВт и непрерывная цепь от реактора.`}
                    </p>
                  </>
                ) : (
                  <p>
                    Выберите модуль на схеме. Здесь появятся его назначение и
                    состояние.
                  </p>
                )}
              </section>
              <section className={s.hint}>
                <span>СОВЕТ БОРТОВОГО ИНЖЕНЕРА</span>
                <p>{circuit.tip}</p>
              </section>
              <div className={s.best}>
                <span>ЛУЧШИЙ РЕМОНТ</span>
                <b>
                  {campaign.completions[circuit.id]?.length ?? "—"}
                  <small>действий</small>
                </b>
                <p>
                  Восстановлено уровней: {completed}/{circuits.length}. Отмена
                  доступна без штрафа.
                </p>
              </div>
            </aside>
          </div>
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
        <button onClick={() => setConfirm({ type: "restart" })}>
          Перезапустить отсек
        </button>
        <span>НЕОФИЦИАЛЬНАЯ МИНИ-ИГРА В ДУХЕ ELITE DANGEROUS</span>
      </footer>
      {modalOpen && (
        <div
          className={s.modalBackdrop}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              closeModal();
            }
            if (event.key === "Tab") {
              const buttons =
                modal.current?.querySelectorAll<HTMLButtonElement>(
                  "button:not(:disabled)",
                );
              if (!buttons?.length) return;
              if (
                event.shiftKey &&
                (document.activeElement === buttons[0] ||
                  document.activeElement === modal.current)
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
            ref={modal}
            tabIndex={-1}
            className={s.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="power-modal-title"
          >
            {help ? (
              <>
                <p className={s.eyebrow}>ИНЖЕНЕРНЫЙ ИНСТРУКТАЖ</p>
                <h2 id="power-modal-title">Станции нужен замкнутый контур.</h2>
                <p>
                  Пока вы думаете, ничего не происходит. Диагностика безопасна:
                  настоящая проверка начинается только по команде «Подать
                  питание».
                </p>
                <div className={s.lessons}>
                  {lessons.map(([num, title, text]) => (
                    <article key={num}>
                      <span>{num}</span>
                      <h3>{title}</h3>
                      <p>{text}</p>
                    </article>
                  ))}
                </div>
                <button className={s.primary} onClick={closeModal}>
                  Понятно, к ремонту →
                </button>
              </>
            ) : (
              <>
                <p className={s.eyebrow}>ПОДТВЕРЖДЕНИЕ ОПЕРАЦИИ</p>
                <h2 id="power-modal-title">
                  {confirm?.type === "switch"
                    ? "Сменить отсек?"
                    : "Начать ремонт заново?"}
                </h2>
                <p>
                  Текущая схема и действия будут сброшены. Восстановленные
                  отсеки и лучшие результаты сохранятся.
                  {!canSave && " Нечитаемое сохранение будет заменено новым."}
                </p>
                <div className={s.confirmActions}>
                  <button className={s.primary} onClick={closeModal}>
                    Продолжить ремонт
                  </button>
                  <button
                    className={s.textButton}
                    onClick={() => {
                      setCampaign({
                        ...campaign,
                        circuitId:
                          confirm?.type === "switch"
                            ? circuits[confirm.index].id
                            : campaign.circuitId,
                        actions: [],
                      });
                      setCanSave(true);
                      setEntered(true);
                      setSelected(null);
                      setScanned(null);
                      setFeedback("");
                      setConfirm(null);
                    }}
                  >
                    Подтвердить сброс схемы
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
