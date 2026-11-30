import type { CSSProperties } from 'react';
import type { Empire } from '@/lib/colonialGalaxy';
import { coordinatorProgress } from '@/lib/colonialCoordinatorProgress';
import { empireSkillPoints } from '@/lib/colonialEmpireSkills';
import styles from './CoordinatorProgress.module.css';

export default function CoordinatorProgress({
  profile,
  compact = false,
  onSkills,
}: {
  profile: Empire;
  compact?: boolean;
  onSkills: () => void;
}) {
  const p = coordinatorProgress(profile),
    points = empireSkillPoints(profile);
  const percentage = `${p.percent.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`;
  const description = `Уровень ${p.level}. ${p.earned} из ${p.span} XP. До уровня ${p.nextLevel} осталось ${p.remaining} XP.`;
  const style = { '--career-progress': `${p.percent}%` } as CSSProperties;
  if (compact)
    return (
      <button
        type="button"
        className={styles.compact}
        style={style}
        aria-label={`${description} Открыть развитие.`}
        onClick={onSkills}
      >
        <span>
          УРОВЕНЬ <b>{p.level}</b>
          <small>ещё {p.remaining} XP</small>
        </span>
        <i className={styles.miniTrack} aria-hidden="true">
          <i />
        </i>
      </button>
    );
  return (
    <section className={styles.card} aria-label="Прогресс координатора" style={style}>
      <div className={styles.emblem} aria-hidden="true">
        <svg viewBox="0 0 100 112" fill="none">
          <path d="M50 3 95 29v54l-45 26L5 83V29Z" />
          <path d="M50 12 87 34v44l-37 22-37-22V34Z" />
          <path d="m37 24 13-7 13 7M37 88l13 7 13-7" />
        </svg>
        <span>УР.</span>
        <strong>{p.level}</strong>
      </div>
      <div className={styles.content}>
        <div className={styles.heading}>
          <div>
            <small>КАРЬЕРА КООРДИНАТОРА</small>
            <h2>
              Уровень {p.level} <span>→ {p.nextLevel}</span>
            </h2>
          </div>
          <span className={styles.percent}>{percentage}</span>
        </div>
        <div
          className={styles.track}
          role="progressbar"
          aria-label="Опыт координатора до следующего уровня"
          aria-valuemin={0}
          aria-valuemax={p.span}
          aria-valuenow={p.earned}
          aria-valuetext={description}
        >
          <i className={styles.fill} />
          <span className={styles.ticks} aria-hidden="true" />
        </div>
        <div className={styles.metrics}>
          <span>
            <b>{p.earned}</b> / {p.span} XP <small>на этом уровне</small>
          </span>
          <span>
            До уровня {p.nextLevel}: <b>{p.remaining} XP</b>
          </span>
        </div>
        <p className={styles.total}>
          Всего опыта: {profile.xp.toLocaleString('ru-RU')} XP · Прогресс без предела уровней
        </p>
      </div>
      <div className={styles.reward} data-available={points > 0}>
        <small>ОЧКИ НАВЫКОВ</small>
        <strong>
          {points}
          <span>доступно</span>
        </strong>
        <p>Следующий уровень: +1 очко</p>
        <button type="button" onClick={onSkills}>
          Открыть навыки <span aria-hidden="true">↗</span>
        </button>
      </div>
    </section>
  );
}
