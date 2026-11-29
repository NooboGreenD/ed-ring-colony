import {
  BUILDINGS,
  RESOURCE_NAMES,
  SITES,
  powerBalance,
  type GameState,
  type Resource,
} from '@/lib/colonialGame';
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
  const power = powerBalance(game);
  return (
    <section className={styles.economy} aria-label="Экономика колонии">
      <h2>Экономика за смену</h2>
      <p className={styles.economyHint}>
        Регулярные доходы и расходы при текущих запасах и работающих объектах. Включены технологии и ваши
        форпосты.
      </p>
      <dl className={styles.colonyMetrics}>
        <div>
          <dt>Баланс энергии</dt>
          <dd className={power < 0 ? styles.deficit : undefined}>{signedAmount(power)}</dd>
        </div>
        <div>
          <dt>Авторемонт / смену</dt>
          <dd>+{report.repair} п.п.</dd>
        </div>
        <div>
          <dt>Работают / включены</dt>
          <dd>
            {enabled - report.idle.length} / {enabled}
          </dd>
        </div>
        <div>
          <dt>Законсервированы</dt>
          <dd>{mothballed}</dd>
        </div>
        <div>
          <dt>Строятся</dt>
          <dd>{game.construction.length}</dd>
        </div>
        <div>
          <dt>Ваши форпосты</dt>
          <dd>{ownedCount}</dd>
        </div>
      </dl>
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
            Дополнительный выпуск в конце смены, без умножения ретрансляторами или Сферой Дайсона. Бонусы
            зданий требуют их работы; новые постройки и поставки помогают со следующей смены.
          </small>
        </div>
      )}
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
            <h3>{RESOURCE_NAMES[k]}</h3>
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
            {report.bonus[k] > 0 && <small>В доходе: +{report.bonus[k]} от технологий и форпостов</small>}
          </article>
        ))}
      </div>
      <p className={styles.economyHint}>
        Базовое финансирование: +35 кредитов, потребление колонии: 6 снабжения за смену. Баланс не включает
        события, разовые покупки, поставки и ограничения запасов. Доход форпостов начисляется после домашнего
        производства и не снабжает его в той же смене. Новые объекты начинают работать со следующей смены
        после ввода. Авторемонт указан до учёта событий, дефицита и предела 100% целостности. Смена проходит
        автоматически каждые 10 минут, в том числе вне игры.
      </p>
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
