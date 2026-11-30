import type { CSSProperties } from 'react';
import { autoExpansionRules, type Empire } from '@/lib/colonialGalaxy';
import { empireSkillPoints } from '@/lib/colonialEmpireSkills';
import DevelopmentIcon from './DevelopmentIcon';
import styles from './Galaxy.module.css';

export default function ColonyCommandDeck({
  profile,
  owned,
  onNavigate,
}: {
  profile: Empire;
  owned: number;
  onNavigate: (view: 'galaxy' | 'research' | 'navy') => void;
}) {
  const rules = autoExpansionRules(profile),
    progress = Math.min(rules.interval, profile.expansionProgress ?? 0);
  return (
    <section className={styles.commandDeck} aria-label="Пульт колонии">
      <div className={styles.orbitalSchematic} aria-hidden="true">
        <svg viewBox="0 0 400 300">
          <defs>
            <radialGradient id="colony-world">
              <stop stopColor="#679ba6" />
              <stop offset=".55" stopColor="#264d60" />
              <stop offset="1" stopColor="#091421" />
            </radialGradient>
          </defs>
          <ellipse cx="200" cy="150" rx="180" ry="56" transform="rotate(-25 200 150)" />
          <ellipse cx="200" cy="150" rx="164" ry="104" transform="rotate(25 200 150)" />
          <circle cx="200" cy="150" r="76" fill="url(#colony-world)" />
          <path
            d="m157 99 30 12 7 22-26 16 11 25-17 19-22-26 9-23-12-17zm58 42 26-22 23 19-4 33-23 10-12 31-13-18 10-26z"
            fill="#6fafa466"
            stroke="none"
          />
          <path
            d="M129 150h142m-71-76c-49 36-49 116 0 152m0-152c49 36 49 116 0 152m-63-112c29 18 97 18 126 0m-126 72c29-18 97-18 126 0"
            opacity=".25"
          />
          <circle cx="58" cy="215" r="7" />
          <circle cx="342" cy="85" r="7" />
          <circle cx="92" cy="61" r="5" />
          <path d="m330 70 22 6 3 24-22-6zM42 208l12-7 17 17-13 8z" />
          <text x="15" y="278">
            PIONEER / ORBITAL LINK
          </text>
          <text x="278" y="27">
            SYS. 001
          </text>
        </svg>
      </div>
      <div className={styles.deckContent}>
        <small>ЦЕНТР УПРАВЛЕНИЯ / СМЕНА {profile.colony.cycle}</small>
        <h2>Ваш следующий горизонт</h2>
        <div className={styles.deckActions}>
          <button type="button" onClick={() => onNavigate('galaxy')}>
            <DevelopmentIcon kind="expansion" size={32} decorative />
            <span>
              <b>{owned} систем</b>
              <small>Карта владений ↗</small>
            </span>
          </button>
          <button type="button" onClick={() => onNavigate('research')}>
            <DevelopmentIcon kind="scienceNexus" size={32} decorative />
            <span>
              <b>{empireSkillPoints(profile)} очков</b>
              <small>Дерево развития ↗</small>
            </span>
          </button>
          <button type="button" onClick={() => onNavigate('navy')}>
            <DevelopmentIcon kind="fleet" size={32} decorative />
            <span>
              <b>Орбитальный флот</b>
              <small>Корабли и командиры ↗</small>
            </span>
          </button>
        </div>
        <div className={styles.expansionStrip}>
          <span
            className={styles.expansionPulse}
            data-on={!!profile.tech.expansion && !profile.expansionPaused}
          />
          <b>
            {!profile.tech.expansion
              ? 'Автоэкспансия закрыта'
              : profile.expansionPaused
                ? 'Автоэкспансия на паузе'
                : 'Автоэкспансия активна'}
          </b>
          {!!profile.tech.expansion && (
            <>
              <span
                className={styles.expansionTrack}
                role="progressbar"
                aria-label="Прогресс автоэкспансии"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={rules.interval}
                style={
                  {
                    '--progress': `${(progress / rules.interval) * 100}%`,
                  } as CSSProperties
                }
              >
                <i />
              </span>
              <span>
                {progress}/{rules.interval}
              </span>
            </>
          )}
          <button type="button" onClick={() => onNavigate('research')} aria-label="Настроить автоэкспансию">
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="10" cy="10" r="5"/><path d="M10 1v5m0 8v5M1 10h5m8 0h5"/></svg>
          </button>
        </div>
      </div>
    </section>
  );
}
