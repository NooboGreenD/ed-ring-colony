'use client';
import { autoExpansionRules, type Empire, type EmpireCommand } from '@/lib/colonialGalaxy';
import { EXPANSION_WAVE } from '@/lib/colonialCapacity';
import DevelopmentIcon from './DevelopmentIcon';
import { AutomationDiagram, AutomationUpgrade } from './AutomationVisuals';
import styles from './Automation.module.css';
export default function ExpansionPanel({
  profile,
  ownedCount,
  busy,
  enabled,
  onToggle,
  send,
}: {
  profile: Empire;
  ownedCount: number;
  busy: boolean;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  send: (c: EmpireCommand) => void;
}) {
  const rules = autoExpansionRules(profile),
    unlocked = profile.tech.expansion > 0;
  return (
    <section className={styles.panel} aria-label="Автономная экспансия">
      <header className={styles.header}>
        <DevelopmentIcon kind="expansion" size={40} decorative />
        <div>
          <small>АВТОМАТИЗАЦИЯ / ТЕРРИТОРИИ</small>
          <h2>Автономная экспансия</h2>
        </div>
        <span className={styles.lamp} data-running={unlocked && enabled} />
      </header>
      <AutomationDiagram
        progress={profile.expansionProgress ?? 0}
        interval={rules.interval}
        active={unlocked && enabled}
        kind="expansion"
      />
      {!!profile.skills?.expansionBoom && (
        <p>
          Бум экспансии: до <b>{EXPANSION_WAVE[profile.skills.expansionBoom]}</b> систем
          одновременно · {profile.expansionBoomProgress ?? 0}/6 рабочих циклов. Каждая колония
          оплачивается отдельно.
        </p>
      )}
      <div className={styles.metrics}>
        <span>
          <b>{rules.interval}</b>смен / колония
        </span>
        <span>
          <b>−{rules.discount}%</b>стоимость
        </span>
        <span>
          <b>{rules.development} / 3</b>инфраструктура
        </span>
      </div>
      <p className={styles.status}>
        {!unlocked
          ? 'Нужно освоить 8 систем и исследовать экспансию'
          : enabled
            ? 'Поиск свободного соседнего маршрута'
            : 'Автоэкспансия приостановлена'}
      </p>
      {unlocked && (
        <label className={styles.toggle}>
          Автоэкспансия · {enabled ? 'включена' : 'пауза'}
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy}
            onChange={(e) => onToggle(e.target.checked)}
          />
        </label>
      )}
      <div className={styles.upgrades}>
        {!unlocked && (
          <AutomationUpgrade
            profile={profile}
            tech="expansion"
            ownedCount={ownedCount}
            busy={busy}
            send={send}
          />
        )}
        {(['expansionDrive', 'colonyLogistics', 'colonyFabrication'] as const).map((tech) => (
          <AutomationUpgrade
            key={tech}
            profile={profile}
            tech={tech}
            ownedCount={ownedCount}
            busy={busy}
            send={send}
          />
        ))}
      </div>
      <details>
        <summary>Маршруты и ограничения</summary>
        <p>
          Основание происходит по серверным сменам, в том числе вне игры, за обычные материалы с
          исследованной скидкой. Только соседние нейтральные системы без соперников рядом; стартовые
          маяки исключены. При нехватке материалов или безопасного маршрута прогресс ждёт. Ручные
          приказы и длительность смен не ускоряются.
        </p>
      </details>
    </section>
  );
}
