'use client';
import { useState } from 'react';
import { skillRank } from '@/lib/colonialEmpireSkills';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import { TECH, type Empire, type EmpireCommand } from '@/lib/colonialGalaxy';
import {
  EXPEDITION_MISSIONS,
  expeditionCapacity,
  expeditionCatalog,
  EXPEDITION_CATEGORIES,
  type ExpeditionCategory,
  type ExpeditionMission,
} from '@/lib/colonialExpeditions';
import DevelopmentIcon from './DevelopmentIcon';
import ResourceIcon from './ResourceIcon';
import styles from './ExpeditionPanel.module.css';
const time = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
export default function ExpeditionPanel({
  profile: p,
  now,
  busy,
  send,
  onResearch,
}: {
  profile: Empire;
  now: number;
  busy: boolean;
  onResearch: () => void;
  send: (c: EmpireCommand) => Promise<void>;
}) {
  const active = p.expeditions?.active ?? [],
    reports = p.expeditions?.reports ?? [];
  const [category, setCategory] = useState<ExpeditionCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [reward, setReward] = useState<Resource | 'all'>('all');
  const [sort, setSort] = useState<'duration' | 'xp' | 'supplies'>('duration');
  const totalMissions = Object.keys(EXPEDITION_MISSIONS).length;
  const catalog = expeditionCatalog(p, {
    category,
    search,
    availableOnly,
    reward,
    sort,
  });
  const nextReturn = active.length ? Math.min(...active.map((f) => f.returnsAt)) : null;
  const icon = (id: ExpeditionMission) => EXPEDITION_CATEGORIES[EXPEDITION_MISSIONS[id].category].icon;
  const resetFilters = () => {
    setCategory('all');
    setSearch('');
    setAvailableOnly(false);
    setReward('all');
    setSort('duration');
  };
  const cargo = (reward: Partial<Record<Resource, number>>) => (
    <div className={styles.cargo}>
      {(Object.keys(RESOURCE_NAMES) as Resource[])
        .filter((k) => reward[k] !== undefined)
        .map((k) => (
          <span key={k} title={RESOURCE_NAMES[k]}>
            <ResourceIcon kind={k} decorative />
            <span className={styles.sr}>{RESOURCE_NAMES[k]}: </span>+{reward[k]}
          </span>
        ))}
    </div>
  );
  return (
    <section className={styles.panel} aria-label="Ресурсные экспедиции">
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>ГРАЖДАНСКИЕ ОПЕРАЦИИ</span>
          <h2>Экспедиционный центр</h2>
          <p>{totalMissions} контрактов · 5 направлений · независимые гражданские группы.</p>
        </div>
        <div
          className={styles.slots}
          aria-label={`Занято групп: ${active.length} из ${expeditionCapacity(p)}`}
        >
          {Array.from({ length: expeditionCapacity(p) }, (_, i) => (
            <span className={i < active.length ? styles.occupied : undefined} key={i}>
              ⌁
            </span>
          ))}
          <small>
            {active.length} / {expeditionCapacity(p)}
          </small>
        </div>
      </header>
      <div className={styles.overview} aria-label="Сводка гражданских операций">
        <div>
          <small>ГОТОВЫ К ОТПРАВКЕ</small>
          <strong>
            {expeditionCatalog(p, { availableOnly: true }).length} / {Object.keys(EXPEDITION_MISSIONS).length}
          </strong>
        </div>
        <div>
          <small>СНАБЖЕНИЕ</small>
          <strong>{p.colony.stock.supplies.toLocaleString('ru-RU')}</strong>
        </div>
        <div>
          <small>БЛИЖАЙШЕЕ ВОЗВРАЩЕНИЕ</small>
          <strong>
            {nextReturn === null
              ? 'Нет рейсов'
              : nextReturn > now
                ? time(nextReturn - now)
                : 'Синхронизация…'}
          </strong>
        </div>
        <div>
          <small>УЛУЧШЕНИЯ ГРУПП</small>
          <span>
            Время −{10 * skillRank(p, 'pathfinder')}% · Затраты −{10 * skillRank(p, 'provisioner')}% · Награды
            +{10 * skillRank(p, 'scavenger')}%
          </span>
          <button type="button" onClick={onResearch}>
            Улучшить группы ↗
          </button>
        </div>
      </div>
      <div className={styles.flights} aria-label="Группы в полёте">
        {active.length ? (
          active.map((f) => {
            const progress = Math.max(0, Math.min(100, ((now - f.sentAt) / (f.returnsAt - f.sentAt)) * 100));
            return (
              <article key={f.id} className={styles.flight}>
                <div className={styles.flightTitle}>
                  <DevelopmentIcon kind={icon(f.mission)} size={32} />
                  <strong>{EXPEDITION_MISSIONS[f.mission].name}</strong>
                  <time>{f.returnsAt > now ? time(f.returnsAt - now) : 'Возвращение · синхронизация…'}</time>
                </div>
                <div
                  className={styles.route}
                  role="progressbar"
                  aria-label={`${EXPEDITION_MISSIONS[f.mission].name}: полёт`}
                  aria-valuenow={Math.floor(progress)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ width: `${progress}%` }} />
                  <b style={{ left: `${Math.min(progress, 96)}%` }}>➤</b>
                </div>
                <div className={styles.routeEnds}>
                  <span>Колония · −{f.supplies} снабжения</span>
                  <span>
                    Возврат{' '}
                    {new Date(f.returnsAt).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {cargo(f.rewards)}
                <small>+{f.xp} опыта по возвращении</small>
              </article>
            );
          })
        ) : (
          <div className={styles.empty}>
            <DevelopmentIcon kind="pathfinder" size={46} />
            <div>
              <strong>Группа готова к вылету</strong>
              <p>Выберите контракт ниже. Снабжение расходуется сразу.</p>
            </div>
          </div>
        )}
      </div>
      <section className={styles.catalog} aria-label="Каталог гражданских миссий">
        <nav className={styles.categories} aria-label="Направления операций">
          <button type="button" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>
            Все · {totalMissions}
          </button>
          {(Object.keys(EXPEDITION_CATEGORIES) as ExpeditionCategory[]).map((key) => (
            <button type="button" key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>
              <DevelopmentIcon kind={EXPEDITION_CATEGORIES[key].icon} size={24} decorative />
              {EXPEDITION_CATEGORIES[key].name} ·{' '}
              {Object.values(EXPEDITION_MISSIONS).filter((m) => m.category === key).length}
            </button>
          ))}
        </nav>
        <div className={styles.filters}>
          <label>
            Поиск миссии
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Название или задача"
            />
          </label>
          <label>
            Нужная награда
            <select value={reward} onChange={(e) => setReward(e.target.value as Resource | 'all')}>
              <option value="all">Любая награда</option>
              {(Object.keys(RESOURCE_NAMES) as Resource[]).map((k) => (
                <option key={k} value={k}>
                  {RESOURCE_NAMES[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Порядок миссий
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="duration">Сначала короткие</option>
              <option value="xp">Больше опыта</option>
              <option value="supplies">Меньше затрат</option>
            </select>
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
            />
            Только доступные
          </label>
          <button type="button" onClick={resetFilters}>
            Сбросить фильтры
          </button>
        </div>
        <p className={styles.resultCount} role="status">
          Найдено миссий: {catalog.length} / {totalMissions}
        </p>
        {!catalog.length && (
          <div className={styles.empty}>
            Нет подходящих миссий. Измените фильтры; проверьте технологии, снабжение и свободные группы.
          </div>
        )}
        <div className={styles.missions}>
          {catalog.map(({ id, mission: m, offer }) => {
            return (
              <article className={styles.mission} key={id}>
                <div className={styles.art}>
                  <DevelopmentIcon kind={icon(id)} size={62} />
                  <span>{m.tag}</span>
                </div>
                <h3>{m.name}</h3>
                <p>{m.description}</p>
                <div className={styles.metrics}>
                  <span title="Длительность рейса">
                    ◷ {(offer.duration / 60000).toLocaleString('ru-RU')} мин
                  </span>
                  <span title="Снабжение на отправку">
                    <ResourceIcon kind="supplies" />−{offer.supplies}
                  </span>
                </div>
                {cargo(offer.rewards)}
                <small>+{offer.xp} опыта координатора</small>
                {Object.entries(offer.rewards).some(
                  ([k, v]) =>
                    p.colony.stock[k as Resource] - (k === 'supplies' ? offer.supplies : 0) + v > 100000,
                ) && (
                  <small className={styles.warning}>
                    Склад близок к пределу: часть награды может не поместиться.
                  </small>
                )}
                {offer.requirements.length > 0 && (
                  <div className={styles.requirements}>
                    {offer.requirements.map((r) => (
                      <span key={r.tech} data-met={r.met}>
                        {r.met ? '✓' : '⌑'} {TECH[r.tech].name} {r.rank}
                      </span>
                    ))}
                  </div>
                )}
                <button
                  disabled={busy || !!offer.reason}
                  onClick={() => void send({ op: 'expedition', mission: id })}
                  title={offer.reason ?? 'Снабжение будет списано немедленно'}
                  aria-label={`Отправить: ${m.name}`}
                >
                  Отправить <span>↗</span>
                </button>
                {offer.reason && <small className={styles.blocked}>{offer.reason}</small>}
              </article>
            );
          })}
        </div>
      </section>
      {reports.length > 0 && (
        <details className={styles.reports}>
          <summary>
            Журнал возвращений <b>{reports.length}</b>
          </summary>
          {reports.map((r) => (
            <article key={r.id}>
              <div>
                <strong>✓ {EXPEDITION_MISSIONS[r.mission].name}</strong>
                <small>
                  {new Date(r.returnsAt).toLocaleString('ru-RU')} · +{r.xp} XP
                </small>
              </div>
              {cargo(r.credited)}
              {Object.entries(r.rewards).some(([k, v]) => r.credited[k as Resource] !== v) && (
                <small>Часть груза не поместилась: предел склада 100 000.</small>
              )}
            </article>
          ))}
        </details>
      )}
      <footer>
        Награды начисляются сервером автоматически по возвращении, в том числе после выхода. Улучшения
        применяются только к новым рейсам. Лимит склада: 100 000.
      </footer>
    </section>
  );
}
