'use client';
import type { CSSProperties } from 'react';
import type { Empire, PublicSector } from '@/lib/colonialGalaxy';
import { GALAXY } from '@/lib/colonialGalaxyMap';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import { realmIntel, type RealmEconomy } from '@/lib/colonialRealmIntel';
import { POLITICAL_NODES } from '@/lib/colonialPoliticsCatalog';
import { warehouseCapacity } from '@/lib/colonialCapacity';
import { FACTIONS } from '@/lib/colonialPolitics';
import RealmCrest from './RealmCrest';
import ResourceIcon from './ResourceIcon';
import styles from './RealmDashboard.module.css';

type Page = 'overview' | 'council' | 'tree' | 'sbs';
type Props = {
  profile: Empire;
  sectors: PublicSector[];
  economy?: RealmEconomy | null;
  onPage: (page: Page) => void;
  onMap?: (id?: number) => void;
  intelligence?: boolean;
};
const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const percent = (value: number, max: number) =>
  Math.min(100, Math.max(0, max ? (value / max) * 100 : 0));
const paths = {
  systems: 'M12 3 21 8v8l-9 5-9-5V8l9-5Zm0 0v18M3 8l9 5 9-5',
  shield: 'M12 3 4 6v6c0 4 8 9 8 9s8-5 8-9V6l-8-3Zm-4 9 3 3 5-6',
  reform: 'M4 21V4h16v17M8 8h8M8 12h8M8 16h4',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
} as const;
export function RealmIcon({ kind }: { kind: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
export function RealmMeter({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <div
      className={styles.meter}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(1, max)}
      aria-valuenow={Math.min(Math.max(1, max), Math.max(0, value))}
      aria-valuetext={`${fmt(value)} из ${fmt(max)}`}
    >
      <i style={{ width: `${percent(value, max)}%` }} />
    </div>
  );
}
function Dial({
  value,
  label,
  detail,
  tone = 'mint',
}: {
  value: number;
  label: string;
  detail: string;
  tone?: string;
}) {
  return (
    <div className={styles.dial} data-tone={tone}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="50" />
        <circle
          cx="60"
          cy="60"
          r="50"
          pathLength="100"
          strokeDasharray={`${percent(value, 100)} 100`}
          transform="rotate(-90 60 60)"
        />
      </svg>
      <div>
        <b>
          {fmt(value)}
          <small>%</small>
        </b>
        <span>{label}</span>
      </div>
      <small>{detail}</small>
    </div>
  );
}
export default function RealmDashboard({
  profile: p,
  sectors,
  economy,
  onPage,
  onMap,
  intelligence = false,
}: Props) {
  const s = p.politics;
  if (!s) return null;
  const intel = realmIntel(p, sectors, economy),
    own = intel.own.length;
  const election = Math.max(0, s.electionCycle - p.colony.cycle);
  const resources = Object.keys(RESOURCE_NAMES) as Resource[];
  const cap = warehouseCapacity(p);
  const notices = intelligence ? intel.notices : intel.notices.slice(0, 3);
  return (
    <section
      className={styles.dashboard}
      aria-label={intelligence ? 'Служба безопасности и статистики' : 'Обзор державы'}
      data-realm-dashboard={intelligence ? 'sbs' : 'overview'}
      style={{ '--realm-accent': s.identity.color } as CSSProperties}
    >
      <header className={styles.command}>
        <div>
          <span className={styles.eyebrow}>
            {intelligence
              ? 'СБС / СЛУЖБА БЕЗОПАСНОСТИ И СТАТИСТИКИ'
              : 'ЦЕНТР ГОСУДАРСТВЕННОГО УПРАВЛЕНИЯ'}
          </span>
          <h2>
            {intelligence ? 'Безопасность. Статистика. Контроль.' : 'Держава под вашим управлением'}
          </h2>
          <p>
            {intelligence
              ? 'Единая сводка владений, ресурсов и устойчивости. Только доступные вашему командованию данные.'
              : 'От текущего положения — к следующему решению. Следите за устойчивостью, развивайте институты и укрепляйте колонии.'}
          </p>
          <span className={styles.snapshot}>
            Срез смены {p.colony.cycle} · без фоновой разведки
          </span>
        </div>
        <div className={styles.orbit} aria-hidden="true">
          <i />
          <i />
          <i />
          <RealmCrest identity={s.identity} />
          <span>{own} систем</span>
        </div>
      </header>
      <div className={styles.kpis}>
        <article>
          <RealmIcon kind="systems" />
          <small>Территория</small>
          <b>{fmt(own)}</b>
          <span>{intel.border} пограничных систем</span>
        </article>
        <article data-tone={intel.excess ? 'amber' : 'mint'}>
          <RealmIcon kind="shield" />
          <small>Административная ёмкость</small>
          <b>{fmt(intel.capacity.total)}</b>
          <span data-political-capacity>
            {own}/{intel.capacity.total}
          </span>
          <span>
            {intel.excess
              ? `Перегрузка: ${intel.excess}`
              : `Резерв: ${intel.capacity.total - own} систем`}
          </span>
        </article>
        <article>
          <RealmIcon kind="reform" />
          <small>Принятые реформы</small>
          <b>
            {s.learned.length}
            <em> / {POLITICAL_NODES.length}</em>
          </b>
          <RealmMeter
            value={s.learned.length}
            max={POLITICAL_NODES.length}
            label="Принятые реформы"
          />
        </article>
        <article data-tone={intel.notices.length ? 'amber' : 'mint'}>
          <RealmIcon kind="pulse" />
          <small>Требуют внимания</small>
          <b>{intel.notices.length}</b>
          <span>
            {intel.notices.length
              ? 'Проверить в сводке СБС'
              : 'По проверяемым показателям замечаний нет'}
          </span>
        </article>
      </div>
      {!intelligence && (
        <div className={styles.actions}>
          <button onClick={() => onPage('tree')}>
            <RealmIcon kind="reform" />
            <span>
              <b>Развивать институты</b>
              <small>Реформы, ёмкость и мегастроительство</small>
            </span>
            <RealmIcon kind="arrow" />
          </button>
          <button onClick={() => onPage('council')}>
            <RealmIcon kind="systems" />
            <span>
              <b>Управлять бюджетом</b>
              <small>Коалиция, законы и решения совета</small>
            </span>
            <RealmIcon kind="arrow" />
          </button>
          <button onClick={() => onPage('sbs')}>
            <RealmIcon kind="shield" />
            <span>
              <b>Открыть сводку СБС</b>
              <small>Границы, гарнизоны и статистика</small>
            </span>
            <RealmIcon kind="arrow" />
          </button>
        </div>
      )}
      <div className={styles.columns}>
        <article className={styles.card}>
          <header>
            <span className={styles.eyebrow}>ВНУТРЕННИЙ КОНТУР</span>
            <h3>Устойчивость державы</h3>
          </header>
          <div className={styles.dials}>
            <Dial
              value={s.legitimacy}
              label="Легитимность"
              detail="Для новых реформ нужно ≥30%"
              tone={s.legitimacy < 30 ? 'red' : 'mint'}
            />
            <Dial
              value={s.unrest}
              label="Недовольство"
              detail="Меньше — лучше для выпуска"
              tone={s.unrest >= 40 ? 'red' : 'amber'}
            />
            <Dial
              value={s.mandate}
              label="Мандат"
              detail="Ресурс политических решений"
              tone="blue"
            />
          </div>
          <div className={styles.timeline}>
            <span>
              Смена <b>{p.colony.cycle}</b>
            </span>
            <i />
            <span>
              Следующий конгресс <b>через {election} циклов</b>
            </span>
          </div>
          {s.proposal && (
            <p>На рассмотрении законопроект · оплачено чтений: {s.proposal.progress}/3.</p>
          )}
        </article>
        <article className={styles.card} aria-label="Приоритеты державы">
          <header>
            <span className={styles.eyebrow}>ПРИОРИТЕТЫ</span>
            <h3>Сейчас на контроле</h3>
          </header>
          {!notices.length ? (
            <div className={styles.clear}>
              <RealmIcon kind="shield" />
              <b>Критических вопросов по сводке нет</b>
              <p>Это не гарантия безопасности. СБС не знает скрытых планов других держав.</p>
            </div>
          ) : (
            <ul className={styles.notices}>
              {notices.map((n) => (
                <li key={n.id} data-level={n.level}>
                  <div>
                    <b>{n.title}</b>
                    <p>{n.detail}</p>
                  </div>
                  <button
                    aria-label={`Открыть: ${n.title}`}
                    onClick={() => (n.target === 'map' ? onMap?.(n.sector) : onPage(n.target))}
                    disabled={n.target === 'map' && !onMap}
                  >
                    <RealmIcon kind="arrow" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!intelligence && intel.notices.length > 3 && (
            <button onClick={() => onPage('sbs')}>Все вопросы · {intel.notices.length}</button>
          )}
        </article>
      </div>
      {intelligence && (
        <>
          <div className={styles.columns}>
            <article className={styles.card}>
              <header>
                <span className={styles.eyebrow}>ТЕРРИТОРИАЛЬНАЯ СТАТИСТИКА</span>
                <h3>Колонии и инфраструктура</h3>
              </header>
              <div className={styles.stack} aria-label="Распределение инфраструктуры">
                {intel.infrastructure.map((n, i) => (
                  <span
                    key={i}
                    style={{ flex: n || '0 0 0', background: ['#4a697e', '#6ba6b2', '#93c8b4'][i] }}
                    title={`Уровень ${i + 1}: ${n}`}
                  />
                ))}
              </div>
              {intel.infrastructure.map((n, i) => (
                <div key={i} className={styles.line}>
                  <span>Инфраструктура {i + 1}/3</span>
                  <b>
                    {n} <small>{fmt(percent(n, own))}% владений</small>
                  </b>
                </div>
              ))}
              <div className={styles.districts}>
                {intel.districts.map((d) => (
                  <div key={d.key}>
                    <span>{d.name}</span>
                    <b>
                      {d.count}
                      <small>колоний · {d.ranks} рангов</small>
                    </b>
                  </div>
                ))}
              </div>
              <div className={styles.line}>
                <span>Мегаконструкции</span>
                <b>
                  {intel.megas.total} / {intel.megas.limits.total}
                  <small>Квота каждого типа: {intel.megas.limits.perType}</small>
                </b>
              </div>
              <p>
                Готово {intel.megas.ready} · строится {intel.megas.building} · работали в последнюю
                смену {intel.megas.operational}.
              </p>
            </article>
            <article className={styles.card}>
              <header>
                <span className={styles.eyebrow}>БЕЗОПАСНОСТЬ ВЛАДЕНИЙ</span>
                <h3>Оборонительный контур</h3>
              </header>
              <div className={styles.securityTotal}>
                <RealmIcon kind="shield" />
                <b>
                  {intel.fortified}
                  <small>из {own} систем с гарнизоном ≥3</small>
                </b>
              </div>
              <RealmMeter
                value={intel.fortified}
                max={own}
                label="Системы с гарнизоном не ниже трёх"
              />
              <div className={styles.line}>
                <span>Сумма уровней гарнизонов</span>
                <b>{intel.garrisons}</b>
              </div>
              <div className={styles.line}>
                <span>Известные соседние чужие / пиратские системы</span>
                <b>{intel.contacts}</b>
              </div>
              <div className={styles.line}>
                <span>Корабли основного флота</span>
                <b>{Object.values(p.fleet?.ships ?? {}).reduce((a, b) => a + b, 0)}</b>
              </div>
              <h4>Рекомендуется укрепить</h4>
              {!intel.watch.length ? (
                <p>На границе нет гарнизонов ниже 3.</p>
              ) : (
                <ul className={styles.watch}>
                  {intel.watch.slice(0, 8).map((row) => (
                    <li key={row.id}>
                      <span>
                        {GALAXY[row.id].name}
                        <small>
                          Гарнизон {row.garrison}/5 · бастион {p.outposts?.[row.id]?.bastion ?? 0}/3
                        </small>
                      </span>
                      <button
                        onClick={() => onMap?.(row.id)}
                        disabled={!onMap}
                        aria-label={`На карте: ${GALAXY[row.id].name}`}
                      >
                        <RealmIcon kind="arrow" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {intel.watch.length > 8 && (
                <small>Показано 8 из {intel.watch.length}; сначала самые слабые гарнизоны.</small>
              )}
              <p className={styles.disclaimer}>
                Граница — система с хотя бы одним соседом вне вашего контроля. Контакты не означают
                нападение. Бастионы показаны отдельно, планы противника и невидимые корабли не
                оцениваются.
              </p>
            </article>
          </div>
          <article className={styles.card} aria-label="Экономическая сводка державы">
            <header>
              <span className={styles.eyebrow}>РЕСУРСЫ И ОБЕСПЕЧЕНИЕ</span>
              <h3>Экономика следующей смены</h3>
            </header>
            <p>
              Прогноз использует общий экономический расчёт. Бонус Дайсона уже учтён. События, новые
              поставки и отсечение склада могут изменить фактический прирост; публикация комплекса
              включена только в смену завершения.
            </p>
            <div className={styles.resourceGrid}>
              {resources.map((k) => (
                <article key={k} data-resource={k}>
                  <div>
                    <ResourceIcon kind={k} />
                    <b>{RESOURCE_NAMES[k]}</b>
                  </div>
                  <strong>{fmt(p.colony.stock[k])}</strong>
                  <small>на складе · предел {fmt(cap)}</small>
                  <RealmMeter
                    value={p.colony.stock[k]}
                    max={cap}
                    label={`Запас: ${RESOURCE_NAMES[k]}`}
                  />
                  <span className={styles.balance} data-negative={!!economy && economy.net[k] < 0}>
                    {economy ? `${economy.net[k] >= 0 ? '+' : ''}${fmt(economy.net[k])}` : '—'}
                    <small>чистый прогноз / смена</small>
                  </span>
                  <small>Содержание державы: {fmt(intel.upkeep[k])} / смена</small>
                </article>
              ))}
            </div>
            {!economy && (
              <p role="status">
                Прогноз пока недоступен. Ноль не подставляется вместо отсутствующих данных.
              </p>
            )}
          </article>
          <div className={styles.columns}>
            <article className={styles.card}>
              <header>
                <span className={styles.eyebrow}>ОБЩЕСТВЕННАЯ ПОДДЕРЖКА</span>
                <h3>Доверие групп</h3>
              </header>
              {FACTIONS.map((f) => (
                <div className={styles.approval} key={f.id}>
                  <div>
                    <span>{f.name}</span>
                    <b>{s.approval[f.id]}%</b>
                  </div>
                  <RealmMeter value={s.approval[f.id]} max={100} label={`Доверие: ${f.name}`} />
                  <small>
                    {s.seats[f.id]} мест{s.coalition.includes(f.id) ? ' · правящая коалиция' : ''}
                  </small>
                </div>
              ))}
            </article>
            <article className={styles.card}>
              <header>
                <span className={styles.eyebrow}>ЖУРНАЛ СОБЫТИЙ</span>
                <h3>Последние решения</h3>
              </header>
              <ol className={styles.events}>
                {s.log.slice(0, 8).map((event, i) => (
                  <li key={i}>
                    <small>Смена {event.cycle}</small>
                    <span>{event.text}</span>
                  </li>
                ))}
              </ol>
              {!s.log.length && <p>Решений пока нет.</p>}
              <p className={styles.disclaimer}>
                Журнал отражает сохранённые решения. Исторические графики без накопленной статистики
                не строятся. Корабли союзников, банковские вклады и отдельные резервы не
                прибавляются к складу.
              </p>
            </article>
          </div>
        </>
      )}
    </section>
  );
}
