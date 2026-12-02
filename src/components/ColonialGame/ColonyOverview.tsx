import { BUILDINGS, RESOURCE_NAMES, SITES, type GameState, type Resource } from '@/lib/colonialGame';
import type { CSSProperties } from 'react';
import DysonIncome from './DysonIncome';
import ResourceIcon from './ResourceIcon';
import type { empireProduction } from '@/lib/colonialGalaxy';
import styles from './Galaxy.module.css';

export const signedAmount = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

export function ColonyEconomy({
  game,
  report,
  ownedCount,
}: {
  game: GameState;
  report: ReturnType<typeof empireProduction>;
  ownedCount: number;
}) {
  const enabled = game.sites.filter((b, i) => b && game.enabled[i]).length;
  const mothballed = game.sites.filter((b, i) => b && !game.enabled[i]).length;
  const power = report.industry.power.balance;
  return (
    <section className={styles.economy} aria-label="Экономика колонии">
      <h2>Экономика за смену</h2>
      <div className={styles.economyMetrics}>
        <div
          className={styles.integrityDial}
          data-critical={game.integrity < 40}
          style={{ '--integrity': `${game.integrity}%` } as CSSProperties}
          role="meter"
          aria-label="Целостность колонии"
          aria-valuenow={game.integrity}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div>
            <strong>{game.integrity}%</strong>
            <small>Целостность</small>
          </div>
        </div>
        <div className={styles.statusTile}>
          <span>ϟ Баланс энергии</span>
          <strong className={power < 0 ? styles.deficit : undefined}>
            {signedAmount(power)} <small>ед.</small>
          </strong>
          <small>
            Авторемонт / смену<strong>+{report.repair} п.п.</strong>
          </small>
        </div>
        <div className={styles.statusTile}>
          <span>◈ Работающие объекты</span>
          <strong>
            {enabled - report.idle.length} <small>/ {enabled} включены</small>
          </strong>
          <div className={styles.miniMeter}>
            <i
              style={{
                width: `${(Math.max(0, enabled - report.idle.length) / Math.max(1, enabled)) * 100}%`,
              }}
            />
          </div>
          <small>
            {game.construction.length} строятся · {mothballed} законсервированы
          </small>
        </div>
        <div className={styles.statusTile}>
          <span>✧ Ваши форпосты</span>
          <strong>
            {ownedCount} <small>систем</small>
          </strong>
          <div className={styles.satelliteNodes} aria-hidden="true">
            {Array.from({ length: 15 }, (_, i) => (
              <i key={i} data-lit={i < report.relay.levels}>
                ◈
              </i>
            ))}
          </div>
          <small>Спутниковая сеть: +{report.relay.percent}% к доходам форпостов</small>
        </div>
      </div>
      <DysonIncome report={report} />
      <details className={styles.economyDetails}>
        <summary>Источники бонусов и развитие</summary>
        {report.colonialRevenue.perColony > 0 && (
          <div className={styles.economyHint} aria-label="Доход колониального управляющего">
            <strong>Управление форпостами · навыки и пассивные узлы</strong>
            <p>
              Форпостов: {report.colonialRevenue.colonies} × {report.colonialRevenue.perColony} кредитов = +
              {report.colonialRevenue.credits} кредитов за смену до бонуса спутников.
            </p>
            <small>
              Прибавка уже включена в доход кредитов. Учитываются только ваши текущие форпосты, без домашней
              колонии; их тип и уровень не меняют эту прибавку. Работающие спутники усиливают её вместе с
              прочими доходами форпостов.
            </small>
          </div>
        )}
        <div aria-label="Спутниковая сеть" className={styles.economyHint}>
          <strong>Спутниковая сеть: +{report.relay.percent}% к доходам форпостов</strong>
          <p>
            Работающих уровней: {report.relay.levels} / 15. Каждый даёт +5%; максимум +75%. Не усиливает
            домашнее производство и фиксированный доход технологии «Экономика».
          </p>
          <p>
            Дополнительно в следующую смену:{' '}
            {(Object.keys(RESOURCE_NAMES) as Resource[])
              .filter((k) => report.relay.gain[k] > 0)
              .map((k) => `${RESOURCE_NAMES[k]} +${report.relay.gain[k]}`)
              .join(' · ') || (report.relay.percent ? 'дробный бонус накапливается' : 'нет активного бонуса')}
            .
          </p>
          {Object.values(report.relay.remainder).some((v) => !!v) && (
            <p>
              Дробный резерв после следующей смены:{' '}
              {(Object.keys(RESOURCE_NAMES) as Resource[])
                .filter((k) => !!report.relay.remainder[k])
                .map((k) => `${RESOURCE_NAMES[k]} ${report.relay.remainder[k]}/100`)
                .join(' · ')}
              .
            </p>
          )}
          <small>
            Только построенные, включённые и обеспеченные энергией/снабжением спутники. При консервации или
            простое бонуса нет; накопленная доля сохраняется.
          </small>
        </div>
        {(Object.values(report.development.gain).some((v) => v > 0) || report.development.repair > 0) && (
          <div className={styles.economyHint} aria-label="Эффекты развития">
            <strong>Технологии и навыки координатора</strong>
            <p>
              {(Object.keys(RESOURCE_NAMES) as Resource[])
                .filter((k) => report.development.gain[k] > 0)
                .map((k) => `${RESOURCE_NAMES[k]} +${report.development.gain[k]}`)
                .join(' · ')}
              {report.development.repair > 0 ? ` · Авторемонт +${report.development.repair} п.п.` : ''}
            </p>
            <small>
              Дополнительный выпуск в конце смены, без умножения ретрансляторами. Ресурсный бонус Дайсона уже включён. Бонусы
              зданий требуют их работы; новые постройки и поставки помогают со следующей смены.
            </small>
          </div>
        )}
      </details>
      <details aria-label="Эффективность инфраструктуры">
        <summary>Энергосистема и ресурсосбережение</summary>
        <p>
          Генерация: {report.industry.power.generated} · Потребление: {report.industry.power.consumed} ·
          Баланс: {signedAmount(power)}
        </p>
        <p>
          Фотовольтаика: +{report.industry.power.solarBonus} энергии · Сэкономлено энергосетью:{' '}
          {report.industry.power.saved}
        </p>
        <p>
          Обслуживание: {report.industry.upkeep.cost} кредитов/смену (экономия {report.industry.upkeep.saved})
          · Ресурсосбережение: {report.industry.recycling}%
        </p>
        <small>
          Стоимость округляется вверх. Ресурсосбережение действует на производственное сырьё, но не на
          строительство, снабжение или разовые приказы. Простаивающие включённые объекты всё ещё потребляют
          энергию и требуют обслуживания.
        </small>
      </details>
      {power < 0 && (
        <p className={styles.economyWarning}>
          Дефицит энергии: потребляющие энергию объекты простаивают. Постройте солнечный массив или отключите
          часть объектов.
        </p>
      )}
      {report.idle.length > 0 && (
        <p className={styles.economyWarning}>
          Простой из-за энергии или нехватки сырья:{' '}
          {report.idle.map((i) => `${SITES[i].name} — ${BUILDINGS[game.sites[i]!].name}`).join('; ')}.
          Обслуживание включённых объектов списывается даже при простое.
        </p>
      )}
      <div className={styles.economyResources}>
        {(Object.keys(RESOURCE_NAMES) as Resource[]).map((k) => (
          <article key={k} aria-label={`Баланс: ${RESOURCE_NAMES[k]}`}>
            <h3>
              <ResourceIcon kind={k} decorative />
              {RESOURCE_NAMES[k]}
            </h3>
            <div
              className={styles.stockMeter}
              role="meter"
              aria-label={`Запас: ${RESOURCE_NAMES[k]}`}
              aria-valuenow={game.stock[k]}
              aria-valuemin={0}
              aria-valuemax={100000}
            >
              <i style={{ width: `${Math.min(100, game.stock[k] / 1000)}%` }} />
            </div>
            <div
              className={styles.flowChart}
              aria-hidden="true"
              title="Соотношение дохода (зелёный) и расхода (янтарный) за смену"
            >
              <i
                style={{
                  width: `${(report.income[k] / Math.max(1, report.income[k], report.expense[k])) * 100}%`,
                }}
              />
              <i
                style={{
                  width: `${(report.expense[k] / Math.max(1, report.income[k], report.expense[k])) * 100}%`,
                }}
              />
            </div>
            <div className={styles.resourceSummary}>
              <strong>{game.stock[k]}</strong>
              <span className={report.net[k] < 0 ? styles.deficit : styles.surplus}>
                {signedAmount(report.net[k])}
                <small>/ смену</small>
              </span>
            </div>
            <details className={styles.resourceBreakdown}>
              <summary>Потоки</summary>
              <dl>
                <div>
                  <dt>В запасе</dt>
                  <dd>{game.stock[k]}</dd>
                </div>
                <div>
                  <dt>Доход / смену</dt>
                  <dd>{signedAmount(report.income[k])}</dd>
                </div>
                <div>
                  <dt>Расход / смену</dt>
                  <dd>{signedAmount(-report.expense[k])}</dd>
                </div>
                <div className={styles.economyNet}>
                  <dt>Баланс / смену</dt>
                  <dd className={report.net[k] < 0 ? styles.deficit : styles.surplus}>
                    {signedAmount(report.net[k])}
                  </dd>
                </div>
              </dl>
            </details>
            {report.bonus[k] > 0 && <small>В доходе: +{report.bonus[k]} от технологий и форпостов</small>}
          </article>
        ))}
      </div>
      <details className={styles.economyDetails}>
        <summary>Как считается баланс · смена 10 минут</summary>
        <p className={styles.economyHint}>
          Базовое финансирование: +35 кредитов, потребление колонии: 6 снабжения за смену. Баланс не включает
          события, разовые покупки, поставки и ограничения запасов. Доход форпостов начисляется после
          домашнего производства и не снабжает его в той же смене. Новые объекты начинают работать со
          следующей смены после ввода. Авторемонт указан до учёта событий, дефицита и предела 100%
          целостности. Смена проходит автоматически каждые 10 минут, в том числе вне игры.
        </p>
      </details>
    </section>
  );
}

export function ConstructionProgress({ job }: { job: GameState['construction'][number] }) {
  const total = BUILDINGS[job.building].turns;
  const done = Math.max(0, Math.min(total, total - job.eta));
  const percent = Math.round((done / total) * 100);
  return (
    <span className={styles.constructionProgress}>
      <span className={styles.constructionLabel}>
        {BUILDINGS[job.building].name} · {percent}%
      </span>
      <progress
        aria-label={`Строительство: ${SITES[job.site].name}`}
        max={total}
        value={done}
        aria-valuetext={`${percent}% · осталось смен: ${job.eta}`}
      />
      <span className={styles.constructionMeta}>
        {done} / {total} смен · осталось: {job.eta}
      </span>
    </span>
  );
}
