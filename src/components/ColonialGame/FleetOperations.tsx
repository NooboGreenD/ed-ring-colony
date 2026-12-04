'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Empire, EmpireCommand, PublicSector } from '@/lib/colonialGalaxy';
import { systemName } from '@/lib/colonialGalaxy';
import { freshFleet, SHIPS, type Ship } from '@/lib/colonialFleet';
import {
  availableForFlotilla,
  emptyManifest,
  manifestCount,
  operationRoute,
  type LiveBattleView,
  type CombatReport,
} from '@/lib/colonialFlotillas';
import { fleetTravelQuote } from '@/lib/colonialFleetManeuvers';
import type { ShipManifest, Formation } from '@/lib/colonialFleetOrders';
import type { PlaybackClock } from './useBattlePlayback';
import BattleReplay from './BattleReplay';
import styles from './Navy.module.css';
const Scene = dynamic(() => import('./FleetBattleScene'), {
  ssr: false,
  loading: () => <p>Подключение тактического обзора…</p>,
});
export const RESULT_LABEL = {
  victory: 'Победа',
  defeat: 'Поражение',
  draw: 'Ничья',
};
export function CombatTotals({ report }: { report: CombatReport }) {
  const record = report.record,
    last = record.frames.at(-1)!;
  return (
    <>
      <h2>{RESULT_LABEL[report.result]}</h2>
      <p>
        {report.name} · {systemName(report.target)} · {record.frames.length} раундов
        {record.withdrawal ? ' · отход' : ''}
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table>
          <caption>
            Итоги боя · {report.side === 'defender' ? 'вы защищались' : 'вы атаковали'}
          </caption>
          <thead>
            <tr>
              <th>Класс</th>
              <th>Атакующий: начало → остаток</th>
              <th>Защитник: начало → остаток</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(SHIPS) as Ship[]).map((k) => (
              <tr key={k}>
                <th>{SHIPS[k].name}</th>
                <td>
                  {record.initial.attacker[k]} → {last.attacker[k]} (−
                  {record.initial.attacker[k] - last.attacker[k]})
                </td>
                <td>
                  {record.initial.defender[k]} → {last.defender[k]} (−
                  {record.initial.defender[k] - last.defender[k]})
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Всего</th>
              <td>
                {manifestCount(last.attacker)} / {manifestCount(record.initial.attacker)}
              </td>
              <td>
                {manifestCount(last.defender)} / {manifestCount(record.initial.defender)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p>
        Нанесённый урон: {record.frames.reduce((n, f) => n + f.attackDamage, 0)} /{' '}
        {record.frames.reduce((n, f) => n + f.defenseDamage, 0)} · Гарнизон: {last.station}{' '}
        прочности.
      </p>
      {!!report.penalty && (
        <small>Рейд вне поддержки: −35% урона, −20% прочности, повышенный расход снабжения.</small>
      )}
    </>
  );
}
function LiveFight({ battle }: { battle: LiveBattleView }) {
  const frame = battle.record.frames.at(-1),
    before = battle.record.frames.at(-2) ?? battle.record.initial,
    clock = useRef<PlaybackClock>({ progress: 1, running: true, motion: true });
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches,
      start = performance.now();
    let raf = 0;
    clock.current.motion = !reduced;
    const tick = () => {
      clock.current.progress = reduced ? 1 : Math.min(1, (performance.now() - start) / 1800);
      clock.current.running = clock.current.progress < 1;
      if (clock.current.running) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [battle.id, battle.record.frames.length]);
  return (
    <section className={styles.console} aria-label="Живой тактический бой">
      <header className={styles.heading}>
        <div>
          <small>● ПРЯМОЙ БОЙ · СЕРВЕРНЫЕ РАУНДЫ</small>
          <h2>
            {battle.name} · {systemName(battle.target)}
          </h2>
        </div>
        <span role="status">Ожидание залпа {battle.round}/6</span>
      </header>
      <p>
        Каждый залп рассчитывается сервером по наступлении раунда. Будущих кадров и результата ещё
        нет. Закрытие окна не останавливает бой.
      </p>
      {!!battle.penalty && <p>Вне поддержки колоний: урон −35%, прочность −20%, снабжение ×1,5.</p>}
      <Scene
        attacker={frame?.attacker ?? battle.record.initial.attacker}
        defender={frame?.defender ?? battle.record.initial.defender}
        beforeAttacker={before.attacker}
        beforeDefender={before.defender}
        frame={frame}
        clock={clock}
        playing={true}
        phase="fire"
        rate={1}
      />
      <p>
        Подтверждено раундов: {battle.record.frames.length} · Осталось кораблей:{' '}
        {manifestCount(frame?.attacker ?? battle.record.initial.attacker)} /{' '}
        {manifestCount(frame?.defender ?? battle.record.initial.defender)}
      </p>
    </section>
  );
}
export function TacticalOperations({ profile }: { profile: Empire }) {
  const [replay, setReplay] = useState<string | null>(null),
    history = profile.operations?.history ?? [],
    chosen = history.find((r) => r.id === replay);
  return (
    <>
      {profile.operations?.active.map((b) => (
        <LiveFight key={b.id} battle={b} />
      ))}
      <section className={styles.console}>
        <h2>История боёв</h2>
        <p>Последние 30 боёв этого мира. Повтор не отправляет приказы и не влияет на потери.</p>
        {!history.length && (
          <p>
            Боёв пока нет. Сформируйте флотилию, доставьте её в систему противника и начните бой.
          </p>
        )}
        {history.map((r) => (
          <div className={styles.card} key={r.id}>
            <b>
              {RESULT_LABEL[r.result]} · {r.name} · {systemName(r.target)}
            </b>
            <p>
              {new Date(r.at).toLocaleString('ru-RU')} · {r.record.frames.length} раундов
            </p>
            <button type="button" onClick={() => setReplay(r.id)}>
              Повтор боя
            </button>
          </div>
        ))}
        {chosen && (
          <>
            <CombatTotals report={chosen} />
            <BattleReplay key={chosen.id} record={chosen.record} />
          </>
        )}
        {!history.length && profile.fleet?.lastBattle && (
          <details open>
            <summary>Архивный протокол предыдущей версии</summary>
            <BattleReplay record={profile.fleet.lastBattle} />
          </details>
        )}
      </section>
    </>
  );
}
export default function FleetOperations({
  profile,
  sectors,
  selected,
  now,
  busy,
  send,
  onMap,
}: {
  profile: Empire;
  sectors: PublicSector[];
  selected: number;
  now: number;
  busy: boolean;
  send: (c: EmpireCommand) => void;
  onMap: (id?: number) => void;
}) {
  const [name, setName] = useState('Первая флотилия'),
    [ships, setShips] = useState<ShipManifest>(emptyManifest),
    [formation, setFormation] = useState<Formation>('balanced'),
    [commander, setCommander] = useState<number | null>(null);
  const base =
      profile.fleet?.plan?.home ??
      profile.fleet?.location ??
      sectors.find((s) => s.relation === 'own')?.id,
    available = availableForFlotilla(profile, now),
    target = sectors[selected];
  return (
    <section className={styles.console} aria-label="Управление флотилиями">
      <h2>Флотилии · {profile.operations?.flotillas.length ?? 0}/8</h2>
      <p>
        Корабли физически переводятся из резерва. Каждая флотилия имеет собственный состав, маршрут
        и позицию. Опорная база: {base === undefined ? 'не выбрана' : systemName(base)}.
      </p>
      <div className={styles.cards}>
        {profile.operations?.flotillas.map((f) => {
          const route = operationRoute(f.location, selected),
            quote = route ? fleetTravelQuote(profile.fleet ?? freshFleet(), route, f.ships) : null,
            travelling = !!f.voyage,
            automated = profile.admiralty?.flotilla === f.id && !!profile.admiralty.program && profile.colony.cycle <= profile.admiralty.program.end,
            locked = automated || busy || !!f.battle || travelling || !manifestCount(f.ships);
          return (
            <article className={styles.card} key={f.id}>
              <h3>{f.name}</h3>
              {automated && <p>Автономный патруль · программа Адмиралтейства. Для ручного управления остановите программу в «Держава → Совет и бюджет».</p>}
              <p>
                {manifestCount(f.ships)} кораблей ·{' '}
                {f.battle
                  ? 'В бою'
                  : f.voyage
                    ? `В полёте · ${Math.max(0, Math.ceil((f.voyage.arrivesAt - now) / 1000))} с`
                    : systemName(f.location)}
              </p>
              <p>
                {Object.entries(f.ships)
                  .filter(([, n]) => n)
                  .map(([k, n]) => `${SHIPS[k as Ship].name}: ${n}`)
                  .join(' · ') || (automated ? 'Ожидает пополнения из дока' : 'Уничтожена')}
              </p>
              <button type="button" onClick={() => onMap(f.voyage?.route.at(-1) ?? f.location)}>
                На карте
              </button>
              {quote && (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => send({ op: 'flotillaMove', id: f.id, sector: selected })}
                >
                  Лететь: {systemName(selected)} · {route!.length - 1} переходов ·{' '}
                  {Math.ceil(quote.duration / 1000)} с · {quote.cost.credits} кр /{' '}
                  {quote.cost.supplies} сн
                </button>
              )}
              <button
                type="button"
                disabled={
                  locked ||
                  f.location !== selected ||
                  !(target?.relation === 'rival' || target?.pirate)
                }
                onClick={() => send({ op: 'flotillaBattle', id: f.id, sector: selected })}
              >
                Атаковать выбранную систему
              </button>
              <button
                type="button"
                disabled={
                  automated || busy ||
                  travelling ||
                  !!f.battle ||
                  (!!manifestCount(f.ships) && f.location !== base)
                }
                onClick={() => send({ op: 'flotillaDisband', id: f.id })}
              >
                {manifestCount(f.ships)
                  ? 'Вернуть корабли в резерв'
                  : 'Удалить уничтоженную флотилию'}
              </button>
            </article>
          );
        })}
      </div>
      <details>
        <summary>Сформировать новую флотилию из резерва</summary>
        <label>
          Название <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className={styles.cards}>
          {(Object.keys(SHIPS) as Ship[]).map((k) => (
            <label className={styles.card} key={k}>
              {SHIPS[k].name} · свободно {available[k]}
              <input
                aria-label={`В новую флотилию: ${SHIPS[k].name}`}
                type="number"
                min={0}
                max={available[k]}
                value={ships[k]}
                onChange={(e) =>
                  setShips({
                    ...ships,
                    [k]: Math.max(0, Math.min(available[k], Math.floor(Number(e.target.value)))),
                  })
                }
              />
            </label>
          ))}
        </div>
        <label>
          Построение{' '}
          <select value={formation} onChange={(e) => setFormation(e.target.value as Formation)}>
            <option value="balanced">Баланс</option>
            <option value="spearhead">Копьё</option>
            <option value="screen">Заслон</option>
          </select>
        </label>
        <label>
          Командир{' '}
          <select
            value={commander ?? ''}
            onChange={(e) => setCommander(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Без командира</option>
            {profile.fleet?.commanders
              .filter((c) => !profile.operations?.flotillas.some((f) => f.commander === c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  Командир {c.id} · {c.specialty}
                </option>
              ))}
          </select>
        </label>
        <button
          type="button"
          disabled={
            busy ||
            base === undefined ||
            !name.trim() ||
            !manifestCount(ships) ||
            (profile.operations?.flotillas.length ?? 0) >= 8
          }
          onClick={() => {
            send({
              op: 'flotillaCreate',
              name: name.trim(),
              sector: base!,
              ships,
              formation,
              commander,
            });
            setShips(emptyManifest());
          }}
        >
          Сформировать на базе
        </button>
      </details>
    </section>
  );
}

export function CombatResultDialog({
  report,
  onConfirm,
}: {
  report: CombatReport;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => e.preventDefault()}
      aria-label="Итоги боя"
      className={styles.resultDialog}
    >
      <CombatTotals report={report} />
      <button type="button" autoFocus onClick={onConfirm}>
        Подтвердить · к флотилии на карте
      </button>
    </dialog>
  );
}
