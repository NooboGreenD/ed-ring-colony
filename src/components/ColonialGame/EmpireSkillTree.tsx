'use client';
import { FRONTIER_SKILLS } from '@/lib/colonialFrontier';
import type { Empire } from '@/lib/colonialGalaxy';
import {
  EMPIRE_SKILLS,
  isSkillKeystone,
  empireSkillPoints,
  empireSkillRequirements,
  empireSkillEffect,
  skillDependencies,
  skillRank,
  type EmpireSkill,
} from '@/lib/colonialEmpireSkills';
import type { DevelopmentBranch } from '@/lib/colonialDevelopmentTree';
import DevelopmentTree from './DevelopmentTree';
import DevelopmentIcon from './DevelopmentIcon';
import styles from './DevelopmentTree.module.css';
const paths: Record<EmpireSkill, { angle: number; branch: DevelopmentBranch; label: string[] }> = {
  ...Object.fromEntries(Object.entries(FRONTIER_SKILLS).map(([id, m], i) => [id, { angle: 180 + i, branch: m.branch, label: [m.name] }])) as Record<keyof typeof FRONTIER_SKILLS, {angle: number; branch: DevelopmentBranch; label: string[]}>,
  magnate: { angle: -102, branch: 'civil', label: ['Колониальный', 'магнат'] },
  fabricator: { angle: -20, branch: 'industry', label: ['Мастер', 'сборки'] },
  logistician: {
    angle: 120,
    branch: 'expedition',
    label: ['Единая сеть', 'снабжения'],
  },
  quartermaster: { angle: -165, branch: 'civil', label: ['Интендант'] },
  financier: { angle: -135, branch: 'civil', label: ['Финансовый', 'управляющий'] },
  expansionBoom: { angle: -100, branch: 'civil', label: ['Бум', 'экспансии'] },
  governor: { angle: -105, branch: 'civil', label: ['Колониальный', 'управляющий'] },
  scientist: { angle: -75, branch: 'civil', label: ['Научный', 'куратор'] },
  metallurgist: { angle: -45, branch: 'industry', label: ['Мастер', 'металлургии'] },
  engineer: { angle: -15, branch: 'industry', label: ['Аварийный', 'инженер'] },
  navigator: { angle: 15, branch: 'navy', label: ['Астрокартограф'] },
  tactician: { angle: 45, branch: 'navy', label: ['Тактик', 'спасения'] },
  pathfinder: { angle: 75, branch: 'expedition', label: ['Руководитель', 'экспедиций'] },
  provisioner: { angle: 105, branch: 'expedition', label: ['Экспедиционный', 'интендант'] },
  scavenger: { angle: 135, branch: 'expedition', label: ['Искатель', 'ценностей'] },
  dispatcher: { angle: 165, branch: 'expedition', label: ['Диспетчер', 'экспедиций'] },
};
export default function EmpireSkillTree({
  profile,
  busy,
  onLearn,
}: {
  profile: Empire;
  busy: boolean;
  onLearn: (skill: EmpireSkill) => void;
}) {
  const points = empireSkillPoints(profile);
  const items = (Object.keys(paths) as EmpireSkill[])
    .sort((a, b) => paths[a].angle - paths[b].angle)
    .map((id) => ({
      id,
      keystone: isSkillKeystone(id),
      name: EMPIRE_SKILLS[id].name,
      icon: id,
      ...paths[id],
      rank: skillRank(profile, id),
      max: EMPIRE_SKILLS[id].max,
      available: empireSkillRequirements(profile, id).available,
      prerequisites: skillDependencies(id).map((d) => ({
        id: d.skill,
        rank: d.rank,
      })),
    }));
  return (
    <DevelopmentTree
      items={items}
      title="Навыки координатора"
      coreLabel="КООРДИНАТОР"
      subtitle={`Очков навыков: ${points}. 200 XP = 1 очко. Крупные узлы — постоянные специализации.`}
    >
      {(item, preview, select) => {
        const skill = item.id as EmpireSkill,
          state = empireSkillRequirements(profile, skill);
        return (
          <article aria-label={`Навык координатора: ${item.name}`}>
            <div className={styles.illustration}>
              <DevelopmentIcon kind={skill} size={52} />
            </div>
            <small className={styles.branchName}>СПЕЦИАЛИЗАЦИЯ КООРДИНАТОРА</small>
            <h3>{item.name}</h3>
            {item.keystone && <span className={styles.passiveBadge}>ПАССИВНАЯ СПЕЦИАЛИЗАЦИЯ</span>}
            <details className={styles.explanation}>
              <summary>Описание эффекта</summary>
              <p>{EMPIRE_SKILLS[skill].description}</p>
            </details>
            <div className={styles.rankHeading}>
              <span>РАНГ</span>
              <b>
                {state.rank} / {item.max}
              </b>
            </div>
            <div className={styles.progress} aria-label={`Ранг ${state.rank} из ${item.max}`}>
              {Array.from({ length: item.max }, (_, i) => (
                <i key={i} data-filled={i < state.rank} />
              ))}
            </div>
            <div className={styles.effect}>
              <small>ТЕКУЩИЙ ЭФФЕКТ</small>
              <b>{empireSkillEffect(skill, state.rank)}</b>
            </div>
            {!state.maxed && (
              <div className={styles.effect}>
                <small>СЛЕДУЮЩИЙ РАНГ · {state.rank + 1}</small>
                <b>{empireSkillEffect(skill, state.rank + 1)}</b>
              </div>
            )}
            {preview > state.rank + 1 && (
              <div className={styles.effect}>
                <small>ПРОСМОТР РАНГА {preview}</small>
                <b>{empireSkillEffect(skill, preview)}</b>
                <small>Сначала изучите предыдущие ранги.</small>
              </div>
            )}
            {!state.maxed && (
              <ul className={styles.requirements} aria-label="Условия навыка">
                {state.requirements.map((r) => (
                  <li key={r.label} data-met={r.met}>
                    <span aria-hidden="true">{r.met ? '✓' : '◇'}</span>
                    {r.label}
                  </li>
                ))}
              </ul>
            )}
            {skillDependencies(skill).map((d) => (
              <button
                key={d.skill}
                type="button"
                className={styles.requirementLink}
                onClick={() => select(d.skill)}
              >
                Открыть: {EMPIRE_SKILLS[d.skill].name} ↗
              </button>
            ))}
            <div className={styles.price}>
              <span>
                <small>ЦЕНА РАНГА</small>
                <b>{state.maxed ? '—' : '1 очко'}</b>
              </span>
              <span>
                <small>ДОСТУПНО</small>
                <b>{points}</b>
              </span>
            </div>
            <button
              className={styles.action}
              type="button"
              disabled={busy || !state.available}
              onClick={() => onLearn(skill)}
            >
              {state.maxed ? 'Максимальный ранг' : busy ? 'Синхронизация…' : 'Изучить навык · 1 очко'}
            </button>
            {!state.maxed && (
              <p className={styles.blocker}>
                {points < 1
                  ? 'Нужно очко навыков. Получайте опыт за развитие колонии, исследования и экспедиции.'
                  : state.requirements.some((r) => !r.met)
                    ? 'Выполните указанные условия.'
                    : 'После подтверждения сервера будет потрачено одно очко. Эффекты действуют для следующих смен, боевых приказов и новых отправлений.'}
              </p>
            )}
          </article>
        );
      }}
    </DevelopmentTree>
  );
}
