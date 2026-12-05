"use client";

import { bits, rotatable, rotateMask } from "@/lib/emergency-circuit/engine";
import type {
  Analysis,
  Circuit,
  Module,
  Run,
} from "@/lib/emergency-circuit/engine";
import s from "./EmergencyCircuit.module.css";

export const coordinate = (m: { x: number; y: number }) =>
  `${String.fromCharCode(65 + m.x)}${m.y + 1}`;
export function ModuleGlyph({ kind }: { kind: Module["kind"] }) {
  if (kind === "relay")
    return (
      <>
        <path d="M35 50h10m10 0h10m-20 0 10-12" />
        <path d="M39 64h22m-22-28h10" />
      </>
    );
  if (kind === "link")
    return (
      <>
        <circle cx="50" cy="50" r="14" />
        <circle cx="50" cy="50" r="8" strokeDasharray="3 3" />
      </>
    );
  if (kind === "source")
    return (
      <>
        <path d="m50 30 17 10v20L50 70 33 60V40Z" />
        <path
          d="m52 35-9 17h10l-5 13 13-19H50Z"
          fill="currentColor"
          stroke="none"
        />
      </>
    );
  if (kind === "load")
    return (
      <>
        <circle cx="50" cy="50" r="16" />
        <path d="M50 30v19m-8-12a15 15 0 1 0 16 0" />
      </>
    );
  if (kind === "fault")
    return (
      <>
        <path d="m50 31 20 34H30Z" />
        <path d="M50 42v11m0 5v3" strokeWidth="4" />
      </>
    );
  if (kind === "drain")
    return (
      <>
        <path d="M30 50h7l4-11 7 22 7-22 7 22 4-11h6" />
        <path d="M34 29h32m-32 42h32" strokeOpacity=".4" />
      </>
    );
  if (kind === "breaker")
    return (
      <>
        <circle cx="38" cy="50" r="3" />
        <circle cx="62" cy="50" r="3" />
        <path d="m41 49 18-12" />
      </>
    );
  return <circle cx="50" cy="50" r="5" fill="currentColor" stroke="none" />;
}

