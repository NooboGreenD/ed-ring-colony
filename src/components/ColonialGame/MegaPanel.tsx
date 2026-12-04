'use client';
import { dysonOutput, dysonBonus } from '@/lib/colonialMegastructures';
import { useState } from 'react';
import {
  empireProduction,
  type Empire,
  type EmpireCommand,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import type { Resource } from '@/lib/colonialGame';
import {
  MEGA_TYPES,
  MEGA_AXES,
  MEGA_AXIS_EFFECTS,
  MEGA_SKILLS,
  MEGA_PRICES,
  MEGA_RESOURCES,
  megaSkillCost,
  type MegaType,
} from '@/lib/colonialStateMegasCatalog';
import {
  megaUnlock,
  megaLimits,
  maxedMegaColony,
  megaRank,
  megaResearchQuote,
  megaReserveCapacity,
  megaPrincipalCap,
  megaOrderLimit,
  megaRoute,
  megaContractQuote,
  MEGA_TOURISM_MODES,
  MEGA_RECIPES,
  activeMegaSites,
} from '@/lib/colonialStateMegas';
import { GALAXY_NEIGHBORS } from '@/lib/colonialGalaxyMap';
import { POLITICAL_BRANCHES } from '@/lib/colonialPoliticsCatalog';
import MegaIcon from './MegaIcon';
import AdmiraltyPanel from './AdmiraltyPanel';
import styles from './MegaPanel.module.css';
const labels: Record<Resource, string> = {
  credits: 'Кредиты',
  ore: 'Руда',
  alloy: 'Сплавы',
  parts: 'Компоненты',
  supplies: 'Снабжение',
  data: 'Исследования',
};
const statusNames = {
  building: 'Строительство',
  operational: 'Работает',
  quota: 'Приостановлен: территориальный лимит',
  disabled: 'Консервация',
  shortfall: 'Не хватает ресурсов',
};
const modes = {
  leisure: 'Отдых: 50 кредитов / посетитель',
  congress: 'Конгрессы: 30 кредитов + 3 исследования / посетитель',
  ecology: 'Экотуризм: 30 кредитов, вдвое меньше снабжения',
};
const recipes = {
  alloy: 'Сплавы: 200 руды + 100 кредитов + 20 снабжения → 40 сплавов',
  parts: 'Компоненты: 60 сплавов + 100 руды + 200 кредитов → 35 компонентов',
  recycling: 'Вторсырьё: 30 компонентов + 20 снабжения → 150 руды + 10 исследований',
};
const fmt = (v: object) =>
  Object.entries(v)
    .filter(([, n]) => n)
    .map(([k, n]) => `${labels[k as Resource]} ${Number(n).toLocaleString('ru-RU')}`)
    .join(' · ') || '—';
export default function MegaPanel({
  profile,
  sectors,
  target,
  busy,
  send,
}: {
  profile: Empire;
  sectors: PublicSector[];
  target: PublicSector;
  busy: boolean;
  send: (c: EmpireCommand) => void;
}) {
  const [resource, setResource] = useState<Resource>('credits'),
    [amount, setAmount] = useState(1000),
    [destination, setDestination] = useState(''),
    [batches, setBatches] = useState(1),
    [side, setSide] = useState<'buy' | 'sell'>('sell'),
    [quantity, setQuantity] = useState(100);
  if (!profile.politics) return null;
  const own = sectors.filter((s) => s.relation === 'own'),
    limits = megaLimits(own.length),
    sites = profile.megaprojects?.sites ?? {},
    site = sites[target.id],
    all = Object.values(sites),
    active = activeMegaSites(profile, own),
    report = empireProduction(profile, own).megaprojects.sites.find(
      (s) => s.id === target.id,
    ),
    operational = !!site?.ready && site.enabled && active.has(target.id),
    afford = (v: object) =>
      Object.entries(v).every(
        ([k, n]) => profile.colony.stock[k as Resource] >= Number(n),
      ),
    cmd = (c: EmpireCommand) => send(c),
    maxed = maxedMegaColony(profile, target),
    route = megaRoute(target.id, Number(destination), own),
    quote = site && route ? megaContractQuote(site, route, batches) : null,
    research = site?.type === 'research'
      ? megaResearchQuote(site, GALAXY_NEIGHBORS[target.id].filter(id => own.some(s => s.id === id)).length)
      : null;
  return (
    <section className={styles.panel} aria-label="Государственные мегаконструкции">
      <header>
        <div>
          <small>СУВЕРЕННАЯ ИНФРАСТРУКТУРА</small>
          <h2>Мегаконструкции</h2>
        </div>
        <strong>
          {all.length} / {limits.total} объектов
        </strong>
      </header>
      <p>
        Один объект на 50 систем, один каждого типа на 150 систем. На планете — только
        один объект. При потере систем лишние объекты приостанавливаются по дате
        основания, но не удаляются. Потеря самой колонии уничтожает объект и его
        содержимое.
      </p>
      <p>
        Завершённый объект заменяет обычный ресурсный выпуск колонии и её районов.
        Отключённый объект не возвращается к прежней экономике. Содержание и операции
        оплачиваются каждый цикл; обычная экономика домашней колонии не меняется.
      </p>
      {!site ? (
        <>
          <p>
            {maxed
              ? 'Колония полностью развита и готова к преобразованию.'
              : 'Для строительства: постоянная собственная колония, инфраструктура 3/3, гарнизон 5/5, все четыре района 3/3.'}
          </p>
          <div className={styles.catalog}>
            {(Object.keys(MEGA_TYPES) as MegaType[]).map((type) => {
              const t = MEGA_TYPES[type],
                unlock = megaUnlock(profile, type),
                count = all.filter((s) => s.type === type).length;
              return (
                <article key={type} style={{ borderColor: t.color + '55' }}>
                  <h3>
                    <MegaIcon type={type} />
                    {t.name}
                  </h3>
                  <p>{t.description}</p>
                  <small>
                    Реформы: {unlock.total}/{t.total} всего · ветвь{' '}
                    {POLITICAL_BRANCHES.find((b) => b.id === t.branch)?.name}:{' '}
                    {unlock.branch}/{t.reforms} · объектов {count}/{limits.perType}
                  </small>
                  <p>{fmt(MEGA_PRICES[type])}</p>
                  <small>
                    {t.cycles} оплаченных циклов стройки · за цикл: 1000 кредитов, 100
                    сплавов, 100 компонентов, 50 снабжения
                  </small>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !maxed ||
                      !unlock.ready ||
                      all.length >= limits.total ||
                      count >= limits.perType ||
                      !afford(MEGA_PRICES[type])
                    }
                    onClick={() =>
                      cmd({ op: 'megaBuild', sector: target.id, kind: type })
                    }
                  >
                    Преобразовать колонию
                  </button>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className={styles.site}>
            <h3>
              <MegaIcon type={site.type} />
              {MEGA_TYPES[site.type].name}
            </h3>
            <strong>{statusNames[report?.status ?? site.lastStatus]}</strong>
            <p>
              {site.ready
                ? `Построен · улучшений ${site.learned.length} / 50`
                : `Стройка ${site.progress} / ${MEGA_TYPES[site.type].cycles} оплаченных циклов`}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                cmd({
                  op: 'megaToggle',
                  sector: target.id,
                  enabled: !site.enabled,
                })
              }
            >
              {site.enabled ? 'Законсервировать' : 'Включить объект'}
            </button>
            {report && (
              <>
                <p>Следующий цикл, выпуск: {fmt(report.income)}</p>
                <p>Расход: {fmt(report.cost)}</p>
              </>
            )}
            <small>
              Порядок цикла: домашнее производство → доход колоний и политика → объекты по
              номеру системы. Наибольший выпуск не гарантирован без входных ресурсов.
            </small>
          </div>
          {site.ready && site.type === 'admiralty' && <AdmiraltyPanel profile={profile} sectors={sectors} busy={busy} onCommand={send} host={target.id} />}
          {site.ready && (
            <>
              <div className={styles.controls}>
                {(site.type === 'warehouse' ||
                  site.type === 'bank' ||
                  site.type === 'exchange') && (
                  <>
                    {site.type !== 'bank' && (
                      <label>
                        Ресурс
                        <select
                          value={
                            site.type === 'exchange' && resource === 'credits'
                              ? 'ore'
                              : resource
                          }
                          onChange={(e) => setResource(e.target.value as Resource)}
                        >
                          {MEGA_RESOURCES.filter(
                            (k) => site.type !== 'exchange' || k !== 'credits',
                          ).map((k) => (
                            <option key={k} value={k}>
                              {labels[k]}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      {site.type === 'exchange' ? 'Объём заявки' : 'Сумма'}
                      <input
                        type="number"
                        min="1"
                        max={site.type === 'exchange' ? megaOrderLimit(site) : 3000000}
                        value={site.type === 'exchange' ? quantity : amount}
                        onChange={(e) =>
                          site.type === 'exchange'
                            ? setQuantity(Math.max(1, Math.floor(Number(e.target.value))))
                            : setAmount(Math.max(1, Math.floor(Number(e.target.value))))
                        }
                      />
                    </label>
                  </>
                )}
                {site.type === 'warehouse' && (
                  <>
                    <p>
                      Отдельный резерв: {fmt(site.reserve)}. Лимит каждого ресурса:{' '}
                      {megaReserveCapacity(site).toLocaleString('ru-RU')}.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        cmd({
                          op: 'megaReserve',
                          sector: target.id,
                          resource,
                          amount,
                          mode: 'deposit',
                        })
                      }
                    >
                      В резерв
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        cmd({
                          op: 'megaReserve',
                          sector: target.id,
                          resource,
                          amount,
                          mode: 'withdraw',
                        })
                      }
                    >
                      Забрать
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        cmd({
                          op: 'megaAutoReserve',
                          sector: target.id,
                          enabled: !site.autoReserve,
                        })
                      }
                    >
                      Автосбор выше 90% общего склада: {site.autoReserve ? 'вкл' : 'выкл'}
                    </button>
                    <button
                      type="button"
                      disabled={
                        busy || !operational || profile.colony.cycle < site.cooldown
                      }
                      onClick={() => cmd({ op: 'megaRelief', sector: target.id })}
                    >
                      Распределить помощь: +5 мандата, −3 беспорядков
                    </button>
                    <small>
                      Помощь: 1000 кредитов и{' '}
                      {Math.ceil(1000 * (1 - 0.02 * megaRank(site, 'efficiency')))}{' '}
                      снабжения из резерва. Восстановление до цикла {site.cooldown}.
                    </small>
                  </>
                )}
                {site.type === 'bank' && (
                  <>
                    <p>
                      Капитал: {site.principal.toLocaleString('ru-RU')} /{' '}
                      {megaPrincipalCap(site).toLocaleString('ru-RU')} кредитов ·
                      проценты: {site.interest.toLocaleString('ru-RU')} · блокировка до
                      цикла {site.lockedUntil}.
                    </p>
                    <small>
                      Процент за цикл:{' '}
                      {(100 * (0.001 + 0.0001 * megaRank(site, 'output'))).toFixed(2)}
                      %, не более {2000 + 500 * megaRank(site, 'capacity')} кредитов.
                      Накопленные проценты ограничены 2 000 000. Пополнение продлевает
                      блокировку всего вклада; проценты не капитализируются.
                    </small>
                    {(['deposit', 'withdraw', 'collect'] as const).map((mode, i) => (
                      <button
                        type="button"
                        key={mode}
                        disabled={
                          busy ||
                          (mode === 'withdraw' && profile.colony.cycle < site.lockedUntil)
                        }
                        onClick={() =>
                          cmd({
                            op: 'megaBank',
                            sector: target.id,
                            amount,
                            mode,
                          })
                        }
                      >
                        {
                          [
                            'Внести кредитный вклад',
                            'Вернуть капитал',
                            'Забрать проценты',
                          ][i]
                        }
                      </button>
                    ))}
                  </>
                )}
                {site.type === 'exchange' && (
                  <>
                    <label>
                      Направление
                      <select
                        value={side}
                        onChange={(e) => setSide(e.target.value as 'buy' | 'sell')}
                      >
                        <option value="sell">Продажа</option>
                        <option value="buy">Покупка</option>
                      </select>
                    </label>
                    <p>
                      Заявка:{' '}
                      {site.order
                        ? `${site.order.side === 'buy' ? 'Покупка' : 'Продажа'} ${site.order.quantity} ${labels[site.order.resource]}`
                        : 'не задана'}
                      . Лимит {megaOrderLimit(site)}. Следующая сессия не ранее цикла{' '}
                      {site.cooldown}.
                    </p>
                    <small>
                      Базовые цены: руда 4, сплавы 12, компоненты 18, снабжение 5,
                      исследования 20 кредитов. Покупка ×
                      {(1.25 - 0.01 * megaRank(site, 'efficiency')).toFixed(2)}, продажа ×
                      {(0.65 + 0.01 * megaRank(site, 'efficiency')).toFixed(2)}. Заявка
                      повторяется только при наличии оплаты и места на общем складе.
                    </small>
                    <button
                      type="button"
                      disabled={busy || !operational || quantity > megaOrderLimit(site)}
                      onClick={() =>
                        cmd({
                          op: 'megaOrder',
                          sector: target.id,
                          side,
                          resource: resource === 'credits' ? 'ore' : resource,
                          quantity,
                        })
                      }
                    >
                      Сохранить заявку
                    </button>
                  </>
                )}
                {site.type === 'tradeHub' && (
                  <>
                    <p>
                      {site.shipment
                        ? `Груз в пути: ${site.shipment.route.map((n) => n + 1).join(' → ')} · прибытие цикл ${site.shipment.due} · ${fmt(site.shipment.income)}`
                        : 'Можно отправить один оплаченный груз.'}
                    </p>
                    <label>
                      Пункт назначения
                      <select
                        value={destination}
                        onChange={(e) => setDestination(e.target.value)}
                      >
                        <option value="">Выберите колонию</option>
                        {own
                          .filter((s) => s.id !== target.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              Система {s.id + 1}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      Партии
                      <input
                        type="number"
                        min="1"
                        max={1 + megaRank(site, 'capacity')}
                        value={batches}
                        onChange={(e) =>
                          setBatches(Math.max(1, Math.floor(Number(e.target.value))))
                        }
                      />
                    </label>
                    {quote && destination !== '' ? (
                      <p>
                        Маршрут: {route!.map((n) => n + 1).join(' → ')} · груз{' '}
                        {fmt(quote.cargo)} · {quote.duration} циклов · выручка{' '}
                        {fmt(quote.income)}
                      </p>
                    ) : (
                      <p>Нужен маршрут до 12 переходов только по своим системам.</p>
                    )}
                    <button
                      type="button"
                      disabled={
                        busy ||
                        !operational ||
                        !!site.shipment ||
                        !quote ||
                        destination === '' ||
                        batches > 1 + megaRank(site, 'capacity') ||
                        !afford(quote?.cargo ?? {})
                      }
                      onClick={() =>
                        cmd({
                          op: 'megaContract',
                          sector: target.id,
                          destination: Number(destination),
                          batches,
                        })
                      }
                    >
                      Оплатить и отправить контракт
                    </button>
                  </>
                )}
                {site.type === 'tourism' && (
                  <>
                    <p>
                      Привлекательность {site.appeal}/100 · посетителей {site.visitors} ·
                      текущая программа: {modes[site.tourismMode]}.
                    </p>
                    <small>
                      Поток зависит от территории, легитимности и беспорядков. Без
                      снабжения посетители не обслуживаются. Конгресс при 10+ посетителях:
                      +1 мандат (всего до +3 за цикл). Обновление: 2000 кредитов, 500
                      исследований, 1000 снабжения; +25 привлекательности; восстановление
                      до цикла {site.cooldown}.
                    </small>
                    {MEGA_TOURISM_MODES.map((mode) => (
                      <button
                        type="button"
                        key={mode}
                        disabled={
                          busy || !operational || profile.colony.cycle < site.cooldown
                        }
                        onClick={() =>
                          cmd({ op: 'megaTourism', sector: target.id, mode })
                        }
                      >
                        {modes[mode]}
                      </button>
                    ))}
                  </>
                )}
                {site.type === 'research' && research && (
                  <div data-research-experiment>
                    <h4>Экспериментальная программа</h4>
                    <p>Оплачено этапов: {site.researchProgress ?? 0}/{research.cycles}.
                      Параллельных лабораторий: {research.batches}.</p>
                    <progress aria-label="Прогресс научной серии" max={research.cycles}
                      value={Math.min(site.researchProgress ?? 0, research.cycles)} />
                    <p>Следующий оплаченный этап: {fmt(research.input)} сверх содержания.</p>
                    <p>Публикация завершённой серии: {dysonOutput(profile.colony, 'data', research.publication).toLocaleString('ru-RU')} исследований.
                      Базовый выпуск: {dysonOutput(profile.colony, 'data', research.baseline)} исследований за цикл при оплаченном содержании.</p>
                    <small data-research-dyson>Бонус Дайсона +{dysonBonus(profile.colony)}% уже включён в выпуск и публикацию; входы и содержание не умножаются.</small>
                    <small>Эксперименты идут автоматически, только при оплате каждого этапа.
                      Нехватка ресурсов, консервация или лимит территории сохраняют, но не продвигают серию.
                      Потеря колонии уничтожает неопубликованные результаты. Улучшения применяются к следующему оплаченному этапу;
                      если длительность сокращена, публикация всё равно требует оплаты ещё одного этапа.</small>
                  </div>
                )}
                {site.type === 'foundry' && (
                  <>
                    <p>
                      Текущая линия: {recipes[site.recipe]}. Следующая партия не ранее
                      цикла {site.cooldown}.
                    </p>
                    {MEGA_RECIPES.map((recipe) => (
                      <button
                        type="button"
                        key={recipe}
                        disabled={busy || !operational || site.recipe === recipe}
                        onClick={() =>
                          cmd({ op: 'megaRecipe', sector: target.id, recipe })
                        }
                      >
                        {recipes[recipe]}
                      </button>
                    ))}
                  </>
                )}
              </div>
              <h3>Дерево объекта · {site.learned.length} / 50</h3>
              <p>
                Пять ветвей по десять навыков. Следующая ступень требует предыдущую;
                боковые ветви — первый навык выпуска, их VI ступень — третий. Все
                улучшения постоянные и относятся только к этому объекту.
              </p>
              <div className={styles.tree}>
                {MEGA_AXES.map((axis, a) => (
                  <section key={axis}>
                    <h4>
                      {MEGA_TYPES[site.type].programs[a]} · {megaRank(site, axis)}/10
                    </h4>
                    <small>{MEGA_AXIS_EFFECTS[site.type][axis]}</small>
                    {MEGA_SKILLS.filter(
                      (n) => n.type === site.type && n.axis === axis,
                    ).map((n) => {
                      const learned = site.learned.includes(n.id),
                        available = n.parents.every((id) => site.learned.includes(id)),
                        cost = megaSkillCost(n, site.learned.length);
                      return (
                        <button
                          type="button"
                          key={n.id}
                          data-mega-skill={n.id}
                          title={`${n.name}\n${fmt(cost)}`}
                          disabled={busy || learned || !available || !afford(cost)}
                          onClick={() =>
                            cmd({
                              op: 'megaLearn',
                              sector: target.id,
                              node: n.id,
                            })
                          }
                        >
                          <b>
                            {learned ? '✓' : n.tier} · {n.name}
                          </b>
                          <small>
                            {learned
                              ? 'Принято'
                              : !available
                                ? 'Требуется предыдущая ступень'
                                : fmt(cost)}
                          </small>
                        </button>
                      );
                    })}
                  </section>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {!!profile.megaprojects?.log.length && (
        <details>
          <summary>Журнал мегаконструкций</summary>
          {profile.megaprojects.log.map((e, i) => (
            <p key={i}>
              Цикл {e.cycle}: {e.text}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
