'use client';
import { useState } from 'react';
import { freshExploration, scoutCapacity, SCOUT_COST } from '@/lib/colonialExploration';
import { systemName, type Empire, type EmpireCommand, type PublicSector } from '@/lib/colonialGalaxy';
import { shipyardOperational } from '@/lib/colonialFleet';
import { industryColony } from '@/lib/colonialIndustry';
import styles from './Navy.module.css';
const status = {
  building: 'Строится',
  idle: 'Ожидает приказа',
  exploring: 'Исследует карту',
  returning: 'Возвращается на ремонт',
  repair: 'Ремонтируется',
};
export default function ExplorationPanel({
  profile,
  sectors,
  selected,
  names,
  busy,
  send,
  onMap,
}: {
  profile: Empire;
  sectors: PublicSector[];
  selected: number;
  names: Record<number, string>;
  busy: boolean;
  send: (c: EmpireCommand) => void;
  onMap: (id?: number) => void;
}) {
  const owned = sectors.filter((s) => s.relation === 'own'),
    [base, setBase] = useState(owned.some((s) => s.id === selected) ? selected : (owned[0]?.id ?? -1));
  const e = profile.exploration ?? freshExploration(),
    capacity = scoutCapacity(profile),
    ready = !!profile.tech.shipyard && shipyardOperational(industryColony(profile));
  return (
    <section className={styles.console} aria-label="Исследовательский корпус">
      <header className={styles.heading}>
        <div>
          <small>РАЗВЕДКА / ЭКСПАНСИЯ</small>
          <h2>Исследовательские корабли</h2>
        </div>
        <b>
          {e.ships.length} / {capacity}
        </b>
      </header>
      <div className={styles.stats}>
        <span>
          <small>Исследовано систем</small>
          <b>{e.surveyed.length}</b>
        </span>
        <span>
          <small>Пиратских позиций</small>
          <b>{e.knownPirates.length}</b>
        </span>
        <span>
          <small>Потеряно кораблей</small>
          <b>{e.lost}</b>
        </span>
      </div>
      <p>
        Один переход строго по соединению за экономическую смену (10 минут). Автопилот предпочитает
        неисследованные системы без колоний и аванпостов и обходит известные пиратские позиции. Карта
        постепенно раскрывается в радиусе одного перехода от исследователя; сведения сохраняются.
      </p>
      <p>
        Основание форпоста в посещённой исследователем системе на 30% дешевле. При встрече с пиратами: 15%
        уйти от преследования и вернуться по маршруту в ближайшую свою колонию на 2 смены ремонта; иначе
        корабль погибает.
      </p>
      <div className={styles.actions}>
        <label>
          Верфь в колонии{' '}
          <select
            aria-label="База постройки исследователя"
            value={base}
            onChange={(ev) => setBase(Number(ev.target.value))}
          >
            {owned.map((s) => (
              <option key={s.id} value={s.id}>
                {systemName(s.id, names)}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={
            busy ||
            !ready ||
            !owned.some((s) => s.id === base) ||
            e.ships.length >= capacity ||
            Object.entries(SCOUT_COST).some(
              ([k, v]) => profile.colony.stock[k as keyof typeof SCOUT_COST] < v,
            )
          }
          onClick={() => send({ op: 'scoutBuild', sector: base })}
        >
          Построить исследовательский корабль
        </button>
        <button onClick={() => onMap()}>Отслеживать на карте ↗</button>
      </div>
      <small>
        420 кредитов · 60 сплавов · 35 компонентов · 25 снабжения. Постройка: 2 рабочие смены верфи. Лимит 1 →
        4 → 7 → 10: отдельная ветка «Исследовательский корпус» в доктринах.{' '}
        {!ready && 'Нужны работающая верфь и корабельная архитектура I.'}
      </small>
      <div className={styles.cards}>
        {e.ships.map((ship) => (
          <article key={ship.id} className={styles.card} data-scout-id={ship.id}>
            <h3>⌕ Исследователь №{ship.id}</h3>
            <b>
              {status[ship.mode]}
              {ship.turns ? ` · ${ship.turns} смены` : ''}
            </b>
            <p>Система: {systemName(ship.location, names)}</p>
            <button onClick={() => onMap(ship.location)}>Показать на карте ↗</button>
            <div className={styles.actions}>
              <button
                disabled={busy || !['idle', 'exploring'].includes(ship.mode) || ship.mode === 'exploring'}
                onClick={() => send({ op: 'scoutOrder', id: ship.id, mode: 'explore' })}
              >
                Исследовать
              </button>
              <button
                disabled={busy || ship.mode !== 'exploring'}
                onClick={() => send({ op: 'scoutOrder', id: ship.id, mode: 'pause' })}
              >
                Ожидать
              </button>
              <button
                disabled={busy || ['building', 'repair', 'returning'].includes(ship.mode)}
                onClick={() => send({ op: 'scoutOrder', id: ship.id, mode: 'recall' })}
              >
                Вернуть на базу
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm('Списать исследовательский корабль без возврата ресурсов?'))
                    send({ op: 'scoutOrder', id: ship.id, mode: 'scrap' });
                }}
              >
                Списать
              </button>
            </div>
          </article>
        ))}
      </div>
      {!e.ships.length && (
        <p>Исследовательских кораблей пока нет. Постройте первый и отдайте приказ «Исследовать».</p>
      )}
      <details open>
        <summary>Сводка исследовательского корпуса</summary>
        {e.reports.map((report, i) => (
          <p key={i}>{report}</p>
        ))}
        {!e.reports.length && <p>Доклады появятся после постройки и исследования.</p>}
      </details>
    </section>
  );
}
