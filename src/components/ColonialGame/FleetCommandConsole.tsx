'use client';
import { useEffect, useState } from 'react';
import { freshFleet, fleetCount } from '@/lib/colonialFleet';
import { selectedTaskForce } from '@/lib/colonialFleetOrders';
import { fleetAway, fleetTravelRoute, fleetTravelQuote } from '@/lib/colonialFleetManeuvers';
import { DEFAULT_BATTLE_ORDERS, TACTICS, type BattleOrders, type Tactic } from '@/lib/colonialTacticalBattle';
import { systemName, type Empire, type EmpireCommand, type PublicSector } from '@/lib/colonialGalaxy';
import styles from './Navy.module.css';
export default function FleetCommandConsole({
  profile,
  sectors,
  selected,
  names,
  now,
  busy,
  send,
  onMap,
}: {
  profile: Empire;
  sectors: PublicSector[];
  selected: number;
  names: Record<number, string>;
  now: number;
  busy: boolean;
  send: (c: EmpireCommand) => void;
  onMap: () => void;
}) {
  const f = profile.fleet ?? freshFleet(),
    saved = f.tactics ?? DEFAULT_BATTLE_ORDERS;
  const [orders, setOrders] = useState<BattleOrders>(saved);
  const savedKey = JSON.stringify(saved);
  useEffect(() => setOrders(profile.fleet?.tactics ?? DEFAULT_BATTLE_ORDERS), [savedKey]);
  const owned = sectors.filter((s) => s.relation === 'own').map((s) => s.id),
    origin = f.location ?? f.plan?.home ?? owned[0];
  const route = fleetTravelRoute(origin, selected, owned),
    force = selectedTaskForce(f, now),
    quote = route ? fleetTravelQuote(f, route, force.ships) : null;
  const away = fleetAway(f, now),
    v = f.voyage,
    dirty = JSON.stringify(saved) !== JSON.stringify(orders);
  const destination = v?.route.at(-1);
  return (
    <section className={styles.console} aria-label="Штаб флотилии">
      <div className={styles.hero}>
        <header className={styles.heading}>
          <div>
            <small>FLEET OPERATIONS / КОМАНДНЫЙ МОСТИК</small>
            <h2>Первая флотилия</h2>
          </div>
          <span className={styles.badge}>
            {v && v.arrivesAt > now ? 'ГИПЕРПЕРЕХОД' : away ? 'БОЕВАЯ ОПЕРАЦИЯ' : 'ГОТОВНОСТЬ'}
          </span>
        </header>
        <div className={styles.stats}>
          <span>
            <small>Кораблей всего</small>
            <b>{fleetCount(f)}</b>
          </span>
          <span>
            <small>В боевой группе</small>
            <b>{fleetCount(force)}</b>
          </span>
          <span>
            <small>Командование</small>
            <b>{f.assigned ? `№ ${f.assigned}` : 'Автопилот'}</b>
          </span>
        </div>
      </div>
      <div className={styles.cards}>
        <article className={styles.card}>
          <h3>➤ Стратегический переход</h3>
          <p>
            Позиция: {origin === undefined ? 'База не выбрана' : systemName(origin, names)}
            <br />
            Цель: {systemName(selected, names)}
          </p>
          {v && v.arrivesAt > now ? (
            <div role="status">
              <b>
                К {systemName(destination!, names)} · {Math.ceil((v.arrivesAt - now) / 1000)} сек.
              </b>
              <progress
                aria-label="Переход флотилии"
                max={v.arrivesAt - v.startedAt}
                value={now - v.startedAt}
              />
              <small>Корабли в пути недоступны для обороны и новых приказов.</small>
            </div>
          ) : (
            <>
              <div className={styles.route}>
                {route?.slice(0, 8).map((id) => (
                  <span key={id}>{systemName(id, names)}</span>
                ))}
                {route && route.length > 8 && <small>+{route.length - 8} систем</small>}
              </div>
              <p>
                {quote
                  ? `${Math.ceil(quote.duration / 1000)} сек. · ${quote.cost.supplies} снабжения · ${quote.cost.credits} кредитов`
                  : 'Выберите другую свою колонию, связанную собственными маршрутами.'}
              </p>
              <button
                type="button"
                disabled={
                  busy ||
                  away ||
                  !quote ||
                  !fleetCount(force) ||
                  (!!quote &&
                    (profile.colony.stock.supplies < quote.cost.supplies ||
                      profile.colony.stock.credits < quote.cost.credits))
                }
                onClick={() => {
                  if (
                    window.confirm(
                      `Перебазировать боевую группу к ${systemName(selected, names)}? ${quote!.cost.supplies} снабжения и ${quote!.cost.credits} кредитов.`,
                    )
                  )
                    send({ op: 'fleetMove', sector: selected });
                }}
              >
                Начать переход флотилии
              </button>
            </>
          )}
          <button type="button" onClick={onMap}>
            Управлять на карте ↗
          </button>
        </article>
        <article className={styles.card}>
          <h3>⋈ Тактическая программа</h3>
          <p>
            Три манёвра повторяются до шести раундов. Огонь подавляет обход, обход срывает уклонение,
            уклонение — огонь. Контрманёвр даёт +20% залпа.
          </p>
          {orders.maneuvers.map((maneuver, i) => (
            <label key={i}>
              Фаза {i + 1}
              <select
                aria-label={`Манёвр фазы ${i + 1}`}
                value={maneuver}
                disabled={busy || away}
                onChange={(e) => {
                  const maneuvers = [...orders.maneuvers] as BattleOrders['maneuvers'];
                  maneuvers[i] = e.target.value as Tactic;
                  setOrders({ ...orders, maneuvers });
                }}
              >
                {Object.entries(TACTICS).map(([id, t]) => (
                  <option key={id} value={id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Приоритет целей
            <select
              aria-label="Приоритет целей флота"
              value={orders.priority}
              disabled={busy || away}
              onChange={(e) => setOrders({ ...orders, priority: e.target.value as BattleOrders['priority'] })}
            >
              <option value="screen">Сначала эскорт</option>
              <option value="capital">Сначала крупные корабли</option>
            </select>
          </label>
          <label>
            Отход при остатке прочности
            <select
              aria-label="Порог отхода флота"
              value={orders.retreat}
              disabled={busy || away}
              onChange={(e) =>
                setOrders({ ...orders, retreat: Number(e.target.value) as BattleOrders['retreat'] })
              }
            >
              <option value={0}>Держаться до конца</option>
              <option value={25}>25%</option>
              <option value={50}>50%</option>
            </select>
          </label>
          <button
            type="button"
            disabled={busy || away || !dirty}
            onClick={() => send({ op: 'fleetTactics', tactics: orders })}
          >
            Сохранить тактические приказы
          </button>
        </article>
      </div>
    </section>
  );
}
