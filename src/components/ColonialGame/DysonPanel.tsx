'use client';
import { useId, useState } from 'react';
import type { Empire, EmpireCommand, empireProduction } from '@/lib/colonialGalaxy';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import { DYSON_STAGES } from '@/lib/colonialMegastructures';
import { dysonProject, dysonContribution } from '@/lib/colonialDysonView';
import BuildingIcon from './BuildingIcon';
import ResourceIcon from './ResourceIcon';
import DysonIncome from './DysonIncome';
import styles from './DysonPanel.module.css';
const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div
      className={styles.meter}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <i style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}
function Star({ stage, progress }: { stage: number; progress: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <div
      className={styles.star}
      role="img"
      aria-label={`Сфера Дайсона: завершено этапов ${stage} из 5`}
    >
      <svg viewBox="0 0 420 300" aria-hidden="true">
        <defs>
          <radialGradient id={`dyson-${id}`}>
            <stop stopColor="#fff9d9" />
            <stop offset=".15" stopColor="#ffe6a4" />
            <stop offset=".4" stopColor="#e8ad46" stopOpacity=".9" />
            <stop offset="1" stopColor="#e98c24" stopOpacity="0" />
          </radialGradient>
        </defs>
        {[28, 76, 145, 270, 350, 391].map((x, i) => (
          <circle key={x} cx={x} cy={32 + ((i * 47) % 230)} r="1" fill="#8397a2" />
        ))}
        <circle cx="210" cy="142" r="79" fill={`url(#dyson-${id})`} />
        <circle cx="210" cy="142" r="27" fill="#ffe2a3" opacity=".8" />
        {DYSON_STAGES.map((s, i) => (
          <g key={s.name} transform={`rotate(${i * 36} 210 142)`}>
            <ellipse
              cx="210"
              cy="142"
              rx={88 + i * 13}
              ry={30 + i * 12}
              fill="none"
              stroke={i < stage ? '#e8bb6f' : i === stage ? '#9f8a61' : '#40505e'}
              strokeWidth={i < stage ? 2.4 : 1}
              strokeDasharray={i < stage ? undefined : '4 7'}
            />
            <circle
              cx={298 + i * 13}
              cy="142"
              r={i < stage ? 3.5 : 2}
              fill={i < stage ? '#f3cf88' : '#73808a'}
            />
          </g>
        ))}
        <circle
          cx="210"
          cy="142"
          r="130"
          fill="none"
          stroke="#a48243"
          strokeOpacity=".18"
          strokeDasharray="1 5"
        />
        <circle
          cx="210"
          cy="142"
          r="130"
          fill="none"
          stroke="#f1ca7a"
          strokeWidth="2"
          pathLength="100"
          strokeDasharray={`${progress} 100`}
          transform="rotate(-90 210 142)"
          opacity=".75"
        />
        <path d="M30 142h22m316 0h22M210 7v11m0 248v11" stroke="#73868d" opacity=".6" />
      </svg>
      <span>{stage === 5 ? 'ЗВЁЗДНЫЙ ПРОЕКТ ЗАВЕРШЁН' : `ВВЕДЕНО ЭТАПОВ · ${stage} / 5`}</span>
    </div>
  );
}
function Readiness({
  profile,
  busy,
  send,
}: {
  profile: Empire;
  busy: boolean;
  send: (c: EmpireCommand) => void;
}) {
  const p = dysonProject(profile);
  return (
    <section className={styles.card} id="dyson-readiness" aria-label="Допуск к проекту Дайсона">
      <header className={styles.sectionHead}>
        <div>
          <span className={styles.eyebrow}>ПРОМЫШЛЕННАЯ ОСНОВА</span>
          <h2>Готовность к мегаинженерии</h2>
        </div>
        <span className={styles.badge}>
          {p.requirements.filter((r) => r.ready).length}/5 производств готовы
        </span>
      </header>
      <div className={styles.requirements}>
        {p.requirements.map((r) => (
          <article key={r.kind} data-ready={r.ready}>
            <BuildingIcon kind={r.kind} />
            <b>{r.name}</b>
            <span>
              {r.level}/5 <small>{r.ready ? '✓ Готово' : 'Нужен V уровень'}</small>
            </span>
          </article>
        ))}
      </div>
      <div className={styles.research}>
        <div>
          <b>Звёздная инженерия</b>
          <p>
            Уровни зданий открывают исследование и новые вклады. Держать все производства
            включёнными одновременно не требуется.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || !!p.researchReasons.length}
          onClick={() => send({ op: 'research', tech: 'dyson' })}
        >
          {p.studied
            ? 'Звёздная инженерия изучена'
            : `Исследовать звёздную инженерию · ${fmt(p.researchCost.credits)} кредитов / ${fmt(p.researchCost.data)} исследований`}
        </button>
      </div>
      {!p.studied && (
        <div className={styles.reasons}>
          {p.researchReasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </div>
      )}
    </section>
  );
}
export default function DysonPanel({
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
  const [resource, setResource] = useState<Resource>('credits');
  const [amount, setAmount] = useState('100');
  const [inspect, setInspect] = useState<number | null>(null);
  const previewId = useId();
  const p = dysonProject(profile),
    q = dysonContribution(profile, resource, amount);
  const selected = Math.min(inspect ?? p.stage, DYSON_STAGES.length - 1),
    view = DYSON_STAGES[selected];
  const previous = selected ? DYSON_STAGES[selected - 1] : null;
  const locked = !p.studied || !p.ready;
  return (
    <section className={styles.panel} aria-label="Проект Сферы Дайсона" aria-busy={busy}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>ЗВЁЗДНАЯ МЕГАИНЖЕНЕРИЯ / ПРОЕКТ DYSON</span>
          <h1>Сфера Дайсона</h1>
          <p>
            От первого орбитального каркаса до оболочки светила. Финансируйте этапы частями — каждый
            завершённый этап даёт энергию и усиливает регулярный выпуск ресурсов.
          </p>
          <span className={styles.badge}>
            {p.complete
              ? 'Все пять этапов введены'
              : !p.studied
                ? 'Ожидает звёздной инженерии'
                : !p.ready
                  ? 'Нужно восстановить допуск'
                  : `Текущий этап ${p.stage + 1}: ${p.next!.name}`}
          </span>
          <strong className={styles.currentOutput}>
            {fmt(p.power)} энергии · +{p.bonus}% производства
          </strong>
          <small>Действующие значения. Частичные вложения ещё не дают нового бонуса.</small>
          {!p.complete && (
            <a className={styles.heroLink} href={locked ? '#dyson-readiness' : '#dyson-funding'}>
              {locked ? 'Проверить допуск ↓' : 'К текущей смете ↓'}
            </a>
          )}
        </div>
        <Star stage={p.stage} progress={p.fundingPercent} />
      </header>
      <div className={styles.kpis}>
        <article>
          <span className={styles.kpiIcon}>ϟ</span>
          <small>Энергия Сферы</small>
          <b>{fmt(p.power)}</b>
          <span>Добавляется к энергосистеме колонии</span>
        </article>
        <article>
          <ResourceIcon kind="data" size={25} decorative />
          <small>Ресурсный множитель</small>
          <b>×{fmt(p.multiplier)}</b>
          <span>+{p.bonus}% к регулярному некредитному выпуску</span>
        </article>
        <article>
          <span className={styles.kpiIcon}>◉</span>
          <small>{p.complete ? 'Этапы завершены' : 'Готовность текущей сметы'}</small>
          <b>{p.complete ? '5 / 5' : `${fmt(p.fundingPercent)}%`}</b>
          <span>
            {p.complete
              ? 'Новых вложений не требуется'
              : `Оплачено материалов: ${p.paidMaterials}/${p.rows.length}`}
          </span>
        </article>
      </div>
      <section className={styles.card} aria-label="Этапы Сферы Дайсона">
        <header className={styles.sectionHead}>
          <div>
            <span className={styles.eyebrow}>ПЯТЬ СТУПЕНЕЙ СТРОИТЕЛЬСТВА</span>
            <h2>Путь к энергии звезды</h2>
          </div>
          <small>Выбор этапа — только просмотр</small>
        </header>
        <div className={styles.roadmap} role="group" aria-label="Просмотр этапов Дайсона">
          {DYSON_STAGES.map((stage, i) => (
            <button
              type="button"
              key={stage.name}
              aria-pressed={selected === i}
              aria-controls={previewId}
              onClick={() => setInspect(i === p.stage ? null : i)}
              data-stage={i + 1}
              data-state={i < p.stage ? 'built' : i === p.stage ? 'current' : 'future'}
            >
              <span className={styles.step}>{i < p.stage ? '✓' : `0${i + 1}`}</span>
              <b>{stage.name}</b>
              <small>{i < p.stage ? 'Введён' : i === p.stage ? 'Текущая смета' : 'Впереди'}</small>
              <span>
                +{stage.bonus}% <em>· ×{fmt(1 + stage.bonus / 100)}</em>
              </span>
            </button>
          ))}
        </div>
        <div className={styles.stagePreview} id={previewId} aria-label="Просмотр выбранного этапа">
          <div>
            <small>ИТОГО ПОСЛЕ ЭТАПА {selected + 1}</small>
            <h3>{view.name}</h3>
            <div className={styles.stageBenefits}>
              <b>
                {fmt(view.energy)}
                <small>энергии всего</small>
              </b>
              <b>
                +{view.bonus}%<small>×{fmt(1 + view.bonus / 100)} к ресурсам</small>
              </b>
            </div>
            <p>
              Прибавка этого этапа относительно предыдущего: +
              {fmt(view.energy - (previous?.energy ?? 0))} энергии и +
              {view.bonus - (previous?.bonus ?? 0)} процентных пунктов бонуса. Значения этапов не
              складываются.
            </p>
          </div>
          <div>
            <small>ПОЛНАЯ СМЕТА ЭТАПА · НЕ ОСТАТОК</small>
            <div className={styles.costChips}>
              {(Object.entries(view.cost) as [Resource, number][]).map(([k, n]) => (
                <span key={k}>
                  <ResourceIcon kind={k} size={18} decorative />
                  <span>
                    {fmt(n)}
                    <small>{RESOURCE_NAMES[k]}</small>
                  </span>
                </span>
              ))}
            </div>
            {selected !== p.stage && !p.complete && (
              <button type="button" onClick={() => setInspect(null)}>
                К текущему этапу {p.stage + 1}
              </button>
            )}
            <small>Ни просмотр, ни выбор этапа не расходуют ресурсы.</small>
          </div>
        </div>
      </section>
      {locked && !p.complete && <Readiness profile={profile} busy={busy} send={send} />}
      {!p.complete ? (
        <section
          className={styles.card}
          id="dyson-funding"
          aria-label="Финансирование Сферы Дайсона"
        >
          <header className={styles.sectionHead}>
            <div>
              <span className={styles.eyebrow}>ФИНАНСИРОВАНИЕ / ЭТАП {p.stage + 1}</span>
              <h2>Текущая смета: {p.next!.name}</h2>
            </div>
            <span className={styles.badge}>{fmt(p.fundingPercent)}% сметы</span>
          </header>
          <Meter value={p.fundingPercent} label="Средняя готовность текущей сметы" />
          <p className={styles.caption}>
            Среднее пяти долей оплаты материалов. Это не время строительства и не сумма разных
            ресурсов. Этап вводится сразу после полной оплаты всех пяти материалов.
          </p>
          <div className={styles.materials}>
            {p.rows.map((row) => (
              <article
                key={row.resource}
                data-paid={!row.left}
                data-selected={resource === row.resource}
              >
                <button
                  type="button"
                  aria-pressed={resource === row.resource}
                  onClick={() => setResource(row.resource)}
                  aria-label={`Выбрать ресурс: ${RESOURCE_NAMES[row.resource]}`}
                >
                  <ResourceIcon kind={row.resource} size={24} decorative />
                  <b>{RESOURCE_NAMES[row.resource]}</b>
                  <span>{row.left ? '↗' : '✓'}</span>
                </button>
                <strong>
                  {fmt(row.paid)} <em>/ {fmt(row.total)}</em>
                </strong>
                <progress
                  aria-label={`Смета: ${RESOURCE_NAMES[row.resource]}`}
                  value={row.paid}
                  max={row.total}
                />
                <div>
                  <span>Осталось</span>
                  <b>{fmt(row.left)}</b>
                </div>
                <div>
                  <span>На складе</span>
                  <b>{fmt(row.stock)}</b>
                </div>
                <small>
                  {row.left ? `Можно внести сейчас: ${fmt(row.max)}` : 'Материал полностью оплачен'}
                </small>
              </article>
            ))}
          </div>
          <div className={styles.fundingGrid}>
            <fieldset disabled={busy || !!p.fundingReasons.length} className={styles.fundingForm}>
              <legend>Внести ресурсы в текущий этап</legend>
              <label>
                Ресурс для Сферы
                <select
                  aria-label="Ресурс для Сферы"
                  value={resource}
                  onChange={(e) => setResource(e.target.value as Resource)}
                >
                  {p.rows.map((row) => (
                    <option key={row.resource} value={row.resource}>
                      {RESOURCE_NAMES[row.resource]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Размер вклада
                <input
                  aria-label="Размер вклада"
                  type="number"
                  min="1"
                  max={q.max}
                  step="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={!q.max}
                />
              </label>
              <div className={styles.shortcuts} role="group" aria-label="Быстрый выбор суммы">
                {[25, 50, 100].map((share) => (
                  <button
                    type="button"
                    key={share}
                    disabled={!q.max}
                    onClick={() =>
                      setAmount(String(Math.max(1, Math.floor((q.max * share) / 100))))
                    }
                  >
                    {share === 100 ? 'Максимум' : `${share}%`}
                  </button>
                ))}
              </div>
              <small>
                Доли от доступного вклада сейчас, с учётом запаса, остатка сметы и лимита 100 000 за
                запрос. Выбор суммы ничего не списывает.
              </small>
              <button
                className={styles.primary}
                type="button"
                disabled={!q.valid}
                onClick={() => send({ op: 'dyson', resource, amount: q.amount })}
              >
                Внести ресурсы
              </button>
            </fieldset>
            <div className={styles.receipt} aria-label="Предпросмотр вклада">
              <span className={styles.eyebrow}>ПЕРЕД ПОДТВЕРЖДЕНИЕМ</span>
              <h3>{RESOURCE_NAMES[resource]}</h3>
              <div>
                <span>Будет списано</span>
                <b>{q.valid ? fmt(q.amount) : '—'}</b>
              </div>
              <div>
                <span>Останется на складе</span>
                <b>{q.afterStock === null ? '—' : fmt(q.afterStock)}</b>
              </div>
              <div>
                <span>Оплата материала после вклада</span>
                <b>{q.afterPaid === null ? '—' : `${fmt(q.afterPaid)} / ${fmt(q.row!.total)}`}</b>
              </div>
              <div className={styles.reasons} aria-live="polite">
                {busy ? (
                  <p>Ожидаем подтверждения сервера…</p>
                ) : q.reasons.length ? (
                  q.reasons.map((reason) => <p key={reason}>{reason}</p>)
                ) : (
                  <p className={styles.ready}>
                    {q.completesStage
                      ? 'Этот вклад завершит этап и введёт его бонус.'
                      : 'Вклад сохранится. Новый бонус — только после полной оплаты этапа.'}
                  </p>
                )}
              </div>
              {q.row && q.row.transfers > 1 && (
                <small>
                  Остаток этого ресурса требует минимум {q.row.transfers} вкладов из-за лимита 100
                  000. Наличие средств на все вклады не предполагается.
                </small>
              )}
            </div>
          </div>
          <p className={styles.caption}>
            Вложенное сохраняется между посещениями. Средства списываются только после нажатия
            «Внести ресурсы» и подтверждения сервером. Переплата и одновременный перевод больше 100
            000 запрещены.
          </p>
        </section>
      ) : (
        <section className={styles.completed} aria-label="Сфера Дайсона завершена">
          <span>✓</span>
          <div>
            <h2>Мегаструктура завершена</h2>
            <p>
              Все пять этапов введены. Энергия и бонус уже действуют; новых вложений или повторного
              включения не требуется. Складские пределы и расходы производства сохраняются.
            </p>
          </div>
        </section>
      )}
      {p.bonus > 0 ? (
        report ? (
          <DysonIncome report={report} graphical />
        ) : (
          <section className={styles.card} role="status">
            Прогноз выпуска пока недоступен. Действующий бонус: +{p.bonus}%; отсутствие прогноза не
            означает нулевой доход.
          </section>
        )
      ) : (
        <section className={styles.scope}>
          <h2>Что изменится после первого этапа</h2>
          <p>
            +50% к регулярному некредитному выпуску, то есть ×1,5. Уже накопленные запасы не
            пересчитываются; частичное финансирование бонуса не даёт.
          </p>
        </section>
      )}
      {(!locked || p.complete) && (
        <details className={styles.details}>
          <summary>Условия допуска и звёздная инженерия</summary>
          <Readiness profile={profile} busy={busy} send={send} />
        </details>
      )}
      <details className={styles.details}>
        <summary>Как работает бонус и что он не усиливает</summary>
        <div className={styles.scopeGrid}>
          <div>
            <b>Усиливает регулярное производство</b>
            <p>
              Руда, сплавы, компоненты, снабжение и исследования: домашние здания, технологии и
              навыки, колонии, научные районы и мегаконструкции, включая оплаченные публикации
              комплекса.
            </p>
          </div>
          <div>
            <b>Не умножает финансовые операции</b>
            <p>
              Кредиты, складские остатки, банковские вклады и проценты, покупки и продажи, доставки
              торговых контрактов, возвраты и разовые награды.
            </p>
          </div>
        </div>
        <p>
          Входные материалы и содержание оплачиваются как прежде. Простаивающий объект не создаёт
          бесплатный выпуск. Бонус уже включён в экономический прогноз; повторно прибавлять его не
          нужно.
        </p>
      </details>
    </section>
  );
}
