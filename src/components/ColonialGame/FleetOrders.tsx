'use client';
import { fleetAway } from '@/lib/colonialFleetManeuvers';
import { useEffect, useState } from 'react';
import { SHIPS, freshFleet, fleetCount, type Ship } from '@/lib/colonialFleet';
import {
  FORMATIONS,
  selectedTaskForce,
  fleetAvailable,
  taskForcePower,
  type FleetPlan,
} from '@/lib/colonialFleetOrders';
import {
  GALAXY,
  systemName,
  type Empire,
  type EmpireCommand,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import styles from './Frontier.module.css';
export default function FleetOrders({
  profile,
  sectors,
  names,
  selected,
  now,
  busy,
  send,
  onMap,
}: {
  profile: Empire;
  sectors: PublicSector[];
  names: Record<number, string>;
  selected: number;
  now: number;
  busy: boolean;
  send: (c: EmpireCommand) => void;
  onMap: () => void;
}) {
  const fleet = profile.fleet ?? freshFleet();
  const saved: FleetPlan = fleet.plan ?? {
    ships: { ...fleet.ships },
    formation: 'balanced',
    home: null,
  };
  const [plan, setPlan] = useState<FleetPlan>(saved);
  const savedKey=JSON.stringify(saved);
  useEffect(() => {
    setPlan(
      profile.fleet?.plan ?? {
        ships: { ...(profile.fleet ?? freshFleet()).ships },
        formation: 'balanced',
        home: null,
      },
    );
  }, [savedKey]);
  const available = fleetAvailable(fleet, now),
    force = selectedTaskForce({ ...fleet, plan }, now);
  const power = taskForcePower(force, profile.tech.weapons, profile.tech.armor, plan.formation);
  const own = sectors.filter((s) => s.relation === 'own'),
    target = sectors.find((s) => s.id === selected);
  const returning = fleet.deployment && fleet.deployment.returnsAt > now ? fleet.deployment : null;
  const dirty = JSON.stringify(plan) !== JSON.stringify(saved);
  const valid = (Object.keys(SHIPS) as Ship[]).every(
    (k) => Number.isInteger(plan.ships[k]) && plan.ships[k] >= 0 && plan.ships[k] <= available[k],
  );
  const cooldown = now < profile.expeditionReadyAt || fleetAway(fleet,now);
  return (
    <section className={styles.fleetOrders} aria-label="Управление боевой группой">
      <header className={styles.heading}>
        <div>
          <small>ТАКТИЧЕСКИЙ ПЛАНШЕТ / ОПЕРАЦИЯ И РЕЗЕРВ</small>
          <h2>Командование флотом</h2>
        </div>
        <span>{returning ? 'ГРУППА НА ВОЗВРАЩЕНИИ' : 'ОЖИДАЕТ ПРИКАЗА'}</span>
      </header>
      <svg
        className={styles.tacticalMap}
        viewBox="0 0 600 210"
        role="img"
        aria-label={`Построение: ${FORMATIONS[plan.formation].name}`}
      >
        {[45, 80, 115, 150, 185].map((y) => (
          <path key={y} d={`M20 ${y}H580`} stroke="#436070" opacity=".2" />
        ))}
        {[100, 200, 300, 400, 500].map((x) => (
          <path key={x} d={`M${x} 20V190`} stroke="#436070" opacity=".2" />
        ))}
        <circle cx="80" cy="105" r="24" stroke="#a9c0c9" fill="#1d3441" />
        <text x="80" y="110" textAnchor="middle" fill="#c2b28f" fontSize="13">
          БАЗА
        </text>
        <path d="M118 105H480" stroke="#7b9eae" strokeDasharray="5 7" />
        {Array.from({ length: Math.min(12, fleetCount(force)) }, (_, i) => {
          const x =
            plan.formation === 'spearhead'
              ? 365 - Math.abs(i - 5.5) * 23
              : plan.formation === 'screen'
                ? 310 + Math.cos((i * Math.PI) / 6) * 65
                : 240 + Math.floor(i / 4) * 55;
          const y =
            plan.formation === 'screen'
              ? 105 + Math.sin((i * Math.PI) / 6) * 65
              : 45 + (i % 4) * 39;
          return (
            <path key={i} d={`M${x + 12} ${y}l-24 -9 6 9-6 9z`} fill="#92bfce" stroke="#d7c694" />
          );
        })}
        <circle cx="520" cy="105" r="18" fill="none" stroke="#cf9871" />
        <path d="M495 105h50m-25-25v50" stroke="#cf9871" />
      </svg>
      <div className={styles.metrics}>
        <span>
          Удар группы<b>{power.attack}</b>
        </span>
        <span>
          Защита группы<b>{power.defense}</b>
        </span>
        <span>
          Кораблей в группе<b>{fleetCount(force)}</b>
        </span>
        <span>
          Резерв дома
          <b>{Object.values(available).reduce((a, b) => a + b, 0) - fleetCount(force)}</b>
        </span>
      </div>
      {returning && (
        <p className={styles.status} role="status">
          Возвращается {Object.values(returning.ships).reduce((a, b) => a + b, 0)} кораблей · ещё{' '}
          {Math.ceil((returning.returnsAt - now) / 1000)} сек. Эти корабли не участвуют в обороне до
          возвращения.
        </p>
      )}
      <div className={styles.manifest}>
        <b>Класс</b>
        <b>В операцию</b>
        <small>Доступно</small>
      </div>
      {(Object.keys(SHIPS) as Ship[]).map((k) => (
        <label key={k} className={styles.manifest}>
          <span>{SHIPS[k].name}</span>
          <input
            aria-label={`В боевую группу: ${SHIPS[k].name}`}
            type="number"
            min="0"
            max={available[k]}
            value={plan.ships[k]}
            disabled={busy || cooldown}
            onChange={(e) =>
              setPlan({ ...plan, ships: { ...plan.ships, [k]: Number(e.target.value) } })
            }
          />
          <small>
            {available[k]} / {fleet.ships[k]}
          </small>
        </label>
      ))}
      <div className={styles.formations} role="group" aria-label="Построение боевой группы">
        {(Object.keys(FORMATIONS) as (keyof typeof FORMATIONS)[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={plan.formation === key}
            disabled={busy || cooldown}
            onClick={() => setPlan({ ...plan, formation: key })}
          >
            <b>{FORMATIONS[key].name}</b>
            <small>{FORMATIONS[key].description}</small>
          </button>
        ))}
      </div>
      <label>
        Опорная база
        <select
          aria-label="Опорная база флота"
          disabled={busy || cooldown}
          value={plan.home ?? ''}
          onChange={(e) =>
            setPlan({ ...plan, home: e.target.value === '' ? null : Number(e.target.value) })
          }
        >
          <option value="">Общая колониальная сеть</option>
          {own.map((s) => (
            <option key={s.id} value={s.id}>
              {systemName(s.id, names)}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.orderActions}>
        <button
          type="button"
          disabled={busy || cooldown || !valid || !dirty}
          onClick={() => send({ op: 'fleetPlan', plan })}
        >
          Сохранить боевой состав
        </button>
        <button
          type="button"
          disabled={busy || cooldown}
          onClick={() => setPlan({ ...plan, ships: { ...available } })}
        >
          Выделить все корабли
        </button>
        <button type="button" onClick={onMap}>
          Выбрать цель на карте ↗
        </button>
      </div>
      <details>
        <summary>Приказы, резерв и потери</summary>
        <p>
          В операцию отправляется только сохранённый состав; остальные корабли защищают колонии.
          «Клин» усиливает удар ценой стойкости, «Сфера» сохраняет корабли ценой удара. В бою
          обороны используется то же сохранённое построение. От опорной базы к цели нужна
          непрерывная цепочка своих систем. Разрыв цепи или потеря базы блокируют вылет; выберите
          новую базу или восстановите снабжение. Каждый дополнительный переход добавляет 2 секунды
          возвращения, максимум 30 секунд. Общая сеть без выбранной базы использует ближайший свой
          маршрут.
        </p>
        <p>
          Бой рассчитывается сервером сразу после подтверждения. Выжившие возвращаются по таймеру;
          пока группа в пути, командир и её корабли не защищают форпосты. Отменить уже рассчитанный
          бой или вернуть потери нельзя. Новые корабли не добавляются в сохранённый состав
          автоматически.
        </p>
      </details>
      {target?.relation === 'rival' && (
        <div className={styles.status}>
          <b>Цель: {systemName(selected, names)}</b>
          <p>
            Гарнизон {target.garrison}; состав вражеского флота неизвестен. Победа не гарантируется.
          </p>
          <button
            type="button"
            disabled={busy || cooldown || dirty || !fleetCount(force)}
            onClick={() => {
              if (
                window.confirm(
                  `Отправить ${fleetCount(force)} кораблей к ${GALAXY[selected].name}? Потери необратимы. Стоимость: 80 кредитов, 10 сплавов, 8 компонентов и снабжение боевой группы (2 на корабль до скидок доктрин). Сервер проверит маршрут и щит.`,
                )
              )
                send({ op: 'battle', sector: selected });
            }}
          >
            Подтвердить атаку выбранной системы
          </button>
        </div>
      )}
    </section>
  );
}