export default function CircuitBoard({
  circuit,
  run,
  analysis,
  selected,
  scanned,
  preview = false,
  onSelect,
}: {
  circuit: Circuit;
  run: Run;
  analysis: Analysis;
  selected: number | null;
  scanned: number | null;
  preview?: boolean;
  onSelect: (m: Module) => void;
}) {
  const modules = new Map(circuit.modules.map((m) => [m.id, m]));
  const dark = run.status === "tripped";
  return (
    <div
      className={s.boardViewport}
      tabIndex={circuit.size > 6 ? 0 : undefined}
      role={circuit.size > 6 ? "region" : undefined}
      aria-label={circuit.size > 6 ? "Прокручиваемая силовая схема" : undefined}
    >
      <div
        className={`${s.circuitGrid} ${preview ? s.previewGrid : ""}`}
        role="group"
        aria-label={`Силовая схема: ${circuit.name}`}
        style={{
          gridTemplateColumns: `repeat(${circuit.size},minmax(0,1fr))`,
          maxWidth: `${circuit.size * 86}px`,
          minWidth: circuit.size > 6 ? `${circuit.size * 54}px` : undefined,
        }}
      >
        {Array.from({ length: circuit.size * circuit.size }, (_, id) => {
          const m = modules.get(id);
          if (!m)
            return (
              <div key={id} className={s.emptyCell} aria-hidden="true">
                <span>+</span>
              </div>
            );
          const powered = !dark && analysis.powered.includes(m.id),
            isolated = run.isolated.includes(m.id),
            canRotate = rotatable(m),
            mask = rotateMask(m.mask, run.rotations[m.id]);
          const linkName =
            m.kind === "link" ? m.label.replace("Передатчик ", "") : "";
          const label = `${coordinate(m)} · ${m.label}${canRotate ? " · повернуть" : ""}${isolated ? " · изолирован" : ""}${m.kind === "relay" ? ((run.enabled ?? []).includes(m.id) ? " · включено" : " · выключено") : ""}${m.kind === "link" ? ` · пара ${linkName}` : ""}`;
          return (
            <button
              key={id}
              type="button"
              data-module-id={id}
              tabIndex={preview ? -1 : 0}
              aria-label={label}
              aria-pressed={selected === id}
              className={`${s.module} ${s[m.kind]} ${powered ? s.powered : ""} ${isolated ? s.isolated : ""} ${selected === id ? s.selectedModule : ""} ${scanned === id ? s.scanned : ""}`}
              onClick={() => onSelect(m)}
              disabled={preview}
            >
              <span className={s.cellCoordinate}>{coordinate(m)}</span>
              <span className={s.cellType}>
                {m.kind === "source"
                  ? "PWR"
                  : m.kind === "diode"
                    ? "DIO"
                    : m.kind === "relay"
                      ? "RLY"
                      : m.kind === "link"
                        ? `LINK ${linkName}`
                        : m.kind === "load"
                          ? `${m.demand} MW`
                          : m.kind === "fault"
                            ? "ERR"
                            : m.kind === "drain"
                              ? `−${m.demand}`
                              : m.kind === "breaker"
                                ? "ISO"
                                : canRotate
                                  ? "↻"
                                  : "+"}
              </span>
              <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
                {bits.map((bit, d) =>
                  mask & bit ? (
                    <g key={d} transform={`rotate(${d * 90} 50 50)`}>
                      <path
                        d="M50 50V0"
                        stroke="var(--wire-bed)"
                        strokeWidth="12"
                      />
                      <path
                        d="M50 50V0"
                        stroke="currentColor"
                        strokeWidth="3"
                      />
                      <path
                        d="M45 5h10"
                        stroke="currentColor"
                        strokeWidth="2"
                      />
                    </g>
                  ) : null,
                )}
                {analysis.leaks
                  .filter((leak) => leak.id === id)
                  .map((leak) => (
                    <g
                      key={leak.direction}
                      transform={`rotate(${leak.direction * 90} 50 50)`}
                    >
                      <path
                        d="M43 2h14m-11 6h8"
                        stroke="#ff7d55"
                        strokeWidth="3"
                      />
                    </g>
                  ))}
                <rect
                  x="30"
                  y="30"
                  width="40"
                  height="40"
                  rx={m.kind === "wire" ? 20 : 2}
                  fill="var(--node-core)"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
                <g
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {m.kind === "diode" ? (
                    <g
                      transform={`rotate(${bits.findIndex((bit, d) => mask & bit && d !== ((m.input ?? 0) + (run.rotations[m.id] ?? 0)) % 4) * 90} 50 50)`}
                    >
                      <path d="m38 58 12-18 12 18Z" fill="currentColor" />
                      <path d="M38 38h24" />
                    </g>
                  ) : (
                    <ModuleGlyph kind={m.kind} />
                  )}
                  {m.kind === "relay" && (run.enabled ?? []).includes(m.id) && (
                    <path d="M43 50h14" strokeWidth="4" />
                  )}
                </g>
                {m.kind === "breaker" && !isolated && (
                  <path d="M40 50h20" stroke="currentColor" strokeWidth="3" />
                )}
                {isolated && (
                  <path
                    d="M28 73h44"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                )}
              </svg>
              <span className={s.cellState}>
                {m.kind === "relay"
                  ? (run.enabled ?? []).includes(m.id)
                    ? "РЕЛЕ ВКЛЮЧЕНО"
                    : "РЕЛЕ ВЫКЛЮЧЕНО"
                  : m.kind === "link"
                    ? `КАНАЛ ${linkName}`
                    : m.kind === "diode"
                      ? "ПО СТРЕЛКЕ"
                      : isolated
                        ? "РАЗОМКНУТ"
                        : m.kind === "fault"
                          ? "ПРОБОЙ"
                          : m.kind === "drain"
                            ? "БАЛЛАСТ"
                            : m.kind === "source"
                              ? "РЕАКТОР"
                              : m.kind === "load"
                                ? powered
                                  ? "КОНТАКТ"
                                  : "НЕТ ЦЕПИ"
                                : powered
                                  ? "ЛИНИЯ АКТИВНА"
                                  : "СИЛОВАЯ ШИНА"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
