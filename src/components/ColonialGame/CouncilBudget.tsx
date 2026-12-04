'use client';
import { useState, type CSSProperties } from 'react';
import type { Empire, EmpireCommand } from '@/lib/colonialGalaxy';
import { RESOURCE_NAMES, type Resource, type Stock } from '@/lib/colonialGame';
import {
  FACTIONS,
  EDICTS,
  LAW_NAMES,
  LAW_OPTIONS,
  politicalCapacity,
  type Politics,
  type Faction,
  type LawAxis,
  type Edict,
} from '@/lib/colonialPolitics';
import {
  COUNCIL_BUDGETS,
  COUNCIL_LAW_AXES,
  COUNCIL_LAW_EFFECTS,
  COUNCIL_EDICT_EFFECTS,
  councilBudget,
  councilCoalition,
  councilLaw,
  councilEdict,
  councilSeats,
  councilFundsReason,
} from '@/lib/colonialCouncilView';
import ResourceIcon from './ResourceIcon';
import AdmiraltyPanel from './AdmiraltyPanel';
import { RealmIcon, RealmMeter } from './RealmDashboard';
import styles from './CouncilBudget.module.css';
const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const resources = Object.keys(RESOURCE_NAMES) as Resource[];
function Costs({ cost }: { cost: Partial<Stock> }) {
  const keys = resources.filter((k) => (cost[k] ?? 0) > 0);
  return (
    <span className={styles.costs}>
      {keys.length
        ? keys.map((k) => (
            <span key={k}>
              <ResourceIcon kind={k} size={16} decorative />
              <span>
                {fmt(cost[k]!)} <small>{RESOURCE_NAMES[k].toLowerCase()}</small>
              </span>
            </span>
          ))
        : 'Нет ресурсных расходов'}
    </span>
  );
}
function Reasons({ items, ready }: { items: (string | null)[]; ready?: string }) {
  const reasons = items.filter((x): x is string => !!x);
  return (
    <div className={styles.reasons} data-blocked={!!reasons.length} aria-live="polite">
      {reasons.length
        ? reasons.map((reason, i) => <p key={i}>{reason}</p>)
        : ready && <p>{ready}</p>}
    </div>
  );
}
export default function CouncilBudget({
  profile: p,
  systems,
  sectors = [],
  busy,
  onCommand,
}: {
  profile: Empire;
  systems: number;
  sectors?: import('@/lib/colonialGalaxy').PublicSector[];
  busy: boolean;
  onCommand: (c: EmpireCommand) => void;
}) {
  const s = p.politics!;
  const [coalition, setCoalition] = useState<[Faction, Faction]>(() => [...s.coalition]);
  const [budget, setBudget] = useState<Politics['budget']>(s.budget);
  const [axis, setAxis] = useState<LawAxis>('tax'),
    [law, setLaw] = useState('low');
  const quote = councilBudget(p, systems, budget),
    coal = councilCoalition(p, coalition);
  const lawQuote = councilLaw(p, systems, axis, law);
  const currentCoalition = councilCoalition(p, s.coalition).seats;
  const proposal = s.proposal;
  const currentLawQuote = proposal
    ? councilLaw(p, systems, proposal.axis, proposal.value)
    : lawQuote;
  const active = Object.values(s.edicts).length;
  const coverage = councilFundsReason(p.colony.stock, quote.current);
  const petition = s.petition;
  const petitionCost: Partial<Stock> = petition
    ? { credits: systems * 200, [petition.resource]: systems * 100 }
    : {};
  return (
    <section className={styles.council} aria-label="Совет и бюджет державы" aria-busy={busy}>
      <header className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>ГОСУДАРСТВЕННЫЕ РЕШЕНИЯ</span>
          <h2>Совет и бюджет</h2>
          <p>
            Кто поддерживает власть, на что уходят ресурсы и какие решения доступны сейчас — в одном
            месте.
          </p>
        </div>
        <div className={styles.heroSeal} aria-hidden="true">
          <RealmIcon kind="systems" />
          <span>100</span>
          <small>делегатов</small>
        </div>
      </header>
      <div className={styles.summary}>
        <div>
          <small>Правящая коалиция</small>
          <b>
            {currentCoalition}
            <em> / 100 мест</em>
          </b>
          <span>
            {currentCoalition >= 51 ? 'Большинство в палате' : 'Нет большинства в палате'}
          </span>
        </div>
        <div data-warning={!!coverage}>
          <small>Покрытие текущего бюджета</small>
          <b>{coverage ? 'Не хватает' : 'Хватает сейчас'}</b>
          <span>Сравнение со складом сейчас, не гарантия оплаты смены</span>
        </div>
        <div>
          <small>Действующие указы</small>
          <b>
            {active}
            <em> / 3</em>
          </b>
          <span>
            {s.arrears ? `Неоплаченных бюджетов: ${s.arrears}` : 'Просроченных бюджетов нет'}
          </span>
        </div>
      </div>
      <nav className={styles.jump} aria-label="Быстрые переходы совета">
        {[
          ['chamber', 'Палата'],
          ['budget', 'Бюджет'],
          ['laws', 'Законы'],
          ['edicts', 'Указы'],
          ['navy', 'Флот'],
        ].map(([id, name], i) => (
          <a key={id} href={`#council-${id}`}>
            <span>0{i + 1}</span>
            {name}
            <RealmIcon kind="arrow" />
          </a>
        ))}
      </nav>
      {busy && <p role="status">Решение сохраняется. Дождитесь ответа сервера.</p>}
      {petition && (
        <article className={styles.petition} aria-label="Обращение к совету">
          <header>
            <span className={styles.eyebrow}>ТРЕБУЕТ РЕШЕНИЯ</span>
            <h2>Обращение: {FACTIONS.find((f) => f.id === petition.faction)!.name}</h2>
            <p>
              Ответ через <b>{Math.max(0, petition.due - p.colony.cycle)} циклов</b>. Истечение
              срока имеет те же последствия, что отказ.
            </p>
          </header>
          <div className={styles.decisions}>
            <div>
              <h3>Инвестировать</h3>
              <Costs cost={petitionCost} />
              <p>Доверие +20 · легитимность +8 · недовольство −12.</p>
              <button
                disabled={busy || !!councilFundsReason(p.colony.stock, petitionCost)}
                onClick={() => onCommand({ op: 'politicalPetition', choice: 'invest' })}
              >
                Финансировать
              </button>
              <Reasons items={[councilFundsReason(p.colony.stock, petitionCost)]} />
            </div>
            <div>
              <h3>Договориться</h3>
              <b>30 мандата</b>
              <p>Доверие +8 · недовольство −5. Без траты ресурсов.</p>
              <button
                disabled={busy || s.mandate < 30}
                onClick={() => onCommand({ op: 'politicalPetition', choice: 'mediate' })}
              >
                Переговоры · 30 мандата
              </button>
              <Reasons items={[s.mandate < 30 ? 'Нужно 30 мандата.' : null]} />
            </div>
            <div>
              <h3>Отклонить</h3>
              <b>Без оплаты</b>
              <p>Доверие −12 · недовольство +10. Решение закрывает обращение.</p>
              <button
                onClick={() => onCommand({ op: 'politicalPetition', choice: 'refuse' })}
                disabled={busy}
              >
                Отказать
              </button>
            </div>
          </div>
          <small>Изменения показателей ограничены диапазоном 0–100.</small>
        </article>
      )}
      <article className={styles.card} id="council-chamber" aria-label="Состав палаты и коалиция">
        <header className={styles.sectionHead}>
          <div>
            <span className={styles.eyebrow}>01 / ПРЕДСТАВИТЕЛЬСТВО</span>
            <h2>Палата ста делегатов</h2>
          </div>
          <span className={styles.badge}>
            Конгресс через {Math.max(0, s.electionCycle - p.colony.cycle)} циклов
          </span>
        </header>
        <div className={styles.chamberGrid}>
          <div>
            <svg
              className={styles.hemicycle}
              viewBox="0 0 360 215"
              role="img"
              aria-label={`Распределение 100 мест. Коалиция: ${currentCoalition} мест.`}
            >
              <path
                d="M24 180A156 156 0 0 1 336 180"
                fill="none"
                stroke="#567486"
                strokeDasharray="2 6"
              />
              {councilSeats(s).map((seat, i) => (
                <circle
                  key={i}
                  cx={seat.x}
                  cy={seat.y}
                  r={seat.coalition ? 5.2 : 4.3}
                  fill={seat.color}
                  opacity={seat.coalition ? 1 : 0.4}
                  data-council-seat
                  data-coalition={seat.coalition}
                >
                  <title>
                    {FACTIONS.find((f) => f.id === seat.faction)!.name}
                    {seat.coalition ? ' · правящая коалиция' : ''}
                  </title>
                </circle>
              ))}
              <text x="180" y="151" textAnchor="middle" className={styles.seatNumber}>
                {currentCoalition}
              </text>
              <text x="180" y="170" textAnchor="middle">
                мест коалиции
              </text>
              <text x="180" y="204" textAnchor="middle">
                Для чтения закона нужны 51 голос и легитимность ≥40
              </text>
            </svg>
            <p className={styles.caption}>
              Яркие места — правящая коалиция. Места коалиции не равны голосам за каждый закон:
              поддержка зависит от взглядов и доверия групп.
            </p>
            <div className={styles.factions}>
              {FACTIONS.map((f) => (
                <div key={f.id} style={{ '--faction': f.color } as CSSProperties}>
                  <div>
                    <i />
                    <span>
                      {f.name}
                      {s.coalition.includes(f.id) && <small>В правящей коалиции</small>}
                    </span>
                    <b>
                      {s.seats[f.id]}
                      <small>мест</small>
                    </b>
                  </div>
                  <div>
                    <span>Доверие</span>
                    <RealmMeter value={s.approval[f.id]} max={100} label={`Доверие: ${f.name}`} />
                    <b>{s.approval[f.id]}%</b>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className={styles.coalitionPanel}>
            <span className={styles.eyebrow}>КОНСТРУКТОР КОАЛИЦИИ</span>
            <h3>Выберите двух партнёров</h3>
            <p>
              Выбор пока ничего не меняет. Формирование стоит 15 мандата, 15 000 кредитов и сразу
              снижает легитимность на 5.
            </p>
            {[0, 1].map((i) => (
              <label key={i}>
                Партнёр {i + 1}
                <select
                  value={coalition[i]}
                  onChange={(e) => {
                    const next: [Faction, Faction] = [...coalition];
                    next[i] = e.target.value as Faction;
                    setCoalition(next);
                  }}
                >
                  {FACTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div className={styles.preview} aria-label="Предпросмотр коалиции">
              <small>ПРЕДПРОСМОТР · НЕ ПРИМЕНЕНО</small>
              <strong>
                {coal.seats}
                <em> / 100 мест</em>
              </strong>
              <RealmMeter value={coal.seats} max={100} label="Места выбранной коалиции" />
              <p>
                {coal.penalty
                  ? `Идеологический штраф к целевой легитимности: −${coal.penalty}.`
                  : 'Идеологического штрафа этой пары нет.'}
              </p>
              <small>Это вклад в целевую легитимность, не немедленная потеря за ход.</small>
            </div>
            <button
              className={styles.primary}
              disabled={busy || !!coal.reasons.length}
              onClick={() => onCommand({ op: 'politicalCoalition', factions: coalition })}
            >
              Сформировать коалицию · 15 мандата · 15 000 кредитов
            </button>
            <Reasons
              items={coal.reasons}
              ready="Состав изменится только после подтверждения сервером."
            />
          </div>
        </div>
      </article>
      <article className={styles.card} id="council-budget" aria-label="Планирование бюджета">
        <header className={styles.sectionHead}>
          <div>
            <span className={styles.eyebrow}>02 / ФИНАНСИРОВАНИЕ</span>
            <h2>Бюджет и управляемость</h2>
          </div>
          <span className={styles.badge}>Действует: {COUNCIL_BUDGETS[s.budget].name}</span>
        </header>
        <p>
          Сравните варианты, затем примените выбранный режим. Множитель меняет только базовые
          расходы кредитов и снабжения; содержание указов считается отдельно.
        </p>
        <div className={styles.budgetModes} role="group" aria-label="Режим финансирования">
          {(Object.keys(COUNCIL_BUDGETS) as Politics['budget'][]).map((id) => {
            const meta = COUNCIL_BUDGETS[id],
              q = councilBudget(p, systems, id);
            return (
              <button
                key={id}
                aria-pressed={budget === id}
                onClick={() => setBudget(id)}
                data-budget-mode={id}
              >
                <span>
                  {meta.name}
                  {s.budget === id && <small>Действует сейчас</small>}
                </span>
                <b>{meta.factor}</b>
                <p>{meta.description}</p>
                <Costs cost={{ credits: q.preview.credits, supplies: q.preview.supplies }} />
                <small>за смену · {meta.consequence}</small>
              </button>
            );
          })}
        </div>
        <div className={styles.budgetGrid}>
          <div
            className={styles.resourceTable}
            role="table"
            aria-label="Сравнение расходов бюджета"
          >
            <div role="row">
              <span role="columnheader">Ресурс</span>
              <span role="columnheader">Сейчас / смена</span>
              <span role="columnheader">Выбрано / смена</span>
              <span role="columnheader">На складе</span>
            </div>
            {resources
              .filter((k) => quote.current[k] || quote.preview[k])
              .map((k) => (
                <div
                  key={k}
                  role="row"
                  data-budget-resource={k}
                  data-short={p.colony.stock[k] < quote.preview[k]}
                >
                  <span role="cell">
                    <ResourceIcon kind={k} size={18} decorative />
                    {RESOURCE_NAMES[k]}
                  </span>
                  <b role="cell">{fmt(quote.current[k])}</b>
                  <b role="cell">
                    {fmt(quote.preview[k])}
                    <small>
                      {quote.preview[k] === quote.current[k]
                        ? 'Без изменения'
                        : `${quote.preview[k] > quote.current[k] ? '+' : ''}${fmt(quote.preview[k] - quote.current[k])}`}
                    </small>
                  </b>
                  <span role="cell">
                    {fmt(p.colony.stock[k])}
                    {p.colony.stock[k] < quote.preview[k] && (
                      <small>Не хватает {fmt(quote.preview[k] - p.colony.stock[k])}</small>
                    )}
                  </span>
                </div>
              ))}
          </div>
          <div className={styles.budgetDecision}>
            <span className={styles.eyebrow}>ВЫБРАНО</span>
            <h3>{COUNCIL_BUDGETS[budget].name}</h3>
            <p>
              {COUNCIL_BUDGETS[budget].consequence} Показатели общества меняются постепенно к
              целевым значениям.
            </p>
            <div className={styles.coverage} data-short={!!quote.missing.length}>
              <RealmIcon kind="shield" />
              <span>
                {quote.missing.length
                  ? 'Выбранный бюджет не покрыт складом сейчас'
                  : 'Текущего склада хватает на выбранный бюджет'}
              </span>
            </div>
            <small>
              Проверка предварительная: производство и расходы до оплаты следующего бюджета могут
              изменить запас. Применение режима не списывает содержание немедленно.
            </small>
            <button
              className={styles.primary}
              disabled={busy || !!quote.reasons.length}
              onClick={() => onCommand({ op: 'politicalBudget', budget })}
            >
              Применить бюджет · 5 мандата
            </button>
            <Reasons items={quote.reasons} ready="Готово к смене режима. Стоимость: 5 мандата." />
          </div>
        </div>
        <div className={styles.rules}>
          <div>
            <b>Если бюджет не оплачен</b>
            <p>
              Частичного списания нет. Легитимность −4, недовольство +5; к штрафу нестабильности
              добавляется 8%. Необеспеченные указы отменяются без возврата и без сброса
              восстановления.
            </p>
          </div>
          <div>
            <b>Административная нагрузка</b>
            <p>
              {systems} систем / {politicalCapacity(p, systems)} ёмкости. Каждые 12 лишних систем
              снижают выпуск на 1% (до 25%); недовольство — на 0,25% за пункт. Итоговая политическая
              поправка не ниже −45%.
            </p>
          </div>
        </div>
      </article>
      <article className={styles.card} id="council-laws" aria-label="Законодательство">
        <header>
          <span className={styles.eyebrow}>03 / ЗАКОНОДАТЕЛЬСТВО</span>
          <h2>Законы и три чтения</h2>
        </header>
        <div className={styles.currentLaws}>
          {(Object.keys(COUNCIL_LAW_AXES) as LawAxis[]).map((a) => (
            <div key={a}>
              <small>{COUNCIL_LAW_AXES[a]} · действует</small>
              <b>{LAW_NAMES[s.laws[a]]}</b>
              <p>{COUNCIL_LAW_EFFECTS[s.laws[a]]}</p>
            </div>
          ))}
        </div>
        <div className={styles.lawGrid}>
          <div>
            {proposal ? (
              <>
                <span className={styles.badge}>На рассмотрении</span>
                <h3>{LAW_NAMES[proposal.value]}</h3>
                <p>{COUNCIL_LAW_EFFECTS[proposal.value]}</p>
                <p>
                  До предельного срока: {Math.max(0, 12 - (p.colony.cycle - proposal.startedCycle))}{' '}
                  циклов. Если проект не завершён за 12 циклов, он отклоняется без возврата средств.
                </p>
              </>
            ) : (
              <>
                <h3>Подготовить законопроект</h3>
                <div className={styles.formRow}>
                  <label>
                    Область
                    <select
                      value={axis}
                      onChange={(e) => {
                        const next = e.target.value as LawAxis;
                        setAxis(next);
                        setLaw(LAW_OPTIONS[next][0]);
                      }}
                    >
                      {(Object.keys(COUNCIL_LAW_AXES) as LawAxis[]).map((a) => (
                        <option key={a} value={a}>
                          {COUNCIL_LAW_AXES[a]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Проект
                    <select value={law} onChange={(e) => setLaw(e.target.value)}>
                      {LAW_OPTIONS[axis].map((value) => (
                        <option key={value} value={value}>
                          {LAW_NAMES[value]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className={styles.lawEffect}>{COUNCIL_LAW_EFFECTS[law]}</p>
                <small>Для внесения: 20 мандата и</small>
                <Costs cost={lawQuote.cost} />
                <button
                  className={styles.primary}
                  disabled={busy || !!lawQuote.reasons.length}
                  onClick={() => onCommand({ op: 'politicalLaw', axis, value: law })}
                >
                  Внести проект · 20 мандата
                </button>
                <Reasons
                  items={lawQuote.reasons}
                  ready="Палата свободна. Можно внести проект; голосование идёт в последующие смены."
                />
              </>
            )}
          </div>
          <div className={styles.votePanel} aria-label="Поддержка законопроекта">
            <span className={styles.eyebrow}>ПОДДЕРЖКА В ПАЛАТЕ</span>
            <strong>
              {currentLawQuote.votes}
              <em> / 100 голосов</em>
            </strong>
            <div
              className={styles.voteBar}
              role="img"
              aria-label={`${currentLawQuote.votes} голосов, необходимо 51`}
            >
              <i style={{ width: `${currentLawQuote.votes}%` }} />
              <span />
            </div>
            <small>Порог: 51 голос · легитимность: {s.legitimacy}/40</small>
            <div className={styles.supporters}>
              {currentLawQuote.supporters.map((f) => (
                <span key={f.id} data-supports={f.supports}>
                  {f.supports ? '✓' : '—'} {f.name} · {s.seats[f.id]}
                </span>
              ))}
            </div>
            <p>
              Идейные сторонники голосуют за; остальные присоединяются при доверии ≥70. Коалиция
              сама по себе не гарантирует голоса.
            </p>
            <div className={styles.readings} aria-label="Чтения законопроекта">
              {[1, 2, 3].map((step) => (
                <div key={step} data-done={(proposal?.progress ?? 0) >= step}>
                  <b>{(proposal?.progress ?? 0) >= step ? '✓' : step}</b>
                  <span>Чтение {step}</span>
                  <progress
                    max={1}
                    value={Math.max(0, Math.min(1, (proposal?.progress ?? 0) - (step - 1)))}
                    aria-label={`Чтение ${step}`}
                  />
                </div>
              ))}
            </div>
            <small>
              Прогресс: {fmt(proposal?.progress ?? 0)}/3. Ускорение институтами учитывается
              сервером.
            </small>
            {(currentLawQuote.votes < 51 || s.legitimacy < 40) && (
              <p className={styles.warning}>
                Для продвижения чтений{' '}
                {currentLawQuote.votes < 51
                  ? `не хватает ${51 - currentLawQuote.votes} голосов`
                  : ''}
                {currentLawQuote.votes < 51 && s.legitimacy < 40 ? ' и ' : ''}
                {s.legitimacy < 40 ? 'нужна легитимность 40' : ''}. Внести оплаченный проект можно
                заранее, но прохождение не гарантировано.
              </p>
            )}
          </div>
        </div>
      </article>
      <article className={styles.card} id="council-edicts" aria-label="Управление указами">
        <header className={styles.sectionHead}>
          <div>
            <span className={styles.eyebrow}>04 / ВРЕМЕННЫЕ ПРОГРАММЫ</span>
            <h2>Государственные указы</h2>
          </div>
          <div className={styles.slots} aria-label={`Занято мест указов: ${active} из 3`}>
            {[0, 1, 2].map((i) => (
              <span key={i} data-filled={i < active}>
                {i < active ? '◆' : '◇'}
              </span>
            ))}
            <b>{active}/3</b>
          </div>
        </header>
        <p>
          Указ действует 6 циклов. Повторный запуск — через 18 циклов после начала, даже при
          досрочной отмене. Показанные эффекты входят в общие пределы институтов и указов; это не
          обещание прибавки сверх лимита.
        </p>
        <div className={styles.edicts}>
          {(Object.keys(EDICTS) as Edict[]).map((id) => {
            const e = EDICTS[id],
              q = councilEdict(p, systems, id);
            return (
              <article key={id} aria-label={e.name} data-edict={id} data-active={!!q.active}>
                <header>
                  <span className={styles.edictSymbol}>
                    <RealmIcon
                      kind={
                        id === 'frontier'
                          ? 'systems'
                          : id === 'science'
                            ? 'reform'
                            : id === 'relief'
                              ? 'shield'
                              : 'pulse'
                      }
                    />
                  </span>
                  <span className={styles.badge}>
                    {q.active ? 'Действует' : q.wait ? 'Восстановление' : 'Готов к запуску'}
                  </span>
                </header>
                <h3>{e.name}</h3>
                <b className={styles.effect}>{COUNCIL_EDICT_EFFECTS[id]}</b>
                {q.active ? (
                  <>
                    <p>Осталось {q.remaining} из 6 циклов</p>
                    <RealmMeter value={q.remaining} max={6} label={`Остаток срока: ${e.name}`} />
                  </>
                ) : (
                  <>
                    <small>Запуск · 25 мандата и</small>
                    <Costs cost={q.cost} />
                  </>
                )}
                <div className={styles.edictUpkeep}>
                  <small>Дополнительное содержание за смену</small>
                  <Costs cost={q.upkeep} />
                </div>
                <button
                  disabled={busy || !!q.reasons.length}
                  aria-label={`${q.active ? 'Отменить указ' : 'Ввести указ'}: ${e.name}`}
                  onClick={() => onCommand({ op: 'politicalEdict', edict: id, enabled: !q.active })}
                >
                  {q.active
                    ? 'Отменить указ'
                    : q.wait
                      ? `Восстановление ${q.wait} циклов`
                      : 'Ввести указ'}
                </button>
                <Reasons items={q.reasons} />
                {q.active && (
                  <small>
                    Отмена без возврата. Повторный запуск не раньше смены {s.edictReady[id]}.
                  </small>
                )}
              </article>
            );
          })}
        </div>
      </article>
      <details className={styles.journal}>
        <summary>Журнал государства · {s.log.length}</summary>
        <ol>
          {s.log.map((event, i) => (
            <li key={i}>
              <small>Смена {event.cycle}</small>
              {event.text}
            </li>
          ))}
        </ol>
      </details>
      <AdmiraltyPanel profile={p} sectors={sectors} busy={busy} onCommand={onCommand} />
    </section>
  );
}
