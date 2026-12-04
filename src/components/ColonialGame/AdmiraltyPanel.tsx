'use client';
import { useState } from 'react';
import type { Empire, EmpireCommand, PublicSector } from '@/lib/colonialGalaxy';
import { systemName } from '@/lib/colonialGalaxy';
import { RESOURCE_NAMES } from '@/lib/colonialGame';
import { SHIPS } from '@/lib/colonialFleet';
import {
  NAVAL_PROGRAMS,
  NAVAL_DURATIONS,
  NAVAL_RESOURCES,
  type NavalLevel,
  type NavalResource,
} from '@/lib/colonialAdmiraltyRules';
import { activeMegaSites } from '@/lib/colonialStateMegas';
import MegaIcon from './MegaIcon';
import styles from './AdmiraltyPanel.module.css';
const fmt = (n: number) => n.toLocaleString('ru-RU');
export default function AdmiraltyPanel({
  profile: p,
  sectors = [],
  busy,
  onCommand,
  host,
}: {
  profile: Empire;
  sectors?: PublicSector[];
  busy: boolean;
  onCommand: (c: EmpireCommand) => void;
  host?: number;
}) {
  const [level, setLevel] = useState<NavalLevel>('guard'),
    [cycles, setCycles] = useState<6 | 12 | 24>(6),
    [selected, setSelected] = useState(''),
    [resource, setResource] = useState<NavalResource>('credits'),
    [amount, setAmount] = useState(1000);
  const own = sectors.filter((s) => s.relation === 'own'),
    active = activeMegaSites(p, own);
  const hosts = Object.entries(p.megaprojects?.sites ?? {}).filter(
    ([id, s]) => s.type === 'admiralty' && s.ready && s.enabled && active.has(Number(id)),
  );
  const sector =
    host ?? (selected ? Number(selected) : hosts[0] ? Number(hosts[0][0]) : p.admiralty?.site);
  const a = p.admiralty,
    program = a?.program,
    running = !!program && p.colony.cycle <= program.end;
  const f = p.operations?.flotillas.find((f) => f.id === a?.flotilla);
  const allocation = NAVAL_PROGRAMS[level].allocation;
  const majority = p.politics?.coalition.reduce((n, f) => n + (p.politics?.seats[f] ?? 0), 0) ?? 0;
  const canStart =
    !busy &&
    sector !== undefined &&
    hosts.some(([id]) => Number(id) === sector) &&
    !running &&
    (p.politics?.mandate ?? 0) >= 20 &&
    (p.politics?.legitimacy ?? 0) >= 40 &&
    majority >= 51;
  return (
    <section
      id="council-navy"
      className={styles.panel}
      aria-label="Адмиралтейство и бюджет флота"
      data-admiralty
    >
      <header>
        <MegaIcon type="admiralty" size={32} />
        <div>
          <small>АВТОНОМНАЯ СЛУЖБА ФЛОТА</small>
          <h3>Адмиралтейство</h3>
        </div>
        <b>{running ? 'Программа утверждена' : 'Ручное управление'}</b>
      </header>
      <p>
        Отдельный патруль строит оплаченные корабли, летает по гиперлиниям и сражается только с
        обнаруженными пиратами. Резерв и ручные флотилии игрока не забирает. Войны с державами не
        начинает.
      </p>
      {!hosts.length && (
        <p role="status">
          Нужна мегаконструкция «Адмиралтейство»: 20 реформ безопасности и 160 всего, полностью
          развитая своя колония. Неактивный штаб не выдаёт новых приказов.
        </p>
      )}
      <div className={styles.stats}>
        <div>
          <small>Штаб</small>
          <strong>{a ? systemName(a.site) : 'Не выбран'}</strong>
        </div>
        <div>
          <small>Автономный патруль</small>
          <strong>
            {f ? `${Object.values(f.ships).reduce((n, v) => n + v, 0)} кораблей` : 'Не сформирован'}
          </strong>
          <small>
            {f?.battle
              ? 'В бою'
              : f?.voyage
                ? 'В перелёте'
                : f
                  ? systemName(f.location)
                  : 'Требуется свободное место из 8'}
          </small>
        </div>
        <div>
          <small>Диспетчерская дока</small>
          <strong>
            {a?.dock ? `${SHIPS[a.dock.ship].name} ×${a.dock.quantity}` : 'Заказов нет'}
          </strong>
          <small>
            {a?.dock
              ? a.dock.eta
                ? `Осталось рабочих смен: ${a.dock.eta}`
                : 'Ожидает патруль в штабе'
              : ''}
          </small>
        </div>
      </div>
      {a && (
        <>
          <p className={styles.status} role="status">
            {a.status}
          </p>
          <div className={styles.treasury} aria-label="Отдельный счёт флота">
            {NAVAL_RESOURCES.map((k) => (
              <div key={k} data-naval-resource={k}>
                <small>{RESOURCE_NAMES[k]}</small>
                <b>{fmt(a.treasury[k])}</b>
              </div>
            ))}
          </div>
        </>
      )}
      <h4>Срочная бюджетная программа</h4>
      {running && (
        <p data-naval-program>
          {NAVAL_PROGRAMS[program!.level].name} · смены {program!.start}–{program!.end} · осталось
          траншей: {Math.max(0, program!.end - Math.max(p.colony.cycle, program!.start - 1))}.
          Автопродления нет.
        </p>
      )}
      <div className={styles.controls}>
        <label>
          Штаб программы
          <select
            aria-label="Штаб программы"
            value={sector ?? ''}
            onChange={(e) => setSelected(e.target.value)}
            disabled={host !== undefined || running}
          >
            {hosts.map(([id]) => (
              <option key={id} value={id}>
                {systemName(Number(id))}
              </option>
            ))}
            {!hosts.length && <option value="">Нет действующего Адмиралтейства</option>}
          </select>
        </label>
        <label>
          Программа флота
          <select
            aria-label="Программа флота"
            value={level}
            onChange={(e) => setLevel(e.target.value as NavalLevel)}
          >
            {Object.entries(NAVAL_PROGRAMS).map(([id, v]) => (
              <option key={id} value={id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Срок финансирования
          <select
            aria-label="Срок финансирования"
            value={cycles}
            onChange={(e) => setCycles(Number(e.target.value) as 6 | 12 | 24)}
          >
            {NAVAL_DURATIONS.map((n) => (
              <option key={n} value={n}>
                {n} экономических смен
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        За смену:{' '}
        {NAVAL_RESOURCES.map((k) => `${RESOURCE_NAMES[k]} ${fmt(allocation[k])}`).join(' · ')}. За
        весь срок:{' '}
        {NAVAL_RESOURCES.map((k) => `${RESOURCE_NAMES[k]} ${fmt(allocation[k] * cycles)}`).join(
          ' · ',
        )}
        .
      </p>
      <small>
        Утверждение: 20 мандата, легитимность ≥40, коалиция ≥51 места (сейчас {majority}). Первый
        транш — со следующей смены. При дефиците пропускается весь транш, срок идёт дальше;
        накопленный счёт и прямые взносы могут покрыть расходы. Содержание здания оплачивается
        отдельно из казны.
      </small>
      <div className={styles.actions}>
        <button
          type="button"
          disabled={!canStart}
          onClick={() =>
            sector !== undefined && onCommand({ op: 'admiraltyProgram', sector, level, cycles })
          }
        >
          Утвердить бюджет флота
        </button>
        <button
          type="button"
          disabled={busy || !program}
          onClick={() => onCommand({ op: 'admiraltyStop' })}
        >
          Остановить программу флота
        </button>
      </div>
      <h4>Прямое финансирование и возврат остатка</h4>
      <div className={styles.controls}>
        <label>
          Ресурс финансирования
          <select
            aria-label="Ресурс финансирования"
            value={resource}
            onChange={(e) => setResource(e.target.value as NavalResource)}
          >
            {NAVAL_RESOURCES.map((k) => (
              <option key={k} value={k}>
                {RESOURCE_NAMES[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Сумма финансирования
          <input
            aria-label="Сумма финансирования"
            type="number"
            min={1}
            max={3000000}
            step={1}
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
          />
        </label>
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          disabled={
            busy ||
            sector === undefined ||
            !hosts.some(([id]) => Number(id) === sector) ||
            !Number.isSafeInteger(amount) ||
            amount < 1 ||
            amount > 3000000 ||
            p.colony.stock[resource] < amount
          }
          onClick={() =>
            sector !== undefined &&
            onCommand({ op: 'admiraltyTransfer', sector, resource, amount, mode: 'deposit' })
          }
        >
          Профинансировать флот
        </button>
        <button
          type="button"
          disabled={
            busy ||
            !a ||
            !Number.isSafeInteger(amount) ||
            amount < 1 ||
            a.treasury[resource] < amount
          }
          onClick={() =>
            a &&
            onCommand({
              op: 'admiraltyTransfer',
              sector: a.site,
              resource,
              amount,
              mode: 'withdraw',
            })
          }
        >
          Вернуть средства в казну
        </button>
      </div>
      <small>
        Счёт — целевой резерв державы, не производство: без процентов и бонусов Дайсона. Без
        утверждённой программы новые операции не запускаются. Остановка не отменяет оплаченный
        заказ, перелёт или начатый бой; потери реальны. При утрате штаба счёт сохраняется, но новые
        операции и док приостанавливаются.
      </small>
      {!!a?.log.length && (
        <details>
          <summary>Журнал Адмиралтейства</summary>
          <ol>
            {a.log.map((x, i) => (
              <li key={i}>
                Смена {x.cycle}: {x.text}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
