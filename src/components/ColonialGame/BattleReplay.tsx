'use client';
import { useBattlePlayback } from './useBattlePlayback';
import dynamic from 'next/dynamic';
import { SHIPS, type Ship } from '@/lib/colonialFleet';
import { TACTICS, type BattleRecord } from '@/lib/colonialTacticalBattle';
import styles from './Navy.module.css';
const Scene = dynamic(() => import('./FleetBattleScene'), {
  ssr: false,
  loading: () => <p>Загрузка тактической сцены…</p>,
});
export default function BattleReplay({ record }: { record: BattleRecord }) {
  const { round, playing, rate, setRate, motion, setMotion, phase, clock, seek, toggle } =
    useBattlePlayback(record);
  const frame = round ? record.frames[round - 1] : undefined;
  const before = round > 1 ? record.frames[round - 2] : record.initial;
  const a = frame?.attacker ?? record.initial.attacker,
    d = frame?.defender ?? record.initial.defender;
  const settled = phase === 'complete' || phase === 'impact';
  const shownA = settled ? a : before.attacker,
    shownD = settled ? d : before.defender;
  const phases = {
    maneuver: 'Сближение и манёвр',
    fire: 'Залп',
    impact: 'Попадания',
    complete: 'Итог раунда',
  };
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
      <Scene
        attacker={a}
        defender={d}
        beforeAttacker={before.attacker}
        beforeDefender={before.defender}
        frame={frame}
        clock={clock}
        playing={playing}
        phase={phase}
        rate={rate}
      />
      <div className={styles.timeline} aria-label="Раунды боя">
        <button type="button" onClick={toggle}>
          {playing ? 'Пауза' : 'Воспроизвести'}
        </button>
        {Array.from({ length: record.frames.length + 1 }, (_, i) => (
          <button
            type="button"
            aria-pressed={round === i}
            key={i}
            onClick={() => seek(i)}
            aria-label={i ? `Раунд ${i}` : 'Исходные силы'}
          >
            {i || 'Старт'}
          </button>
        ))}
      </div>
      <div className={styles.actions}>
        <label>
          Скорость{' '}
          <select
            aria-label="Скорость воспроизведения боя"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          >
            <option value={0.5}>0,5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={motion} onChange={(e) => setMotion(e.target.checked)} /> Анимация
          движения и залпов
        </label>
        <span className={styles.badge} role="status">
          {round ? `Раунд ${round} · ${phases[phase]}` : 'Исходное построение'}
        </span>
      </div>
      <div className={styles.roundLog} aria-live="polite">
        <span>
          <b>Атакующий · {count(shownA)}</b>
          <br />
          {frame ? TACTICS[frame.aTactic].name : 'Исходное построение'}
          <br />
          Потери: {count(record.initial.attacker) - count(shownA)}
        </span>
        <span>
          ⚔<br />
          {frame ? `${frame.attackDamage} / ${frame.defenseDamage}` : 'Залп / ответ'}
        </span>
        <span>
          <b>Защитник · {count(shownD)}</b>
          <br />
          {frame ? TACTICS[frame.dTactic].name : 'Исходное построение'}
          <br />
          Потери: {count(record.initial.defender) - count(shownD)}
        </span>
      </div>
      <details>
        <summary>Состав и потери по классам</summary>
        <div className={styles.cards}>
          {(Object.keys(SHIPS) as Ship[]).map((ship) => (
            <div className={styles.card} key={ship}>
              <b>{SHIPS[ship].name}</b>
              <p>
                Атакующий: {record.initial.attacker[ship]} → {shownA[ship]}
                <br />
                Защитник: {record.initial.defender[ship]} → {shownD[ship]}
              </p>
            </div>
          ))}
        </div>
      </details>
      <small className={styles.muted}>
        Одна модель — звено одного класса (до 6 моделей на класс); точные количества — в протоколе. Просмотр
        не отправляет приказов и не меняет результат. Движение и эффекты иллюстрируют серверный протокол; при
        скрытии вкладки воспроизведение приостанавливается. Гарнизон: {frame?.station ?? record.garrison * 15}{' '}
        прочности.
      </small>
    </section>
  );
}
