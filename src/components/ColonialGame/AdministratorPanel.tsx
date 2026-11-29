'use client';
import BuildingIcon from './BuildingIcon';
import {
  administratorStatus,
  ADMINISTRATION_SHIFTS,
  systemName,
  type Empire,
  type EmpireCommand,
  type SectorState,
} from '@/lib/colonialGalaxy';
import { actionError, RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';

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
  if (!profile.tech.administration) return null;
  const admin = administratorStatus(profile, owned);
  const toggleError =
    admin.site >= 0 ? actionError(profile.colony, { type: 'toggle', site: admin.site }) : null;
  return (
    <section
      aria-label="Компьютерный администратор"
      style={{ border: '1px solid #4c5d62', padding: 14, margin: '12px 0' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <BuildingIcon kind="dataCenter" />
        <h2>Компьютерный администратор</h2>
      </div>
      <p>
        {admin.reason ||
          (admin.progress >= ADMINISTRATION_SHIFTS && !admin.affordable
            ? 'Ожидает материалы для улучшения'
            : 'Развивает инфраструктуру ваших форпостов')}
      </p>
      <p>
        Прогресс: {admin.progress} / {ADMINISTRATION_SHIFTS} рабочих смен. Одно улучшение за час работы.
      </p>
      <progress
        aria-label="Прогресс администратора"
        value={admin.progress}
        max={ADMINISTRATION_SHIFTS}
        style={{ width: '100%' }}
      />
      {admin.target && (
        <p>
          Следующий: {systemName(admin.target.id, names)} · инфраструктура {admin.target.development ?? 1} →{' '}
          {(admin.target.development ?? 1) + 1}/3.
          <br />
          Стоимость улучшения:{' '}
          {(Object.keys(admin.cost) as Resource[])
            .map((k) => `${admin.cost[k]} ${RESOURCE_NAMES[k].toLocaleLowerCase('ru')}`)
            .join(' · ')}
          .
        </p>
      )}
      <p>
        Дата-центр: 10 энергии, 1 снабжение и 4 кредита за смену, даже при ожидании. Только свои владения,
        максимум III; выбирает наименее развитые. При простое прогресс сохраняется.
      </p>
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
    </section>
  );
}
