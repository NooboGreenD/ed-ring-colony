'use client';
import BuildingIcon from './BuildingIcon';
import DevelopmentIcon from './DevelopmentIcon';
import {
  administratorStatus,
  systemName,
  type Empire,
  type EmpireCommand,
  type SectorState,
} from '@/lib/colonialGalaxy';
import { actionError } from '@/lib/colonialGame';
import { AutomationDiagram, AutomationCost, AutomationUpgrade } from './AutomationVisuals';
import styles from './Automation.module.css';

export default function AdministratorPanel({
  profile,
  owned,
  names,
  busy,
  send,
}: {
  profile: Empire;
  owned: Pick<SectorState, 'id' | 'development'>[];
  names: Record<number, string>;
  busy: boolean;
  send: (command: EmpireCommand) => void;
}) {
  const admin = administratorStatus(profile, owned),
    work = admin.work;
  const toggleError =
    admin.site >= 0 ? actionError(profile.colony, { type: 'toggle', site: admin.site }) : null;
  return (
    <section className={styles.panel} aria-label="Компьютерный администратор">
      <header className={styles.header}>
        <BuildingIcon kind="dataCenter" />
        <div>
          <small>АВТОМАТИЗАЦИЯ / РАЗВИТИЕ</small>
          <h2>Компьютерный администратор</h2>
        </div>
        <span className={styles.lamp} data-running={admin.running} />
      </header>
      <AutomationDiagram
        progress={admin.progress}
        interval={admin.rules.interval}
        active={admin.running}
        kind="administration"
      />
      <div className={styles.metrics}>
        <span>
          <b>{admin.rules.interval}</b>смен / работа
        </span>
        <span>
          <b>{admin.rules.districtLimit} / 3</b>ранг районов
        </span>
        <span>
          <b>{admin.rules.buildingLimit} / 5</b>уровень зданий
        </span>
      </div>
      <progress
        aria-label="Прогресс администратора"
        value={Math.min(admin.progress, admin.rules.interval)}
        max={admin.rules.interval}
        style={{ width: '100%', accentColor: '#a5c7cc' }}
      />
      <p className={styles.status} role="status">
        {admin.reason ||
          (!admin.affordable ? 'Ожидает материалы для улучшения' : 'Очередь развития активна')}
      </p>
      {work && (
        <div className={styles.target}>
          <DevelopmentIcon
            kind={
              work.kind === 'building'
                ? 'engineering'
                : work.kind === 'district'
                  ? 'administrationBuilding'
                  : 'administration'
            }
            size={32}
            decorative
          />
          <div>
            <b>{work.kind === 'building' ? 'Домашняя колония' : systemName(work.id, names)}</b>
            <small>{work.name} · следующая работа</small>
          </div>
          <strong>
            {work.rank} → {work.rank + 1}/{work.limit}
          </strong>
        </div>
      )}
      {work && <AutomationCost cost={work.cost} />}
      {admin.site >= 0 && (
        <button
          type="button"
          disabled={busy || !!toggleError}
          title={toggleError ?? undefined}
          onClick={() => send({ op: 'action', action: { type: 'toggle', site: admin.site } })}
        >
          {profile.colony.enabled[admin.site] ? 'Отключить дата-центр' : 'Включить дата-центр'}
        </button>
      )}
      <div className={styles.upgrades}>
        {!profile.tech.administration && (
          <AutomationUpgrade
            profile={profile}
            tech="administration"
            ownedCount={owned.length}
            busy={busy}
            send={send}
          />
        )}
        <AutomationUpgrade
          profile={profile}
          tech="administrationSpeed"
          ownedCount={owned.length}
          busy={busy}
          send={send}
        />
        <AutomationUpgrade
          profile={profile}
          tech="administrationBuilding"
          ownedCount={owned.length}
          busy={busy}
          send={send}
        />
      </div>
      <details>
        <summary>Очередь и обслуживание</summary>
        <p>
          Сначала инфраструктура своих форпостов до III; затем, после исследования строительства,
          районы и включённые здания домашней колонии с наименьшим рангом. Не более одной работы за
          цикл, только за материалы. Дата-центр и законсервированные здания не улучшаются.
        </p>
        <p>
          Дата-центр: 10 энергии, 1 снабжение и 4 кредита за смену, даже при ожидании. Нужна
          целостность от 40%. При простое прогресс сохраняется. Новые домашние здания не
          размещаются. Следующие работы станут доступны после исследования или ручного
          строительства.
        </p>
      </details>
    </section>
  );
}
