'use client';
import { useMemo, useState, useRef, type CSSProperties } from 'react';
import type { Empire, SectorState, Badge } from '@/lib/colonialGalaxy';
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_TIERS,
  COLLECTION_TITLES,
  achievementView,
  hasLegacyAchievementReward,
  type AchievementId,
  type AchievementCategory,
} from '@/lib/colonialAchievements';
import AchievementMedal from './AchievementMedal';
import styles from './AchievementsPanel.module.css';
const number = (n: number) => n.toLocaleString('ru-RU');
export default function AchievementsPanel({
  profile,
  owned,
}: {
  profile: Empire;
  owned: Pick<SectorState, 'development' | 'garrison'>[];
}) {
  const [category, setCategory] = useState<AchievementCategory | 'all'>('all'),
    [status, setStatus] = useState('all'),
    [search, setSearch] = useState(''),
    [selected, setSelected] = useState<AchievementId>('foundation');
  const [expanded, setExpanded] = useState(false),
    detailsRef = useRef<HTMLElement>(null);
  const all = useMemo(() => achievementView(profile, owned), [profile, owned]);
  const earned = all.reduce((s, a) => s + a.rank, 0),
    points = all.reduce((s, a) => s + a.points, 0),
    unlocked = all.filter((a) => a.rank > 0).length,
    gold = all.filter((a) => a.rank === 3).length;
  const title = [...COLLECTION_TITLES].reverse().find((t) => earned >= t.at)!,
    nextTitle = COLLECTION_TITLES.find((t) => t.at > earned);
  const visible = all.filter(
    (a) =>
      (category === 'all' || a.category === category) &&
      (status === 'all' ||
        (status === 'earned' && a.rank > 0) ||
        (status === 'locked' && a.rank === 0) ||
        (status === 'gold' && a.rank === 3)) &&
      `${a.name} ${a.description}`
        .toLocaleLowerCase('ru-RU')
        .includes(search.trim().toLocaleLowerCase('ru-RU')),
  );
  const item = visible.find((a) => a.id === selected) ?? visible[0] ?? all.find((a) => a.id === selected)!,
    tier = item.rank ? ACHIEVEMENT_TIERS[item.rank - 1] : null;
  const nearest = [...all]
    .filter((a) => a.rank < 3)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 3);
  const choose = (id: AchievementId) => {
    setSelected(id);
    setExpanded(true);
    if (window.matchMedia?.('(max-width: 900px)').matches)
      window.requestAnimationFrame(() =>
        detailsRef.current?.scrollIntoView?.({
          block: 'start',
          behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        }),
      );
  };
  return (
    <section className={styles.panel} aria-label="Зал достижений">
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>ХРОНИКА КОМАНДИРА / КОЛЛЕКЦИЯ НАГРАД</span>
          <h1>Зал достижений</h1>
          <div className={styles.collectionTitle}>
            <span>ТИТУЛ КОЛЛЕКЦИИ</span>
            <strong>{title.name}</strong>
          </div>
          <p>
            История вашей колонии — в медалях. Три ранга в каждом направлении; достигнутый прогресс
            сохраняется.
          </p>
          <div className={styles.titleTrack}>
            <span>
              {nextTitle
                ? `До титула «${nextTitle.name}»: ${earned} / ${nextTitle.at} рангов`
                : earned === all.length * 3
                  ? `Коллекция завершена · все ${all.length * 3} рангов`
                  : `До завершения коллекции: ${earned} / ${all.length * 3} рангов`}
            </span>
            <progress
              value={earned}
              max={nextTitle?.at ?? all.length * 3}
              aria-label="Прогресс титула коллекции"
            />
          </div>
        </div>
        <div
          className={styles.collectionSeal}
          style={{ '--completion': `${(earned / (all.length * 3)) * 100}%` } as CSSProperties}
        >
          <div>
            <AchievementMedal kind="colony" rank={Math.ceil(earned / all.length)} size={108} decorative />
            <strong>
              {earned}
              <small> / {all.length * 3}</small>
            </strong>
            <span>РАНГОВ ПОЛУЧЕНО</span>
          </div>
        </div>
      </header>
      <div className={styles.summary} aria-label="Статистика достижений">
        <div>
          <span>◈</span>
          <strong>
            {unlocked}
            <small> / {all.length}</small>
          </strong>
          <p>Серий открыто</p>
        </div>
        <div>
          <span>✦</span>
          <strong>
            {gold}
            <small> / {all.length}</small>
          </strong>
          <p>Золотых медалей</p>
        </div>
        <div>
          <span>⌬</span>
          <strong>
            {number(points)}
            <small> / 1 700</small>
          </strong>
          <p>Очков коллекции</p>
        </div>
      </div>
      {nearest.length > 0 && (
        <section className={styles.nearest} aria-label="Ближайшие награды">
          <div className={styles.sectionLabel}>
            <h2>Следующий рубеж</h2>
            <small>Ближе всего к новому рангу</small>
          </div>
          <div>
            {nearest.map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  setCategory('all');
                  setStatus('all');
                  setSearch('');
                  choose(a.id);
                }}
                aria-label={`Ближайшая награда: ${a.name}`}
              >
                <AchievementMedal kind={a.icon} rank={a.rank + 1} size={50} decorative />
                <span>
                  <strong>{a.name}</strong>
                  <small>
                    {ACHIEVEMENT_TIERS[a.rank].name} · ещё {number(a.target - a.value)} {a.unit}
                  </small>
                  <i>
                    <b style={{ width: `${a.progress}%` }} />
                  </i>
                </span>
                <span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className={styles.catalogueHeader}>
        <div>
          <h2>Коллекция медалей</h2>
          <small>
            {visible.length} из {all.length} направлений
          </small>
        </div>
        <label className={styles.search}>
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            aria-label="Поиск достижений"
            placeholder="Название или условие…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className={styles.status}>
          <span className={styles.sr}>Состояние достижений</span>
          <select
            aria-label="Состояние достижений"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">Все состояния</option>
            <option value="earned">Есть награды</option>
            <option value="locked">Не открыто</option>
            <option value="gold">Только золото</option>
          </select>
        </label>
      </div>
      <div className={styles.categories} role="group" aria-label="Категории достижений">
        <button aria-pressed={category === 'all'} onClick={() => setCategory('all')}>
          Все <small>{all.length}</small>
        </button>
        {(Object.keys(ACHIEVEMENT_CATEGORIES) as AchievementCategory[]).map((id) => (
          <button
            key={id}
            aria-pressed={category === id}
            onClick={() => setCategory(id)}
            style={{ '--category': ACHIEVEMENT_CATEGORIES[id].color } as CSSProperties}
          >
            <span aria-hidden="true">{ACHIEVEMENT_CATEGORIES[id].symbol}</span>
            {ACHIEVEMENT_CATEGORIES[id].name}
            <small>{all.filter((a) => a.category === id).length}</small>
          </button>
        ))}
      </div>
      <div className={styles.workspace}>
        <div className={styles.gallery} aria-label="Медали колонии">
          {visible.map((a) => (
            <article
              key={a.id}
              className={styles.card}
              data-achievement={a.id}
              data-rank={a.rank}
              data-selected={item.id === a.id}
              style={
                {
                  '--tier': a.rank ? ACHIEVEMENT_TIERS[a.rank - 1].color : '#7c8e9b',
                  '--category': ACHIEVEMENT_CATEGORIES[a.category].color,
                } as CSSProperties
              }
            >
              <button
                onClick={() => choose(a.id)}
                aria-pressed={item.id === a.id}
                aria-label={`Достижение: ${a.name} · ${a.rank ? ACHIEVEMENT_TIERS[a.rank - 1].name : 'Не открыто'}`}
              >
                <span className={styles.cardTop}>
                  <span>{ACHIEVEMENT_CATEGORIES[a.category].name}</span>
                  <span>
                    {a.rank ? '✦' : '◇'} {a.rank} / 3
                  </span>
                </span>
                <AchievementMedal kind={a.icon} rank={a.rank} size={86} decorative />
                <strong className={styles.cardName}>{a.name}</strong>
                <span className={styles.rankName}>
                  {a.rank ? ACHIEVEMENT_TIERS[a.rank - 1].name : 'Не открыто'}
                </span>
                <span className={styles.pips} aria-label={`Получено рангов: ${a.rank} из 3`}>
                  {ACHIEVEMENT_TIERS.map((t, i) => (
                    <i key={t.name} data-earned={a.rank > i} style={{ '--pip': t.color } as CSSProperties}>
                      {t.roman}
                    </i>
                  ))}
                </span>
                <span
                  className={styles.cardProgress}
                  role="progressbar"
                  aria-label={`Прогресс: ${a.name}`}
                  aria-valuemin={0}
                  aria-valuemax={a.target}
                  aria-valuenow={a.value}
                >
                  <i style={{ width: `${a.progress}%` }} />
                </span>
                <span className={styles.cardBottom}>
                  <span>
                    {number(a.value)} / {number(a.target)}
                  </span>
                  <span>{a.rank === 3 ? 'Все ранги ✓' : `До ${ACHIEVEMENT_TIERS[a.rank].roman}`}</span>
                </span>
                <span className={styles.unit}>{a.unit}</span>
              </button>
            </article>
          ))}
          {visible.length === 0 && (
            <div className={styles.empty}>
              <span>◇</span>
              <h3>Медали не найдены</h3>
              <p>Измените запрос или сбросьте фильтры.</p>
              <button
                onClick={() => {
                  setSearch('');
                  setCategory('all');
                  setStatus('all');
                }}
              >
                Сбросить фильтры
              </button>
            </div>
          )}
        </div>
        <aside
          ref={detailsRef}
          data-expanded={expanded}
          className={styles.inspector}
          aria-label="Выбранное достижение"
          style={{ '--tier': tier?.color ?? '#7c8e9b' } as CSSProperties}
        >
          <div className={styles.inspectorArt}>
            <AchievementMedal kind={item.icon} rank={item.rank} size={132} />
            <span>{ACHIEVEMENT_CATEGORIES[item.category].name}</span>
          </div>
          <h2>{item.name}</h2>
          <button
            type="button"
            className={styles.inspectorToggle}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Свернуть условия' : 'Показать ранги и условия'}
          </button>
          <div className={styles.inspectorContent}>
            <p>{item.description}</p>
            <ol className={styles.tiers} aria-label={`Ранги: ${item.name}`}>
              {ACHIEVEMENT_TIERS.map((t, i) => (
                <li key={t.name} data-earned={item.rank > i} style={{ '--tier': t.color } as CSSProperties}>
                  <span className={styles.tierNumber}>{t.roman}</span>
                  <div>
                    <strong>{t.name}</strong>
                    <small>
                      {number(item.thresholds[i])} {item.unit}
                    </small>
                    <small>
                      {item.rank > i ? '✓ Получено' : `Ещё ${number(item.thresholds[i] - item.value)}`}
                    </small>
                  </div>
                  <b>
                    +{t.points}
                    <small>очков</small>
                  </b>
                </li>
              ))}
            </ol>
            <div className={styles.prize}>
              <span>КОЛЛЕКЦИОННЫЙ РЕЙТИНГ</span>
              <strong>
                {item.points} <small>/ 85 очков</small>
              </strong>
              <p>Очки медалей формируют титул коллекции. Это не опыт, не валюта и не бонус к влиянию.</p>
            </div>
            {hasLegacyAchievementReward(item.id) && (
              <small className={styles.legacyReward}>
                {profile.badges.includes(item.id as Badge)
                  ? '✓ Базовая награда +75 XP уже получена.'
                  : 'Базовая награда +75 XP выдаётся по прежним игровым условиям.'}{' '}
                Повторного XP за ранги нет.
              </small>
            )}
          </div>
        </aside>
      </div>
      <details className={styles.rules}>
        <summary>Как сохраняются достижения</summary>
        <p>
          Медали не нужно забирать вручную. Сервер фиксирует лучший прогресс при успешных приказах и
          экономических сменах; возврат экспедиции учитывается автоматически. Полученные ранги не теряются при
          расходовании запасов, демонтаже и потере кораблей или форпостов.
        </p>
        <p>
          Первые восемь базовых наград по-прежнему дают по 75 XP однократно. Новые медали и старшие ранги —
          коллекционные. Каждая серия даёт 10 + 25 + 50 очков коллекции. Прогресс каждого мира независим.
        </p>
        <p>
          Для старых профилей используются текущие показатели и уже полученные награды. История торговых
          поставок и оснований не восстанавливается: известная старая награда даёт минимум один рейс или
          основание, дальнейший счёт продолжается с обновления.
        </p>
      </details>
      {profile.legacyBadges.length > 0 && (
        <div className={styles.archive}>
          <span>◇</span>
          <p>
            Архив прежней кампании <strong>{profile.legacyBadges.length}</strong>
            <small>
              Исторические награды сохранены отдельно и не входят в {all.length * 3} рангов новой коллекции.
            </small>
          </p>
        </div>
      )}
    </section>
  );
}
