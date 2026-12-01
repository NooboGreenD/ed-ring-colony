'use client';
import { useMemo, useState } from 'react';
import { sectorControl, publicInfluenceRows, influenceIncome } from '@/lib/colonialSectors';
import { type PublicSector } from '@/lib/colonialGalaxy';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import { FACTION_COLORS } from './galaxyPalette';
import styles from './Frontier.module.css';
export default function SectorPanel({
  sectors,
  selected,
  onSelect,
}: {
  sectors: PublicSector[];
  selected: number;
  onSelect: (id: number) => void;
}) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => publicInfluenceRows(sectors), [sectors]);
  const regions = useMemo(() => sectorControl(rows), [rows]);
  const own = sectors.find((s) => s.relation === 'own');
  const income = own ? influenceIncome(rows, String(own.color)) : null;
  const visible = regions.filter((s) => all || s.occupied > 0 || s.systems.includes(selected));
  return (
    <section className={styles.sectors} aria-label="Секторное влияние">
      <header className={styles.heading}>
        <div>
          <small>ПОЛИТИЧЕСКАЯ КАРТА / {regions.length} СЕКТОРОВ</small>
          <h2>Граница влияния</h2>
        </div>
        <label>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />{' '}
          Показать все секторы
        </label>
      </header>
      <div className={styles.metrics}>
        <span>
          Под вашим влиянием<b>{income?.regions.length ?? 0}</b>
        </span>
        <span>
          Порог контроля<b>80%</b>
        </span>
        <span>
          Соперников для контроля<b>0</b>
        </span>
      </div>
      <p>
        Соседние свои системы получают до +2 единиц профильного ресурса за смену. При владении 80%
        всех систем сектора без единого соперника влияние распространяется на весь сектор: каждая
        система даёт ещё +1 профильный ресурс за смену, включая нейтральные. Владение, XP и пути
        захвата не меняются. При появлении соперника контроль и секторный бонус сразу прекращаются.
      </p>
      {income && (
        <p aria-label="Доход влияния">
          Ваш бонус за смену:{' '}
          {Object.entries(income.gain)
            .filter(([, n]) => n)
            .map(([k, n]) => `+${n} ${RESOURCE_NAMES[k as Resource]}`)
            .join(' · ') || 'пока нет'}
        </p>
      )}
      <div className={styles.sectorGrid}>
        {visible.map((s) => (
          <button
            type="button"
            key={s.id}
            onClick={() => onSelect(s.systems[0])}
            style={
              {
                '--sector-color': s.leader !== null ? FACTION_COLORS[Number(s.leader)] : '#607080',
              } as React.CSSProperties
            }
            aria-label={`${s.name}: ${s.count} из ${s.systems.length} систем`}
          >
            <span>
              <b>{s.name}</b>
              <small>
                {s.contested
                  ? 'Оспаривается'
                  : s.owner !== null
                    ? 'Полное влияние'
                    : 'Независимый сектор'}
              </small>
            </span>
            <strong>{Math.floor((100 * s.count) / s.systems.length)}%</strong>
            <progress aria-label={`Контроль: ${s.name}`} value={s.count} max={s.systems.length} />
            <small>
              {s.count} / {s.systems.length} у ведущей стороны · порог{' '}
              {Math.ceil(s.systems.length * 0.8)}
            </small>
          </button>
        ))}
      </div>
    </section>
  );
}
