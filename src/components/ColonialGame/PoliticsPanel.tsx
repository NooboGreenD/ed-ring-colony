'use client';
import { useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  TECH,
  GALAXY,
  type Empire,
  type EmpireCommand,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import { EMPIRE_SKILLS } from '@/lib/colonialEmpireSkills';
import { RESOURCE_NAMES, type Stock, type Resource } from '@/lib/colonialGame';
import {
  POLITICAL_BRANCHES,
  POLITICAL_NODES,
  POLITICAL_NODE_BY_ID,
  politicalSkillCost,
  POLITICAL_EXPANSION_BP,
} from '@/lib/colonialPoliticsCatalog';
import {
  edictCost,
  REALM_COLORS,
  CREST_SYMBOLS,
  CONSTITUTIONS,
  FOUNDING_COST,
  FACTIONS,
  LAW_OPTIONS,
  LAW_NAMES,
  EDICTS,
  realmRequirements,
  politicalUpkeep,
  politicalModifiers,
  politicalCapacity,
  politicalCapacityBreakdown,
  lawVotes,
  validIdentity,
  type RealmIdentity,
  type Constitution,
  type Faction,
  type LawAxis,
  type Edict,
  type Politics,
} from '@/lib/colonialPolitics';
import RealmCrest from './RealmCrest';
import RealmDashboard, { RealmMeter, RealmIcon } from './RealmDashboard';
import { REALM_SYSTEMS_REQUIRED } from '@/lib/colonialRealmRules';
import type { RealmEconomy } from '@/lib/colonialRealmIntel';
import ReformBadge from './ReformBadge';
import MegaIcon from './MegaIcon';
import { MEGA_TYPES, type MegaType } from '@/lib/colonialStateMegasCatalog';
import { megaUnlock } from '@/lib/colonialStateMegas';
import {
  reformMegaTypes,
  reformVisualState,
  REFORM_STATE_LABELS,
} from '@/lib/colonialReformVisuals';
import styles from './Politics.module.css';
const Scene = dynamic(() => import('./PoliticsScene'), {
  ssr: false,
  loading: () => <p>Загрузка пространственного дерева…</p>,
});
const initialIdentity: RealmIdentity = {
  name: 'Содружество колоний',
  motto: 'Согласие среди звёзд',
  color: REALM_COLORS[0],
  crest: {
    shape: 'shield',
    division: 'chevron',
    symbol: 'star',
    accent: REALM_COLORS[1],
  },
};
const symbolNames = ['Звезда', 'Солнце', 'Крылья', 'Корона', 'Башня', 'Орбита', 'Лавры', 'Алмаз'];
const costText = (s: Partial<Stock>) =>
  Object.entries(s)
    .map(([k, v]) => `${v?.toLocaleString('ru-RU')} ${RESOURCE_NAMES[k as Resource].toLowerCase()}`)
    .join(' · ');
const afford = (p: Empire, s: Partial<Stock>) =>
  Object.entries(s).every(([k, v]) => p.colony.stock[k as Resource] >= (v ?? 0));
function IdentityEditor({
  value,
  onChange,
}: {
  value: RealmIdentity;
  onChange: (v: RealmIdentity) => void;
}) {
  const crest = (patch: Partial<RealmIdentity['crest']>) =>
    onChange({ ...value, crest: { ...value.crest, ...patch } });
  return (
    <div className={styles.identity}>
      <div className={styles.banner}>
        <RealmCrest identity={value} width={116} height={122} />
        <strong style={{ color: value.color }}>{value.name || 'Название державы'}</strong>
        <small>{value.motto}</small>
      </div>
      <div className={styles.fields}>
        <label>
          Название державы
          <input
            maxLength={40}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        </label>
        <label>
          Девиз
          <input
            maxLength={80}
            value={value.motto}
            onChange={(e) => onChange({ ...value, motto: e.target.value })}
          />
        </label>
        <div className={styles.row}>
          <label>
            Цвет территории
            <input
              type="color"
              value={value.color}
              onChange={(e) => onChange({ ...value, color: e.target.value })}
            />
          </label>
          <label>
            Цвет герба
            <input
              type="color"
              value={value.crest.accent}
              onChange={(e) => crest({ accent: e.target.value })}
            />
          </label>
        </div>
        <div className={styles.swatches}>
          {REALM_COLORS.map((color) => (
            <button
              type="button"
              key={color}
              aria-label={`Цвет ${color}`}
              aria-pressed={value.color === color}
              style={{ background: color }}
              onClick={() => onChange({ ...value, color })}
            />
          ))}
        </div>
        <div className={styles.row}>
          <label>
            Форма
            <select
              value={value.crest.shape}
              onChange={(e) =>
                crest({
                  shape: e.target.value as RealmIdentity['crest']['shape'],
                })
              }
            >
              <option value="shield">Щит</option>
              <option value="round">Круг</option>
              <option value="hex">Шестигранник</option>
            </select>
          </label>
          <label>
            Деление
            <select
              value={value.crest.division}
              onChange={(e) =>
                crest({
                  division: e.target.value as RealmIdentity['crest']['division'],
                })
              }
            >
              <option value="plain">Цельное поле</option>
              <option value="split">Рассечение</option>
              <option value="chevron">Стропило</option>
              <option value="cross">Крест</option>
            </select>
          </label>
          <label>
            Эмблема
            <select
              value={value.crest.symbol}
              onChange={(e) =>
                crest({
                  symbol: e.target.value as RealmIdentity['crest']['symbol'],
                })
              }
            >
              {CREST_SYMBOLS.map((s, i) => (
                <option key={s} value={s}>
                  {symbolNames[i]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
export default function PoliticsPanel({
  profile,
  sectors,
  busy,
  onCommand,
  economy,
  onMap,
}: {
  profile: Empire;
  sectors: PublicSector[];
  economy?: RealmEconomy | null;
  onMap?: (id?: number) => void;
  busy: boolean;
  onCommand: (c: EmpireCommand) => void;
}) {
  const s = profile.politics,
    owned = sectors.filter((s) => s.relation === 'own'),
    gate = realmRequirements(profile, owned.length, TECH, EMPIRE_SKILLS);
  const [identity, setIdentity] = useState<RealmIdentity>(() =>
    structuredClone(s?.identity ?? initialIdentity),
  );
  const [constitution, setConstitution] = useState<Constitution>('republic'),
    [capital, setCapital] = useState(s?.capital ?? owned[0]?.id ?? 0),
    [edit, setEdit] = useState(false),
    [tab, setTab] = useState<'overview' | 'council' | 'tree' | 'sbs'>('overview'),
    [mode, setMode] = useState<'3d' | 'list'>('3d'),
    [selected, setSelected] = useState('constitution-1-1'),
    [branch, setBranch] = useState('all'),
    [search, setSearch] = useState(''),
    [megaOnly, setMegaOnly] = useState(false);
  const handleSceneFailure = useCallback(() => setMode('list'), []);
  const [coalition, setCoalition] = useState<[Faction, Faction]>(
    () => s?.coalition ?? ['citizens', 'academy'],
  );
  const [axis, setAxis] = useState<LawAxis>('tax'),
    [law, setLaw] = useState('low');
  if (!s)
    return (
      <section className={styles.panel} aria-label="Учреждение державы">
        <header className={styles.hero}>
          <span>ПОЛИТИЧЕСКАЯ ЭПОХА</span>
          <h1>От колоний — к державе</h1>
          <p>
            Учредите собственное государство. Согласуйте интересы колоний, финансируйте институты и
            проведите 420 постоянных реформ в пространственном дереве.
          </p>
        </header>
        <div className={styles.stats}>
          <span data-ready={owned.length >= REALM_SYSTEMS_REQUIRED}>
            Системы <b>{owned.length} / {REALM_SYSTEMS_REQUIRED}</b>
          </span>
          <span data-ready={gate.research === gate.researchTotal}>
            Технологии{' '}
            <b>
              {gate.research} / {gate.researchTotal}
            </b>
          </span>
          <span data-ready={gate.coordinator === gate.coordinatorTotal}>
            Навыки координатора{' '}
            <b>
              {gate.coordinator} / {gate.coordinatorTotal}
            </b>
          </span>
        </div>
        <div className={styles.readiness} aria-label="Готовность к учреждению">
          <label>
            Территориальная основа
            <RealmMeter value={owned.length} max={REALM_SYSTEMS_REQUIRED} label="Системы для учреждения" />
          </label>
          <label>
            Научная основа
            <RealmMeter value={gate.research} max={gate.researchTotal} label="Технологии для учреждения" />
          </label>
          <label>
            Координатор
            <RealmMeter value={gate.coordinator} max={gate.coordinatorTotal} label="Навыки для учреждения" />
          </label>
        </div>
        <p>
          Технологии и навыки нужны максимального ранга. Проверяются все технологии основной ветки;
          отдельные флотские доктрины не требуются. В каждом мире можно учредить одну державу.
          Позднейшая потеря систем не стирает её прогресс.
        </p>
        <IdentityEditor value={identity} onChange={setIdentity} />
        <div className={styles.grid}>
          <label>
            Неизменяемая конституция
            <select
              value={constitution}
              onChange={(e) => setConstitution(e.target.value as Constitution)}
            >
              {Object.entries(CONSTITUTIONS).map(([id, c]) => (
                <option key={id} value={id}>
                  {c.name}
                </option>
              ))}
            </select>
            <small>{CONSTITUTIONS[constitution].description}</small>
          </label>
          <label>
            Столица
            <select value={capital} onChange={(e) => setCapital(Number(e.target.value))}>
              {owned.map((s) => (
                <option key={s.id} value={s.id}>
                  {GALAXY[s.id].name}
                </option>
              ))}
            </select>
            <small>
              Герб появляется над владениями на 2D- и 3D-карте. При закрытом профиле государственные
              символы видите только вы.
            </small>
          </label>
        </div>
        <p className={styles.price}>Учредительный фонд: {costText(FOUNDING_COST)}</p>
        <button
          type="button"
          className={styles.primary}
          disabled={
            busy ||
            !gate.ready ||
            !validIdentity(identity) ||
            !afford(profile, FOUNDING_COST) ||
            !owned.some((s) => s.id === capital)
          }
          onClick={() => onCommand({ op: 'realmFound', identity, capital, constitution })}
        >
          Учредить державу
        </button>
        <details>
          <summary>Как устроена политическая эпоха</summary>
          <p>
            100 делегатов, две группы в коалиции, выборы раз в 24 цикла. Законы требуют 51 голос и
            три чтения. Указы действуют 6 циклов, оплачиваются при запуске и каждый цикл. Институты
            увеличивают содержание бюджета. Широкая экспансия сверх административной ёмкости и
            недовольство снижают регулярный выпуск. Политика не умножает торговлю, возвраты или
            запасы.
          </p>
        </details>
      </section>
    );
  const mods = politicalModifiers(profile),
    upkeep = politicalUpkeep(profile, owned.length),
    node = POLITICAL_NODE_BY_ID.get(selected)!,
    capacity = politicalCapacityBreakdown(profile, owned.length),
    price = politicalSkillCost(node, s.learned.length, owned.length),
    parents = node.parents.every((id) => s.learned.includes(id)),
    done = s.learned.includes(node.id),
    filtered = POLITICAL_NODES.filter(
      (n) =>
        (branch === 'all' || n.branch === branch) &&
        (!megaOnly || reformMegaTypes(n.branch).length > 0) &&
        (!search || n.name.toLowerCase().includes(search.toLowerCase())),
    );
  const budgetNames: Record<Politics['budget'], string> = {
    austere: 'Экономия: ×0,5 бюджета, доверие −10',
    standard: 'Стандарт: обычное содержание',
    generous: 'Инвестиции: ×2 бюджета, доверие +10',
  };
  return (
    <section className={styles.panel} aria-label="Управление державой">
      <header className={styles.realmHeader}>
        <RealmCrest identity={s.identity} />
        <div>
          <span>{CONSTITUTIONS[s.constitution].name}</span>
          <h1 style={{ color: s.identity.color }}>{s.identity.name}</h1>
          <p>{s.identity.motto}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIdentity(structuredClone(s.identity));
            setEdit(!edit);
          }}
        >
          Символы державы
        </button>
      </header>
      {edit && (
        <div className={styles.card}>
          <IdentityEditor value={identity} onChange={setIdentity} />
          <p>
            Изменение символов: 25 000 кредитов и 5 000 исследований. При закрытом профиле
            оформление не публикуется.
          </p>
          <button
            disabled={
              busy || !validIdentity(identity) || !afford(profile, { credits: 25000, data: 5000 })
            }
            onClick={() => onCommand({ op: 'realmIdentity', identity })}
          >
            Сохранить символы
          </button>
        </div>
      )}
      {(tab === 'council' || tab === 'tree') && (
        <div className={styles.stats}>
          <span>
            Мандат <b>{Number(s.mandate.toFixed(2))}/100</b>
          </span>
          <span>
            Легитимность <b>{s.legitimacy}%</b>
          </span>
          <span>
            Недовольство <b>{s.unrest}%</b>
          </span>
          <span>
            Ёмкость{' '}
            <b>
              <span data-political-capacity>{owned.length}/{capacity.total}</span>
            </b>
          </span>
          <span>
            Реформы <b>{s.learned.length}/420</b>
          </span>
        </div>
      )}
      <nav className={styles.realmTabs} aria-label="Разделы державы">
        <button aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}>
          <RealmIcon kind="systems" /> Обзор державы
        </button>
        <button aria-pressed={tab === 'council'} onClick={() => setTab('council')}>
          <RealmIcon kind="pulse" /> Совет и бюджет
        </button>
        <button aria-pressed={tab === 'tree'} onClick={() => setTab('tree')}>
          <RealmIcon kind="reform" /> Дерево реформ · 420
        </button>
        <button aria-pressed={tab === 'sbs'} onClick={() => setTab('sbs')}
          title="Служба безопасности и статистики">
          <RealmIcon kind="shield" /> СБС
        </button>
      </nav>
      <details className={styles.megaGuide} data-capacity-guide>
        <summary>Административная ёмкость · {capacity.total} систем · как расширить</summary>
        <p>Основа {capacity.base} + институты и указы {capacity.institutions} + права колоний {capacity.rights}
          {' '}+ территориальное управление {capacity.expansion}.</p>
        <p>Каждая реформа государственного устройства покрывает ещё 2% расширения, представительства колоний — 0,5%.
          Покрытие: {(capacity.basisPoints / 100).toLocaleString('ru-RU')}% × {capacity.expansionSystems} систем сверх первых {REALM_SYSTEMS_REQUIRED},
          с округлением вниз. Максимум — 87,5%. Учитываются только текущие собственные системы, не пустые области влияния.</p>
        <p>При расширении на 100 систем ёмкость составит {politicalCapacity(profile, owned.length + 100)}.
          Потеря систем уменьшает территориальный бонус, но не удаляет принятые реформы. Склад ресурсов не меняется.</p>
        <div className={styles.row}>
          {['constitution', 'frontier'].map(id => <button key={id} onClick={() => {
            setTab('tree'); setBranch(id); setMegaOnly(false); setSearch('');
            setSelected(POLITICAL_NODES.find(n => n.branch === id && !s.learned.includes(n.id))?.id ?? `${id}-1-1`);
          }}>Реформы: {POLITICAL_BRANCHES.find(b => b.id === id)!.name}</button>)}
        </div>
      </details>
      {(tab === 'overview' || tab === 'sbs') && (
        <RealmDashboard profile={profile} sectors={sectors} economy={economy}
          onPage={setTab} onMap={onMap} intelligence={tab === 'sbs'} />
      )}
      {tab === 'tree' ? (
        <>
          <div className={styles.toolbar}>
            <label>
              Направление
              <select value={branch} onChange={(e) => setBranch(e.target.value)}>
                <option value="all">Все 12 направлений</option>
                {POLITICAL_BRANCHES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Поиск реформ
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Название института"
              />
            </label>
            <button aria-pressed={megaOnly} onClick={() => setMegaOnly(!megaOnly)}>
              ◆ Мегастроительство
            </button>
            <button onClick={() => setMode(mode === '3d' ? 'list' : '3d')}>
              {mode === '3d' ? 'Доступный список' : 'Трёхмерное дерево'}
            </button>
          </div>
          <div className={styles.treeLegend} aria-label="Обозначения дерева реформ">
            <span>
              <i data-state="learned">✓</i> Принята
            </span>
            <span>
              <i data-state="available">◎</i> Предшественники приняты
            </span>
            <span>
              <i data-state="locked">⬡</i> Нужны предшественники
            </span>
            <span>
              <i data-state="mega">◆</i> Вклад в мегастроительство
            </span>
          </div>
          <details className={styles.megaGuide}>
            <summary>◆ Мегастроительство · условия открытия {Object.keys(MEGA_TYPES).length} типов</summary>
            <p>
              Золотой ромб отмечает профильные ветки. Учитывается любая реформа этой ветки, а
              не один особый узел. Дополнительно нужен общий порог реформ державы.
            </p>
            <div className={styles.megaProgressGrid}>
              {(Object.keys(MEGA_TYPES) as MegaType[]).map((type) => {
                const meta = MEGA_TYPES[type],
                  progress = megaUnlock(profile, type);
                return (
                  <div key={type} data-mega-unlock={type} data-ready={progress.ready}>
                    <MegaIcon type={type} />
                    <div>
                      <strong>{meta.name}</strong>
                      <small>
                        {POLITICAL_BRANCHES.find((b) => b.id === meta.branch)!.name}:{' '}
                        {progress.branch}/{meta.reforms}
                      </small>
                      <progress
                        aria-label={`${meta.name}: профильные реформы`}
                        max={meta.reforms}
                        value={Math.min(progress.branch, meta.reforms)}
                      />
                      <small>
                        Всего реформ: {progress.total}/{meta.total} ·{' '}
                        {progress.ready
                          ? 'Исследовательский допуск открыт'
                          : 'Допуск ещё закрыт'}
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>
            <small>
              Допуск не заменяет требования к системам, квотам, ресурсам и полностью развитой
              собственной колонии.
            </small>
          </details>
          <div className={styles.treeLayout}>
            <div>
              {!filtered.length && (
                <p role="status">
                  По этим фильтрам реформ нет. Измените направление или поиск.
                </p>
              )}
              {mode === '3d' ? (
                <div className={styles.scene} data-politics-scene>
                  <Scene
                    learned={s.learned}
                    selected={selected}
                    onSelect={setSelected}
                    branch={branch}
                    visibleIds={filtered.map((n) => n.id)}
                    onFailure={handleSceneFailure}
                  />
                  <small>
                    Вращение — перетаскивание · масштаб — колесо / жест. Выбор узла не тратит
                    ресурсы.
                  </small>
                </div>
              ) : (
                <div className={styles.nodeList} aria-label="Список политических реформ">
                  {filtered.map((n) => (
                    <button
                      key={n.id}
                      data-reform-node={n.id}
                      data-state={reformVisualState(n, s.learned)}
                      data-mega-reform={
                        reformMegaTypes(n.branch).length > 0 ? 'true' : undefined
                      }
                      aria-pressed={selected === n.id}
                      onClick={() => setSelected(n.id)}
                    >
                      <ReformBadge node={n} learned={s.learned} />
                      <span className={styles.reformListText}>
                        <strong>{n.name}</strong>
                        <small>
                          {REFORM_STATE_LABELS[reformVisualState(n, s.learned)]} · Ступень{' '}
                          {n.tier}/5
                        </small>
                        {reformMegaTypes(n.branch).length > 0 && (
                          <small className={styles.megaCaption}>
                            ◆ Вклад в мегастроительство
                          </small>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {mode === '3d' && (
                <label>
                  Выбрать реформу с клавиатуры
                  <select
                    aria-label="Выбрать политическую реформу"
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    {!filtered.some((n) => n.id === selected) && (
                      <option value={selected}>{node.name}</option>
                    )}
                    {filtered.map((n) => (
                      <option value={n.id} key={n.id}>
                        {s.learned.includes(n.id) ? '✓ ' : ''}
                        {n.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <aside className={styles.card}>
              <div className={styles.reformHeading}>
                <ReformBadge node={node} learned={s.learned} />
                <div>
                  <span>РЕФОРМА · СТУПЕНЬ {node.tier}/5</span>
                  <small>{REFORM_STATE_LABELS[reformVisualState(node, s.learned)]}</small>
                </div>
              </div>
              <h2>{node.name}</h2>
              {reformMegaTypes(node.branch).length > 0 && (
                <div className={styles.reformMegaDetail} data-reform-mega-detail>
                  <strong>◆ Вклад в мегастроительство</strong>
                  {reformMegaTypes(node.branch).map((type) => {
                    const meta = MEGA_TYPES[type],
                      progress = megaUnlock(profile, type);
                    return (
                      <div key={type}>
                        <MegaIcon type={type} size={20} />
                        <span>
                          {meta.name}
                          <small>
                            Ветка: {progress.branch}/{meta.reforms} · Всего: {progress.total}/
                            {meta.total}
                          </small>
                          <small>
                            {progress.ready
                              ? 'Исследовательский допуск открыт'
                              : 'Нужны оба порога реформ'}
                          </small>
                        </span>
                      </div>
                    );
                  })}
                  <small>
                    Любая реформа этой ветки приближает её порог. Реформы других веток тоже
                    учитываются в общем пороге.
                  </small>
                </div>
              )}
              {!!POLITICAL_EXPANSION_BP[node.branch] && (
                <div className={styles.reformMegaDetail} data-capacity-reform>
                  <strong>↗ Расширение административной ёмкости</strong>
                  <p>Эта реформа: +{(POLITICAL_EXPANSION_BP[node.branch] / 100).toLocaleString('ru-RU')}% покрытия систем сверх первых {REALM_SYSTEMS_REQUIRED}.
                    Фиксированный эффект реформы сохраняется.</p>
                  <small>Текущее покрытие {(capacity.basisPoints / 100).toLocaleString('ru-RU')}%, территориальный бонус +{capacity.expansion}.
                    При текущих владениях вклад этой реформы в покрытие — около {Math.floor(capacity.expansionSystems * POLITICAL_EXPANSION_BP[node.branch] / 10000)} систем.</small>
                </div>
              )}
              <p>{node.description}</p>
              <p>
                Прямой эффект: +{Number(node.amount.toFixed(3))}
                {['credits', 'ore', 'alloy', 'parts', 'supplies', 'data'].includes(
                  node.effect,
                )
                  ? '%'
                  : ''}
                . Содержание растёт с каждой принятой реформой.
              </p>
              <p>
                Предшественники:{' '}
                {node.parents.length
                  ? node.parents.map((id) => POLITICAL_NODE_BY_ID.get(id)!.name).join('; ')
                  : 'учредительная хартия державы'}
                .
              </p>
              <p className={styles.price}>{costText(price)}</p>
              <button
                className={styles.primary}
                disabled={busy || done || !parents || s.legitimacy < 30 || !afford(profile, price)}
                onClick={() => onCommand({ op: 'politicalLearn', node: node.id })}
              >
                {done
                  ? 'Реформа принята'
                  : !parents
                    ? 'Нужны предыдущие реформы'
                    : s.legitimacy < 30
                      ? 'Нужна легитимность 30'
                      : 'Принять реформу'}
              </button>
              <p>
                Пределы: +20% выпуска от институтов и указов на ресурс; экономия содержания ≤25%,
                доверие и устойчивость ≤15, мандат ≤3, ускорение чтений ≤1. Законы и конституция
                учитываются отдельно.
              </p>
            </aside>
          </div>
        </>
      ) : tab === 'council' ? (
        <>
          <div className={styles.grid}>
            <article className={styles.card}>
              <h2>Палата ста делегатов</h2>
              <p>
                Конгресс через {Math.max(0, s.electionCycle - profile.colony.cycle)} циклов. Места
                перераспределяются по поддержке групп; колонии усиливают пограничную фракцию.
              </p>
              <div className={styles.seats}>
                {FACTIONS.map((f) => (
                  <i
                    key={f.id}
                    title={`${f.name}: ${s.seats[f.id]}`}
                    style={{ width: `${s.seats[f.id]}%`, background: f.color }}
                  />
                ))}
              </div>
              {FACTIONS.map((f) => (
                <div key={f.id} className={styles.faction}>
                  <span style={{ color: f.color }}>
                    {f.name}
                    {s.coalition.includes(f.id) ? ' · коалиция' : ''}
                  </span>
                  <b>
                    {s.seats[f.id]} мест · {s.approval[f.id]}% доверия
                  </b>
                </div>
              ))}
              <p>
                Коалиция влияет на легитимность и доверие. Союз граждан с адмиралтейством (−12) и
                промышленников с пограничьем (−8) несёт идеологический штраф легитимности.
              </p>
              <div className={styles.row}>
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
              </div>
              <button
                disabled={
                  busy ||
                  s.mandate < 15 ||
                  coalition[0] === coalition[1] ||
                  coalition.every((f) => s.coalition.includes(f)) ||
                  !afford(profile, { credits: 15000 })
                }
                onClick={() => onCommand({ op: 'politicalCoalition', factions: coalition })}
              >
                Сформировать коалицию · 15 мандата · 15 000 кредитов
              </button>
            </article>
            <article className={styles.card}>
              <h2>Бюджет и управляемость</h2>
              <p>
                Содержание следующего цикла: <strong>{costText(upkeep)}</strong>.
              </p>
              <p>
                Просроченных бюджетов: {s.arrears}. При нехватке любого ресурса бюджет не
                списывается частично: легитимность −4, недовольство +5, регулярный выпуск получает
                дополнительный штраф 8%. После обеспеченного бюджета просрочка снимается.
                Необеспеченные указы отменяются без возврата и без сброса срока восстановления.
              </p>
              <label>
                Режим финансирования
                <select
                  value={s.budget}
                  disabled={busy || s.mandate < 5}
                  onChange={(e) =>
                    onCommand({
                      op: 'politicalBudget',
                      budget: e.target.value as Politics['budget'],
                    })
                  }
                >
                  {Object.entries(budgetNames).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <small>
                  Изменение стоит 5 мандата. Экономия также повышает целевое недовольство на 15.
                </small>
              </label>
              <p>
                Каждые 12 систем сверх ёмкости: −1% выпуска (до −25%). Недовольство: −0,25% за
                пункт. Совокупный политический штраф не ниже −45%. Государство сохраняется при
                утрате столицы и территорий; герб переносится над оставшимися владениями.
              </p>
              <p>
                Текущие вклады институтов и указов: ёмкость +{mods.capacity}, экономия{' '}
                {mods.efficiency.toFixed(1)}%, устойчивость {mods.cohesion.toFixed(1)}, доверие{' '}
                {mods.approval.toFixed(1)}.
              </p>
            </article>
          </div>
          <article className={styles.card}>
            <h2>Законы и три чтения</h2>
            <p>
              {Object.values(s.laws)
                .map((v) => LAW_NAMES[v])
                .join(' · ')}
            </p>
            <p>
              Высокие налоги: кредиты +12%, гражданское доверие −15, целевое недовольство 25 вместо
              8. Низкие: кредиты −8%, доверие +12. Рынок: кредиты +8%, снабжение −5%, симпатии
              торговли. План: сплавы/компоненты +8%, кредиты −8%, сопротивление торговли. Автономия:
              ёмкость +80 и поддержка колоний. Централизация: ёмкость −40, поддержка флота,
              сопротивление колоний.
            </p>
            {s.proposal ? (
              <p role="status">
                На рассмотрении: {LAW_NAMES[s.proposal.value]}. Чтений{' '}
                {Number(s.proposal.progress.toFixed(2))}/3 ·{' '}
                {lawVotes(s, s.proposal.axis, s.proposal.value)}/100 голосов. Нужны 51 голос и
                легитимность 40. При отсутствии решения за 12 циклов проект отклоняется без возврата
                средств.
              </p>
            ) : (
              <>
                <div className={styles.row}>
                  <label>
                    Область
                    <select
                      value={axis}
                      onChange={(e) => {
                        const a = e.target.value as LawAxis;
                        setAxis(a);
                        setLaw(LAW_OPTIONS[a][0]);
                      }}
                    >
                      <option value="tax">Налоги</option>
                      <option value="economy">Экономическая модель</option>
                      <option value="rights">Права колоний</option>
                    </select>
                  </label>
                  <label>
                    Проект
                    <select value={law} onChange={(e) => setLaw(e.target.value)}>
                      {LAW_OPTIONS[axis].map((v) => (
                        <option key={v} value={v}>
                          {LAW_NAMES[v]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p>
                  Готовы поддержать: {lawVotes(s, axis, law)}/100. Идейные сторонники голосуют за;
                  остальные присоединяются при доверии ≥70. До следующей сессии:{' '}
                  {Math.max(0, s.lawReadyCycle - profile.colony.cycle)} циклов.
                </p>
                <button
                  disabled={
                    busy ||
                    s.mandate < 20 ||
                    s.laws[axis] === law ||
                    profile.colony.cycle < s.lawReadyCycle ||
                    !afford(profile, {
                      credits: 20000 + owned.length * 100,
                      data: 10000,
                    })
                  }
                  onClick={() => onCommand({ op: 'politicalLaw', axis, value: law })}
                >
                  Внести проект · 20 мандата · {20000 + owned.length * 100} кредитов · 10 000
                  исследований
                </button>
              </>
            )}
          </article>
          <article className={styles.card}>
            <h2>Государственные указы</h2>
            <p>
              Одновременно не более трёх. Срок — 6 циклов, повторный запуск через 18 циклов после
              начала. Досрочная отмена не возвращает стоимость. Мандат — 25; запуск: 30 000 кредитов
              + (30 000 + 50 × системы) целевого ресурса. Ежесменное содержание: 3 × системы
              целевого ресурса, для академии — 20 × системы кредитов.
            </p>
            <div className={styles.edicts}>
              {(Object.entries(EDICTS) as [Edict, (typeof EDICTS)[Edict]][]).map(([id, e]) => {
                const active = s.edicts.find((x) => x.id === id),
                  wait = Math.max(0, (s.edictReady[id] ?? 0) - profile.colony.cycle),
                  effect =
                    id === 'relief'
                      ? 'Устойчивость +12'
                      : id === 'industry'
                        ? 'Компоненты +8%'
                        : id === 'science'
                          ? 'Исследования +8%'
                          : id === 'frontier'
                            ? 'Ёмкость +80'
                            : id === 'unity'
                              ? 'Доверие +8'
                              : 'Экономия содержания +8%';
                return (
                  <div key={id}>
                    <strong>{e.name}</strong>
                    <p>
                      {effect} · ресурс: {RESOURCE_NAMES[e.resource].toLowerCase()}
                    </p>
                    <button
                      disabled={
                        busy ||
                        (!active &&
                          (s.mandate < 25 ||
                            s.edicts.length >= 3 ||
                            wait > 0 ||
                            !afford(profile, edictCost(id, owned.length))))
                      }
                      onClick={() =>
                        onCommand({
                          op: 'politicalEdict',
                          edict: id,
                          enabled: !active,
                        })
                      }
                    >
                      {active
                        ? `Отменить · осталось ${active.until - profile.colony.cycle}`
                        : wait
                          ? `Восстановление ${wait} циклов`
                          : 'Ввести указ'}
                    </button>
                  </div>
                );
              })}
            </div>
          </article>
          {s.petition && (
            <article className={styles.crisis}>
              <h2>Обращение: {FACTIONS.find((f) => f.id === s.petition!.faction)!.name}</h2>
              <p>
                Ответ через {Math.max(0, s.petition.due - profile.colony.cycle)} циклов. Инвестиция:{' '}
                {owned.length * 200} кредитов + {owned.length * 100}{' '}
                {RESOURCE_NAMES[s.petition.resource].toLowerCase()}. Доверие +20, легитимность +8,
                недовольство −12. Компромисс: 30 мандата, доверие +8, недовольство −5. Отказ или
                истечение срока: доверие −12, недовольство +10.
              </p>
              <div className={styles.row}>
                <button
                  disabled={
                    busy ||
                    !afford(profile, {
                      credits: owned.length * 200,
                      [s.petition.resource]: owned.length * 100,
                    })
                  }
                  onClick={() => onCommand({ op: 'politicalPetition', choice: 'invest' })}
                >
                  Финансировать
                </button>
                <button
                  disabled={busy || s.mandate < 30}
                  onClick={() => onCommand({ op: 'politicalPetition', choice: 'mediate' })}
                >
                  Переговоры · 30 мандата
                </button>
                <button
                  disabled={busy}
                  onClick={() => onCommand({ op: 'politicalPetition', choice: 'refuse' })}
                >
                  Отказать
                </button>
              </div>
            </article>
          )}
          <details>
            <summary>Журнал государства · {s.log.length}</summary>
            <ol className={styles.log}>
              {s.log.map((e, i) => (
                <li key={i}>
                  <b>Цикл {e.cycle}</b> {e.text}
                </li>
              ))}
            </ol>
          </details>
        </>
      ) : null}
    </section>
  );
}
