'use client';
import { TECH, type Empire, type EmpireCommand, type Technology } from '@/lib/colonialGalaxy';
import { researchRequirements, researchEffect } from '@/lib/colonialResearchTree';
import { RESOURCE_NAMES, type Resource, type Stock } from '@/lib/colonialGame';
import DevelopmentIcon from './DevelopmentIcon';
import ResourceIcon from './ResourceIcon';
import styles from './Automation.module.css';

export function AutomationCost({ cost }: { cost: Partial<Stock> }) {
  return (
    <div className={styles.cost} aria-label="Стоимость улучшения">
      {Object.entries(cost).map(([k, n]) => (
        <span
          key={k}
          title={RESOURCE_NAMES[k as Resource]}
          aria-label={`${n} ${RESOURCE_NAMES[k as Resource]}`}
        >
          <ResourceIcon kind={k as Resource} size={17} decorative />
          {n}
        </span>
      ))}
    </div>
  );
}
export function AutomationUpgrade({
  profile,
  tech,
  ownedCount,
  busy,
  send,
}: {
  profile: Empire;
  tech: Technology;
  ownedCount: number;
  busy: boolean;
  send: (c: EmpireCommand) => void;
}) {
  const state = researchRequirements(profile, ownedCount, tech),
    rank = profile.tech[tech] ?? 0;
  return (
    <article className={styles.upgrade} aria-label={`Модернизация: ${TECH[tech].name}`}>
      <div className={styles.upgradeTop}>
        <DevelopmentIcon kind={tech} size={34} decorative />
        <div>
          <b>{TECH[tech].name}</b>
          <div className={styles.ranks} role="img" aria-label={`Ранг ${rank} из ${TECH[tech].max}`}>
            {Array.from({ length: TECH[tech].max }, (_, i) => (
              <i key={i} data-learned={i < rank} />
            ))}
          </div>
        </div>
        <button
          type="button"
          disabled={busy || !state.available}
          aria-label={`${state.maxed ? 'Завершено' : 'Улучшить'}: ${TECH[tech].name}`}
          onClick={() => send({ op: 'research', tech })}
        >
          {state.maxed ? '✓' : `+ ${rank + 1}`}
        </button>
      </div>
      {!state.maxed && <AutomationCost cost={state.cost} />}
      <details>
        <summary>Эффект и условия</summary>
        <p>{TECH[tech].description}</p>
        <p>{researchEffect(tech, rank)}</p>
        {state.requirements.map((r, i) => (
          <div key={i}>
            {r.met ? '✓' : '◇'} {r.label}
          </div>
        ))}
        {!!state.missing.length && <p>Недостаточно ресурсов</p>}
      </details>
    </article>
  );
}
export function AutomationDiagram({
  progress,
  interval,
  active,
  kind,
}: {
  progress: number;
  interval: number;
  active: boolean;
  kind: 'expansion' | 'administration';
}) {
  const filled = Math.min(interval, progress),
    r = 53,
    circumference = 2 * Math.PI * r;
  return (
    <svg
      className={styles.diagram}
      viewBox="0 0 400 180"
      role="img"
      aria-label={`${kind === 'expansion' ? 'Автоэкспансия' : 'Администратор'}: ${filled} из ${interval} рабочих смен`}
    >
      <defs>
        <linearGradient id={`automation-${kind}`}>
          <stop stopColor="#8ec7d4" />
          <stop offset="1" stopColor="#d6ba80" />
        </linearGradient>
      </defs>
      <path
        d="M25 90H132m136 0h107M50 50h48l25 25m154 30 25 25h48"
        fill="none"
        stroke="#51717e"
        strokeDasharray="4 7"
      />
      <circle cx="200" cy="90" r="72" fill="#10232d" stroke="#476672" />
      <circle cx="200" cy="90" r={r} fill="none" stroke="#2c4553" strokeWidth="7" />
      <circle
        cx="200"
        cy="90"
        r={r}
        fill="none"
        stroke={`url(#automation-${kind})`}
        strokeWidth="7"
        strokeDasharray={`${(circumference * filled) / interval} ${circumference}`}
        transform="rotate(-90 200 90)"
      />
      <text x="200" y="88" textAnchor="middle" fill="#ecd19d" fontSize="28">
        {filled} / {interval}
      </text>
      <text x="200" y="108" textAnchor="middle" fill="#9dbbc6" fontSize="10">
        РАБОЧИХ СМЕН
      </text>
      {Array.from({ length: interval }, (_, i) => {
        const a = (i * 2 * Math.PI) / interval - Math.PI / 2;
        return (
          <circle
            key={i}
            cx={200 + Math.cos(a) * 72}
            cy={90 + Math.sin(a) * 72}
            r="4"
            fill={i < filled ? '#d6ba80' : '#476672'}
          />
        );
      })}
      {kind === 'expansion' ? (
        <g fill="#172d39" stroke="#9fbfca">
          <circle cx="60" cy="90" r="16" />
          <circle cx="340" cy="90" r="21" />
          <path d="M329 90h22m-11-11v22M75 90h29l10-12m-10 12 10 12" />
        </g>
      ) : (
        <g fill="#172d39" stroke="#9fbfca">
          <rect x="43" y="72" width="34" height="36" rx="5" />
          <path d="M48 83h24m-24 8h24m-24 8h14M321 108V85l19-14 19 14v23zM332 108V92h16v16" />
        </g>
      )}
      <text x="200" y="177" textAnchor="middle" fill={active ? '#91d8b9' : '#b5a58e'} fontSize="10">
        {active ? 'СИСТЕМА АКТИВНА' : 'ОЖИДАНИЕ'}
      </text>
    </svg>
  );
}
