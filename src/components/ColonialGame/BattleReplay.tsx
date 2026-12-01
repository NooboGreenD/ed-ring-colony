'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { SHIPS, type Ship } from '@/lib/colonialFleet';
import { TACTICS, type BattleRecord } from '@/lib/colonialTacticalBattle';
import styles from './Navy.module.css';
const Scene = dynamic(() => import('./FleetBattleScene'), {
  ssr: false,
  loading: () => <p>Загрузка тактической сцены…</p>,
});
export default function BattleReplay({ record }: { record: BattleRecord }) {
  const [round, setRound] = useState(0),
    [playing, setPlaying] = useState(false);
  useEffect(() => {
    setRound(0);
    setPlaying(false);
  }, [record]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () =>
        setRound((n) => {
          if (n >= record.frames.length) {
            setPlaying(false);
            return n;
          }
          return n + 1;
        }),
      1400,
    );
    return () => clearInterval(timer);
  }, [playing, record]);
  const frame = round ? record.frames[round - 1] : undefined;
  const a = frame?.attacker ?? record.initial.attacker,
    d = frame?.defender ?? record.initial.defender;
  const count = (manifest: typeof a) => Object.values(manifest).reduce((x, y) => x + y, 0);
  return (
    <section className={`${styles.console} ${styles.replay}`} aria-label="Протокол тактического боя">
      <header className={styles.heading}>
        <div>
          <small>3D / СЕРВЕРНЫЙ ПРОТОКОЛ</small>
          <h2>{record.won ? 'Прорыв обороны' : 'Оборона удержана'}</h2>
        </div>
        <span className={styles.badge}>
          {record.frames.length} раундов{record.withdrawal ? ' · отход' : ''}
        </span>
      </header>
      <Scene attacker={a} defender={d} frame={frame} />
      <div className={styles.timeline} aria-label="Раунды боя">
        <button
          type="button"
          onClick={() => {
            if (round === record.frames.length) setRound(0);
            setPlaying(!playing);
          }}
        >
          {playing ? 'Пауза' : 'Воспроизвести'}
        </button>
        {Array.from({ length: record.frames.length + 1 }, (_, i) => (
          <button
            type="button"
            aria-pressed={round === i}
            key={i}
            onClick={() => {
              setPlaying(false);
              setRound(i);
            }}
            aria-label={i ? `Раунд ${i}` : 'Исходные силы'}
          >
            {i || 'Старт'}
          </button>
        ))}
      </div>
      <div className={styles.roundLog} aria-live="polite">
        <span>
          <b>Атакующий · {count(a)}</b>
          <br />
          {frame ? TACTICS[frame.aTactic].name : 'Исходное построение'}
          <br />
          Потери: {count(record.initial.attacker) - count(a)}
        </span>
        <span>
          ⚔<br />
          {frame ? `${frame.attackDamage} / ${frame.defenseDamage}` : 'Залп / ответ'}
        </span>
        <span>
          <b>Защитник · {count(d)}</b>
          <br />
          {frame ? TACTICS[frame.dTactic].name : 'Исходное построение'}
          <br />
          Потери: {count(record.initial.defender) - count(d)}
        </span>
      </div>
      <details>
        <summary>Состав и потери по классам</summary>
        <div className={styles.cards}>
          {(Object.keys(SHIPS) as Ship[]).map((ship) => (
            <div className={styles.card} key={ship}>
              <b>{SHIPS[ship].name}</b>
              <p>
                Атакующий: {record.initial.attacker[ship]} → {a[ship]}
                <br />
                Защитник: {record.initial.defender[ship]} → {d[ship]}
              </p>
            </div>
          ))}
        </div>
      </details>
      <small className={styles.muted}>
        Одна модель — звено одного класса (до 6 моделей на класс); точные количества — в протоколе. Просмотр
        не отправляет приказов и не меняет результат. Гарнизон: {frame?.station ?? record.garrison * 15}{' '}
        прочности.
      </small>
    </section>
  );
}
