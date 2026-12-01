'use client';
import { researchDependencies, isResearchKeystone } from '@/lib/colonialResearchRules';
import type { CSSProperties } from 'react';
import { TECH, type Empire, type Technology } from '@/lib/colonialGalaxy';
import {
  RESEARCH_ORDER,
  RESEARCH_PATHS,
  researchEffect,
  researchRequirements,
} from '@/lib/colonialResearchTree';
import { DEVELOPMENT_BRANCHES } from '@/lib/colonialDevelopmentTree';
import DevelopmentTree from './DevelopmentTree';
import DevelopmentIcon from './DevelopmentIcon';
import styles from './DevelopmentTree.module.css';

export default function ResearchTree({
  profile,
  ownedCount,
  busy,
  onResearch,
}: {
  profile: Empire;
  ownedCount: number;
  busy: boolean;
  onResearch: (tech: Technology) => void;
}) {
  const items = RESEARCH_ORDER.map((id) => ({
    id,
    keystone: isResearchKeystone(id),
    name: TECH[id].name,
    label: RESEARCH_PATHS[id].label,
    icon: id,
    branch: RESEARCH_PATHS[id].branch,
    angle: RESEARCH_PATHS[id].angle,
    rank: profile.tech[id] ?? 0,
    prerequisites: researchDependencies(id, Math.min(TECH[id].max, (profile.tech[id] ?? 0) + 1)).map((d) => ({
      id: d.tech,
      rank: d.rank,
    })),
    max: TECH[id].max,
    available: researchRequirements(profile, ownedCount, id).available,
  }));
  return (
    <DevelopmentTree
      items={items}
      title="Дерево технологий"
      subtitle="Ветви расходятся от центра по фиксированным направлениям. Линии показывают условия внутри ветви, внешние требования — над картой при выборе узла."
    >
      {(item, previewRank, select) => {
        const tech = item.id as Technology,
          rank = profile.tech[tech] ?? 0,
          state = researchRequirements(profile, ownedCount, tech),
          next = rank + 1,
          branch = DEVELOPMENT_BRANCHES[item.branch];
        return (
          <article
            aria-label={`Исследование: ${item.name}`}
            style={{ '--branch': branch.color } as CSSProperties}
          >
            <div className={styles.illustration}>
              <DevelopmentIcon kind={tech} size={52} />
            </div>
            <small className={styles.branchName}>{branch.name}</small>
            <h3>{item.name}</h3>
            {item.keystone && <span className={styles.passiveBadge}>ПАССИВНОЕ ЯДРО</span>}
            <div className={styles.rankHeading}>
              <span>УРОВЕНЬ</span>
              <b>
                {rank} / {item.max}
              </b>
            </div>
            <div className={styles.progress} aria-label={`Уровень ${rank} из ${item.max}`}>
              {Array.from({ length: item.max }, (_, i) => (
                <i key={i} data-filled={i < rank} />
              ))}
            </div>
            <div className={styles.effect}>
              <small>ТЕКУЩИЙ ЭФФЕКТ</small>
              <b>{researchEffect(tech, rank)}</b>
            </div>
            {!state.maxed && (
              <div className={styles.effect}>
                <small>СЛЕДУЮЩИЙ РАНГ · {next}</small>
                <b>{researchEffect(tech, next)}</b>
              </div>
            )}
            {previewRank > 0 && previewRank !== rank && previewRank !== next && (
              <div className={styles.effect}>
                <small>ПРОСМОТР УЗЛА · РАНГ {previewRank}</small>
                <b>{researchEffect(tech, previewRank)}</b>
                <small>
                  {previewRank > next ? 'Сначала изучите предыдущие ранги.' : 'Этот ранг уже изучен.'}
                </small>
              </div>
            )}
            <details className={styles.explanation}>
              <summary>Описание эффекта</summary>
              <p>{TECH[tech].description}</p>
              <p>{RESEARCH_PATHS[tech].purpose}</p>
            </details>
            {state.requirements.length > 0 && (
              <ul className={styles.requirements} aria-label="Условия исследования">
                {state.requirements.map((r) => (
                  <li key={r.label} data-met={r.met}>
                    <span aria-hidden="true">{r.met ? '✓' : '◇'}</span>
                    <span>
                      {r.label}
                      {r.tech && (
                        <button
                          type="button"
                          className={styles.requirementLink}
                          onClick={() => select(r.tech!)}
                        >
                          Открыть направление ↗
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!state.maxed && (
              <div className={styles.price} aria-label="Цена следующего ранга">
                <span>
                  <small>КРЕДИТЫ</small>
                  <b>{state.cost.credits.toLocaleString('ru-RU')}</b>
                </span>
                <span>
                  <small>ИССЛЕДОВАНИЯ</small>
                  <b>{state.cost.data.toLocaleString('ru-RU')}</b>
                </span>
              </div>
            )}
            <button
              type="button"
              className={styles.action}
              disabled={busy || !state.available}
              onClick={() => onResearch(tech)}
            >
              {state.maxed ? 'Максимальный уровень' : busy ? 'Синхронизация…' : 'Исследовать'}
            </button>
            {!state.maxed && !busy && (
              <p className={styles.blocker}>
                {state.available
                  ? `Будет изучен ранг ${next}. Цена списывается только после подтверждения сервером.`
                  : state.requirements.some((r) => !r.met)
                    ? 'Выполните условия исследования, указанные выше.'
                    : `Недостаточно ресурсов: ${state.missing.map(([r, n]) => `${r === 'credits' ? 'кредиты' : 'исследования'} — нужно ${n}, есть ${profile.colony.stock[r as 'credits' | 'data']}`).join('; ')}.`}
              </p>
            )}
            {tech === 'shipyard' && (
              <small>Открытие класса не заменяет стоимость корабля и требования работающей верфи.</small>
            )}
          </article>
        );
      }}
    </DevelopmentTree>
  );
}
