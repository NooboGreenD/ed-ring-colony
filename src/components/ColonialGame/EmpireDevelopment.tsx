'use client';
import FleetOperations, { TacticalOperations } from './FleetOperations';
import ExplorationPanel from './ExplorationPanel';
import { NAVY_RESEARCH } from '@/lib/colonialNavyResearch';
import NavyResearchTree from './NavyResearchTree';
import FleetCommandConsole from './FleetCommandConsole';
import { COMMANDER_TALENTS, type CommanderTalent } from '@/lib/colonialTacticalBattle';
import { fleetAway } from '@/lib/colonialFleetManeuvers';
import navyStyles from './Navy.module.css';
import FleetOrders from './FleetOrders';
import type { PublicSector } from '@/lib/colonialGalaxy';
import { industryColony } from '@/lib/colonialIndustry';
import { skillRank } from '@/lib/colonialEmpireSkills';
import { useState, useEffect } from 'react';
import { BUILDINGS, RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import { TECH, expeditionDuration, type Empire, type EmpireCommand } from '@/lib/colonialGalaxy';
import {
  DYSON_REQUIRED,
  DYSON_STAGES,
  dysonReady,
  dysonPower,
  dysonBonus,
} from '@/lib/colonialMegastructures';
import {
  SHIPS,
  SPECIALTIES,
  freshFleet,
  fleetPower,
  commanderLevel,
  shipyardOperational,
  type Specialty,
} from '@/lib/colonialFleet';
import DysonIncome from './DysonIncome';
import type { empireProduction } from '@/lib/colonialGalaxy';
import BuildingIcon from './BuildingIcon';
import styles from './Galaxy.module.css';
const price = (cost: object) =>
  Object.entries(cost)
    .map(([k, v]) => `${v.toLocaleString('ru-RU')} ${RESOURCE_NAMES[k as Resource]}`)
    .join(' · ');
export function DysonPanel({
  profile,
  report,
  busy,
  send,
}: {
  profile: Empire;
  report?: ReturnType<typeof empireProduction> | null;
  busy: boolean;
  send: (c: EmpireCommand) => void;
}) {
  const [resource, setResource] = useState<Resource>('credits'),
    [amount, setAmount] = useState(100);
  const d = profile.colony.dyson ?? { stage: 0, invested: {} },
    next = DYSON_STAGES[d.stage];
  const required = next ? ((next.cost as Partial<Record<Resource, number>>)[resource] ?? 0) : 0;
  const left = required - (d.invested[resource] ?? 0),
    max = Math.min(left, profile.colony.stock[resource], 100000);
  return (
    <section className={styles.page}>
      <small>ЗВЁЗДНАЯ МЕГАИНЖЕНЕРИЯ</small>
      <h1>Сфера Дайсона</h1>
      <div
        className={styles.dysonVisual}
        role="img"
        aria-label={`Сфера Дайсона: завершено этапов ${d.stage} из 5`}
      >
        <svg viewBox="0 0 400 230">
          <defs>
            <radialGradient id="dyson-star">
              <stop stopColor="#fff7cc" />
              <stop offset=".3" stopColor="#ffc050" />
              <stop offset="1" stopColor="#f7821600" />
            </radialGradient>
          </defs>
          <circle cx="200" cy="115" r="76" fill="url(#dyson-star)" />
          {DYSON_STAGES.map((s, i) => (
            <ellipse
              key={s.name}
              cx="200"
              cy="115"
              rx={86 + i * 15}
              ry={35 + i * 11}
              transform={`rotate(${i * 36} 200 115)`}
              fill="none"
              stroke={i < d.stage ? '#edb65e' : '#454b51'}
              strokeWidth={i < d.stage ? 3 : 1}
              strokeDasharray={i < d.stage ? '0' : '4 8'}
            />
          ))}
        </svg>
        <strong>
          {dysonPower(profile.colony).toLocaleString('ru-RU')} энергии · +
          {dysonBonus(profile.colony)}% производства
        </strong>
      </div>
      <p>
        Пять завершённых этапов: от 1 000 до 1 000 000 энергии. Бонус усиливает фактический выпуск
        руды, сплавов, компонентов, снабжения и исследований всей державы: домашние здания,
        технологии и навыки, колонии, научные районы и производство мегаконструкций.
        Кредиты, складские запасы, торговые операции, вклады, возвраты и разовые награды не умножаются.
        Простой не даёт бесплатного выпуска, входные ресурсы и содержание оплачиваются как прежде.
      </p>
      {report && <DysonIncome report={report} />}
      <div className={styles.projectGrid}>
        {DYSON_REQUIRED.map((b) => {
          const level = Math.max(
            0,
            ...profile.colony.sites.map((s, i) => (s === b ? profile.colony.levels[i] : 0)),
          );
          return (
            <article key={b}>
              <BuildingIcon kind={b} />
              <b>{BUILDINGS[b].name}</b>
              <p>
                {level} / 5 · {level >= 5 ? 'Готово' : 'Нужно улучшение'}
              </p>
            </article>
          );
        })}
      </div>
      <button
        type="button"
        disabled={
          busy ||
          !!profile.tech.dyson ||
          !dysonReady(profile.colony) ||
          profile.colony.stock.data < 20 ||
          profile.colony.stock.credits < 80
        }
        onClick={() => send({ op: 'research', tech: 'dyson' })}
      >
        {profile.tech.dyson
          ? 'Звёздная инженерия изучена'
          : 'Исследовать звёздную инженерию · 80 кредитов / 20 исследований'}
      </button>
      <ol className={styles.stageList}>
        {DYSON_STAGES.map((s, i) => (
          <li key={s.name} data-complete={i < d.stage}>
            <b>
              {i + 1}. {s.name}
            </b>
            <span>
              {s.energy.toLocaleString('ru-RU')} энергии · +{s.bonus}%
            </span>
            {i === d.stage && <small>{price(s.cost)}</small>}
          </li>
        ))}
      </ol>
      {next ? (
        <fieldset disabled={busy || !profile.tech.dyson || !dysonReady(profile.colony)}>
          <legend>Финансирование: {next.name}</legend>
          {Object.entries(next.cost).map(([k, v]) => (
            <label key={k} className={styles.projectProgress}>
              {RESOURCE_NAMES[k as Resource]}: {d.invested[k as Resource] ?? 0} / {v}
              <progress
                aria-label={`Смета: ${RESOURCE_NAMES[k as Resource]}`}
                max={v}
                value={d.invested[k as Resource] ?? 0}
              />
            </label>
          ))}
          <div className={styles.funding}>
            <select
              aria-label="Ресурс для Сферы"
              value={resource}
              onChange={(e) => setResource(e.target.value as Resource)}
            >
              {Object.keys(next.cost).map((k) => (
                <option key={k} value={k}>
                  {RESOURCE_NAMES[k as Resource]}
                </option>
              ))}
            </select>
            <input
              aria-label="Размер вклада"
              type="number"
              min="1"
              max={max}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
            <button
              type="button"
              disabled={!Number.isInteger(amount) || amount < 1 || amount > max}
              onClick={() => send({ op: 'dyson', resource, amount })}
            >
              Внести ресурсы
            </button>
          </div>
          <p>
            Можно внести до {max.toLocaleString('ru-RU')} сейчас. Вложения сохраняются между
            посещениями; следующий этап открывается после полной оплаты. Энергия не требует
            включения всех зданий одновременно.
          </p>
        </fieldset>
      ) : (
        <h2>Мегаструктура завершена</h2>
      )}
    </section>
  );
}
export function FleetPanel({
  battleRequest = 0,
  profile,
  busy,
  send,
  sectors = [],
  selected = 0,
  names = {},
  now = Date.now(),
  onMap = () => {},
}: {
  battleRequest?: number;
  sectors?: PublicSector[];
  selected?: number;
  names?: Record<number, string>;
  now?: number;
  onMap?: (id?: number) => void;
  profile: Empire;
  busy: boolean;
  send: (c: EmpireCommand) => void;
}) {
  const fleet = profile.fleet ?? freshFleet(),
    power = fleetPower(fleet, profile.tech.weapons, profile.tech.armor);
  const [quantity, setQuantity] = useState(1),
    [specialty, setSpecialty] = useState<Specialty>('assault');
  const [navyView, setNavyView] = useState<'command' | 'research' | 'battle' | 'exploration'>(
    battleRequest ? 'battle' : 'command',
  );
  useEffect(() => {
    if (battleRequest) setNavyView('battle');
  }, [battleRequest]);
  const yard = shipyardOperational(industryColony(profile));
  return (
    <section className={styles.page}>
      <small>ОПЕРАТИВНЫЙ ШТАБ</small>
      <h1>Развитие флота</h1>
      <nav className={navyStyles.tabs} aria-label="Разделы флотилии">
        <button
          type="button"
          aria-pressed={navyView === 'command'}
          onClick={() => setNavyView('command')}
        >
          ⋀ Флотилия
        </button>
        <button
          type="button"
          aria-pressed={navyView === 'research'}
          onClick={() => setNavyView('research')}
        >
          ⬡ Доктрины флота · {fleet.research?.length ?? 0}/{NAVY_RESEARCH.length}
        </button>
        <button
          type="button"
          aria-pressed={navyView === 'battle'}
          onClick={() => setNavyView('battle')}
        >
          ⚔ Тактический бой
        </button>
        <button
          type="button"
          aria-pressed={navyView === 'exploration'}
          onClick={() => setNavyView('exploration')}
        >
          ⌕ Исследовательские корабли
        </button>
      </nav>
      {navyView === 'exploration' && (
        <ExplorationPanel
          profile={profile}
          sectors={sectors}
          selected={selected}
          names={names}
          busy={busy}
          send={send}
          onMap={onMap}
        />
      )}
      {navyView === 'research' && <NavyResearchTree profile={profile} busy={busy} send={send} />}
      {navyView === 'battle' && <TacticalOperations profile={profile} />}
      {navyView === 'command' && (
        <>
          <FleetOperations
            profile={profile}
            sectors={sectors}
            selected={selected}
            now={now}
            busy={busy}
            send={send}
            onMap={onMap}
          />
          <FleetCommandConsole
            profile={profile}
            sectors={sectors}
            selected={selected}
            names={names}
            now={now}
            busy={busy}
            send={send}
            onMap={() => onMap()}
          />
          <FleetOrders
            profile={profile}
            sectors={sectors}
            selected={selected}
            names={names}
            now={now}
            onMap={() => onMap()}
            busy={busy}
            send={send}
          />
          <p>
            Ударная мощь {power.attack} · защита {power.defense}. Выделенная боевая группа участвует
            в нападении; доступные корабли поддерживают оборону атакованного форпоста. Потери
            необратимы. Щит и связанные маршруты действуют и в бою флотов.
          </p>
          <p aria-label="Навигация и живучесть">
            Возвращение после приказа: {expeditionDuration(profile) / 1000} сек. Дополнительная
            стойкость при потерях: +
            {(profile.tech.doctrine ?? 0) * 10 + skillRank(profile, 'tactician') * 3}
            %. Не изменяет условие победы.
          </p>
          <div className={styles.projectGrid}>
            {(['shipyard', 'weapons', 'armor'] as const).map((k) => (
              <article key={k}>
                <h2>{TECH[k].name}</h2>
                <p>{TECH[k].description}</p>
                <b>
                  {profile.tech[k]} / {TECH[k].max}
                </b>
                <p>
                  {price({
                    credits: 80 * (profile.tech[k] + 1),
                    data: 20 * (profile.tech[k] + 1),
                  })}
                </p>
                <button
                  disabled={
                    busy ||
                    profile.tech[k] >= TECH[k].max ||
                    profile.colony.stock.credits < 80 * (profile.tech[k] + 1) ||
                    profile.colony.stock.data < 20 * (profile.tech[k] + 1)
                  }
                  onClick={() => send({ op: 'research', tech: k })}
                >
                  Развивать: {TECH[k].name}
                </button>
              </article>
            ))}
          </div>
          <h2>Корабельная верфь</h2>
          <p>
            Нужны включённая орбитальная верфь, неотрицательная энергия и целостность от 40%. При
            простое очередь приостанавливается; максимум три заказа, до 10 кораблей в заказе.
            Стоимость списывается сразу.
          </p>
          <label>
            Кораблей в заказе{' '}
            <input
              aria-label="Количество кораблей"
              type="number"
              min="1"
              max="10"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </label>
          <div className={styles.projectGrid}>
            {(Object.keys(SHIPS) as (keyof typeof SHIPS)[]).map((k, i) => {
              const s = SHIPS[k],
                locked =
                  profile.tech.shipyard < s.rank ||
                  (k === 'titan' && (profile.tech.weapons < 5 || profile.tech.armor < 5));
              return (
                <article key={k}>
                  <svg
                    className={styles.shipVisual}
                    viewBox="0 0 220 100"
                    role="img"
                    aria-label={s.name}
                  >
                    <path
                      d={`M110 8 L${135 + i * 12} 65 L190 86 L126 78 L110 94 L94 78 L30 86 L${85 - i * 12} 65 Z`}
                      fill="#394b58"
                      stroke={k === 'titan' ? '#e7b268' : '#75b6d2'}
                      strokeWidth="2"
                    />
                    <path d="M110 26v43M92 72l18 8 18-8" fill="none" stroke="#e7b268" />
                  </svg>
                  <h3>{s.name}</h3>
                  <b>В строю: {fleet.ships[k]}</b>
                  <p>
                    Удар {s.attack} · корпус {s.hull} · {s.turns} смен
                  </p>
                  <small>{price(s.cost)}</small>
                  <p>
                    Архитектура {s.rank}
                    {k === 'titan' ? ' · вооружение 5 · броня 5' : ''}
                  </p>
                  <button
                    disabled={
                      busy ||
                      locked ||
                      !yard ||
                      fleet.queue.length >= 3 ||
                      !Number.isInteger(quantity) ||
                      quantity < 1 ||
                      quantity > 10 ||
                      Object.entries(s.cost).some(
                        ([r, v]) => profile.colony.stock[r as Resource] < v * quantity,
                      )
                    }
                    onClick={() => send({ op: 'ship', ship: k, quantity })}
                  >
                    Построить: {s.name}
                  </button>
                </article>
              );
            })}
          </div>
          <h2>Заказы верфи</h2>
          {!fleet.queue.length && <p>Очередь пуста.</p>}
          {fleet.queue.map((q, i) => (
            <label className={styles.projectProgress} key={i}>
              {SHIPS[q.ship].name} × {q.quantity} · осталось {q.eta} смен {yard ? '' : '· простой'}
              <progress
                aria-label={`Постройка: ${SHIPS[q.ship].name}`}
                max={SHIPS[q.ship].turns}
                value={SHIPS[q.ship].turns - q.eta}
              />
            </label>
          ))}
          <h2>Командиры флота</h2>
          <p>
            До трёх командиров; действует один назначенный. Бой даёт от 20 опыта с бонусами
            академии. Уровни 1–10, по 100 опыта. Штурмовик: +5% удара/уровень; защитник: +5% защиты;
            инженер: +6% стойкости корпусов. Прочие боевые бонусы: +2%/уровень.
          </p>
          <div className={styles.funding}>
            <select
              aria-label="Специализация командира"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value as Specialty)}
            >
              {Object.entries(SPECIALTIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <button
              disabled={
                busy ||
                fleet.commanders.length >= 3 ||
                profile.colony.stock.credits < 500 ||
                profile.colony.stock.data < 30
              }
              onClick={() => send({ op: 'recruit', specialty })}
            >
              Нанять командира · 500 кредитов / 30 исследований
            </button>
          </div>
          <div className={styles.projectGrid}>
            {fleet.commanders.map((c) => (
              <article key={c.id}>
                <div className={styles.commanderPortrait} aria-hidden="true">
                  <svg viewBox="0 0 64 64" width="56" height="56">
                    <path d="M13 59v-9q3-12 19-12t19 12v9" fill="#314657" stroke="#bda06f" />
                    <circle cx="32" cy="24" r="12" fill="#8398a3" />
                    <path d="M17 20 20 9h24l4 11zM28 46l4 7 4-7" fill="#d4ae6e" />
                  </svg>
                </div>
                <h3>
                  Командир {c.id} · {SPECIALTIES[c.specialty]}
                </h3>
                <p>
                  Уровень {commanderLevel(c)} · опыт {c.xp} / 900
                </p>
                <progress aria-label={`Опыт командира ${c.id}`} max="900" value={c.xp} />
                <button
                  disabled={busy || fleetAway(fleet, now) || fleet.assigned === c.id}
                  onClick={() => send({ op: 'commander', id: c.id, mode: 'assign' })}
                >
                  {fleet.assigned === c.id ? 'Командует флотом' : 'Назначить'}
                </button>
                <p>
                  Обучение +100 опыта: {200 * commanderLevel(c)} кредитов / {20 * commanderLevel(c)}{' '}
                  исследований
                </p>
                <button
                  disabled={
                    busy ||
                    fleetAway(fleet, now) ||
                    commanderLevel(c) >= 10 ||
                    profile.colony.stock.credits < 200 * commanderLevel(c) ||
                    profile.colony.stock.data < 20 * commanderLevel(c)
                  }
                  onClick={() => send({ op: 'commander', id: c.id, mode: 'train' })}
                >
                  Обучить командира {c.id}
                </button>
                <div className={navyStyles.talents} aria-label={`Таланты командира ${c.id}`}>
                  {(
                    Object.entries(COMMANDER_TALENTS) as [
                      CommanderTalent,
                      (typeof COMMANDER_TALENTS)[CommanderTalent],
                    ][]
                  )
                    .filter(([key]) => !c.talent || c.talent === key)
                    .map(([key, talent]) => {
                      const rank = (c.talentRank ?? 0) + 1;
                      return (
                        <button
                          type="button"
                          key={key}
                          title={`${talent.description}. Выбор постоянный.`}
                          disabled={
                            busy ||
                            fleetAway(fleet, now) ||
                            rank > 3 ||
                            rank > commanderLevel(c) ||
                            profile.colony.stock.credits < 300 * rank ||
                            profile.colony.stock.supplies < 80 * rank
                          }
                          onClick={() =>
                            send({
                              op: 'commanderTalent',
                              id: c.id,
                              talent: key,
                            })
                          }
                        >
                          {talent.name} · {c.talentRank ?? 0}/3
                          <br />
                          {rank <= 3 ? `${300 * rank} кредитов / ${80 * rank} снабжения` : 'Мастер'}
                        </button>
                      );
                    })}
                </div>
              </article>
            ))}
          </div>
          <h2>Боевые донесения</h2>
          {fleet.reports.map((r, i) => (
            <p key={i}>{r}</p>
          ))}
          {!fleet.reports.length && <p>Боевых столкновений пока не было.</p>}
        </>
      )}
    </section>
  );
}
