'use client';
import { useEffect, useState } from 'react';
import {
  GALAXY,
  systemName,
  sectorCost,
  type Empire,
  type EmpireCommand,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import {
  OUTPOST_MODULES,
  outpostRank,
  outpostIncome,
  outpostModuleCost,
  type OutpostModule,
} from '@/lib/colonialOutposts';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import { SYSTEM_REGION, sectorControl, publicInfluenceRows } from '@/lib/colonialSectors';
import MegaPanel from './MegaPanel';
import DevelopmentIcon from './DevelopmentIcon';
import ResourceIcon from './ResourceIcon';
import styles from './Frontier.module.css';
const costLabel = (cost: object) =>
  Object.entries(cost)
    .map(([k, n]) => `${n} ${RESOURCE_NAMES[k as Resource]}`)
    .join(' · ');
export default function OutpostPanel({
  profile,
  sectors,
  selected,
  names,
  busy,
  onSelect,
  send,
}: {
  profile: Empire;
  sectors: PublicSector[];
  selected: number;
  names: Record<number, string>;
  busy: boolean;
  onSelect: (id: number) => void;
  send: (command: EmpireCommand) => void;
}) {
  const [query, setQuery] = useState('');
  const own = sectors.filter((s) => s.relation === 'own');
  const target = own.find((s) => s.id === selected) ?? own[0];
  useEffect(() => {
    if (target && target.id !== selected) onSelect(target.id);
  }, [target, selected, onSelect]);
  if (!target)
    return (
      <section className={styles.empty}>
        <h1>Колониальная сеть</h1>
        <p>
          Пока нет форпостов. Основывайте колонии на карте; домашняя колония доступна в разделе
          «Колония».
        </p>
      </section>
    );
  const meta = GALAXY[target.id],
    modules = outpostIncome(profile, [target.id]);
  const region = sectorControl(publicInfluenceRows(sectors)).find(
    (s) => s.id === SYSTEM_REGION[target.id],
  )!;
  const development = target.development ?? 1;
  const affordable = (cost: object) =>
    Object.entries(cost).every(([k, n]) => profile.colony.stock[k as Resource] >= n);
  const upgrade = { op: 'sector', sector: target.id, mode: 'develop', strength: 1 } as const;
  return (
    <section className={styles.outposts} aria-label="Управление колониями">
      <header className={styles.heading}>
        <div>
          <small>ПЛАНЕТАРНАЯ АДМИНИСТРАЦИЯ / {own.length} КОЛОНИЙ</small>
          <h1>Колониальная сеть</h1>
        </div>
        <span>Общий резерв ресурсов · отдельные районы</span>
      </header>
      <label className={styles.search}>
        Найти колонию
        <input
          type="search"
          aria-label="Поиск своей колонии"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Название системы…"
        />
      </label>
      <nav className={styles.colonyList} aria-label="Ваши колонии">
        {own
          .filter((s) =>
            systemName(s.id, names).toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru')),
          )
          .map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === target.id}
              onClick={() => onSelect(s.id)}
            >
              <span
                className={styles.miniPlanet}
                style={{ '--hue': `${(s.id * 43) % 360}deg` } as React.CSSProperties}
              />
              <span>
                <b>{systemName(s.id, names)}</b>
                <small>
                  Инфраструктура {s.development ?? 1} · гарнизон {s.garrison}
                </small>
              </span>
            </button>
          ))}
      </nav>
      <div className={styles.colonyHero}>
        <div
          className={styles.orbitalScene}
          role="img"
          aria-label={`Орбитальные районы: ${systemName(target.id, names)}`}
          style={{ '--hue': `${(target.id * 43) % 360}deg` } as React.CSSProperties}
        >
          <div className={styles.orbit} />
          <div className={styles.planet} />
          {(Object.keys(OUTPOST_MODULES) as OutpostModule[]).map((key, i) => (
            <span
              key={key}
              className={styles.orbitalStation}
              data-built={outpostRank(profile, target.id, key) > 0}
              style={{
                left: `${50 + Math.cos((i * Math.PI) / 2) * 38}%`,
                top: `${50 + Math.sin((i * Math.PI) / 2) * 35}%`,
              }}
            >
              <DevelopmentIcon kind={OUTPOST_MODULES[key].icon} size={30} decorative />
              <small>{outpostRank(profile, target.id, key)}/3</small>
            </span>
          ))}
        </div>
        <div>
          <small>
            {region.name.toUpperCase()} ·{' '}
            {region.contested
              ? 'ОСПАРИВАЕТСЯ'
              : region.owner === String(target.color)
                ? 'ВАШЕ ВЛИЯНИЕ'
                : 'ГРАНИЦА'}
          </small>
          <h2>{systemName(target.id, names)}</h2>
          <p>
            <ResourceIcon kind={meta.resource} size={24} decorative />{' '}
            {RESOURCE_NAMES[meta.resource]} · богатость {meta.richness}
          </p>
          <div className={styles.metrics}>
            <span>
              Инфраструктура<b>{development} / 3</b>
            </span>
            <span>
              Гарнизон<b>{target.garrison} / 5</b>
            </span>
            <span>
              Районы
              <b>
                {Object.values(profile.outposts?.[target.id] ?? {}).reduce((a, b) => a + b, 0)} / 12
              </b>
            </span>
          </div>
          <button
            type="button"
            disabled={busy || development >= 3 || !affordable(sectorCost(upgrade, target))}
            onClick={() => send(upgrade)}
          >
            {development >= 3
              ? 'Инфраструктура развита'
              : `Улучшить инфраструктуру · ${costLabel(sectorCost(upgrade, target))}`}
          </button>
          <details>
            <summary>Доход и правила развития</summary>
            {profile.megaprojects?.sites[target.id]?.ready ? <p>Экономика преобразована мегаконструкцией. Обычный выпуск планеты и районов заменён; подробности и содержание — ниже.</p> : <><p>
              Базовый выпуск: +{meta.richness * development} {RESOURCE_NAMES[meta.resource]} за
              смену. Районы дают дополнительный выпуск:
            </p>
            <p>{costLabel(modules)}.</p></>}
            <p>
              Следующий ранг района требует такого же уровня инфраструктуры. Покупка списывает общий
              резерв, но улучшает только выбранную колонию. При её оставлении или потере районы
              утрачиваются без возврата ресурсов.
            </p>
          </details>
        </div>
      </div>
      <div className={styles.moduleGrid}>
        {(Object.keys(OUTPOST_MODULES) as OutpostModule[]).map((key) => {
          const rank = outpostRank(profile, target.id, key),
            module = OUTPOST_MODULES[key],
            cost = outpostModuleCost(rank);
          return (
            <article key={key} aria-label={module.name}>
              <DevelopmentIcon kind={module.icon} size={42} />
              <small>ПЛАНЕТАРНЫЙ РАЙОН</small>
              <h3>{module.name}</h3>
              <div className={styles.rankBar} aria-label={`Ранг ${rank} из 3`}>
                {[1, 2, 3].map((r) => (
                  <i key={r} data-filled={rank >= r} />
                ))}
              </div>
              <p>{module.description}</p>
              <small>{rank >= 3 ? 'Все уровни завершены' : costLabel(cost)}</small>
              <button
                type="button"
                disabled={busy || rank >= 3 || development < rank + 1 || !affordable(cost)}
                onClick={() => send({ op: 'outpost', sector: target.id, module: key })}
              >
                {rank >= 3
                  ? 'Максимальный ранг'
                  : development < rank + 1
                    ? `Нужна инфраструктура ${rank + 1}`
                    : `Развить район · ${rank + 1} / 3`}
              </button>
            </article>
          );
        })}
      </div>
      {profile.politics && (
        <MegaPanel
          key={target.id}
          profile={profile}
          sectors={sectors}
          target={target}
          busy={busy}
          send={send}
        />
      )}
    </section>
  );
}
