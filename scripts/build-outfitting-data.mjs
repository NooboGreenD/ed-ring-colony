#!/usr/bin/env node
/**
 * Сборка справочника верфи (`public/data/outfitting.json`).
 *
 * Источник цифр — открытый набор данных Coriolis (`EDCD/coriolis-data`): тот
 * же, на котором работает coriolis.io. Мы не тянем его в зависимости и не
 * ходим за ним в рантайме: скрипт один раз перекладывает нужные поля в
 * компактный JSON, который отдаётся статикой и кешируется браузером.
 *
 * Запуск:
 *   node scripts/build-outfitting-data.mjs                 # скачает архив с GitHub
 *   node scripts/build-outfitting-data.mjs /path/coriolis-data   # из локальной копии
 *
 * Что выкидывается: внутренние идентификаторы Frontier/EDDB, англоязычные
 * описания и символы — они не нужны ни калькулятору, ни интерфейсу, а вес
 * файла определяет скорость открытия страницы.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'data', 'outfitting.json');
const EFFECTS = join(ROOT, 'scripts', 'data', 'experimental-effects.json');
const FACTORY = join(ROOT, 'scripts', 'data', 'factory-modules.json');
/**
 * Проверенные обновления справочника, по файлу на игровое обновление: корабли,
 * модули, которых нет в наборе Coriolis, и точные внутренние имена Frontier.
 * Порядок важен: более новый файл применяется последним.
 */
const SHIP_UPDATES = [
  join(ROOT, 'scripts', 'data', 'ship-update-20261020.json'),
  join(ROOT, 'scripts', 'data', 'ship-update-20260428-lynx.json'),
  join(ROOT, 'scripts', 'data', 'ship-update-copperhead.json'),
];
const EXTRA_BLUEPRINTS = join(ROOT, 'scripts', 'data', 'extra-blueprints.json');
const REPO = 'https://github.com/EDCD/coriolis-data.git';

/** Сопротивления Coriolis хранит в процентных пунктах, у нас везде доли. */
const RESISTANCES = new Set(['kinres', 'thermres', 'explres', 'causres']);

/** Поля, которые в наш справочник не попадают. */
const DROP = new Set(['edID', 'eddbID', 'ukDiscript', 'ukName', 'eddbCategory', 'uuid']);

/** Русские названия групп модулей и их раздел на странице. */
const GROUPS = {
  // Основные (core internals)
  pp: { name: 'Реактор', short: 'реактор', category: 'core' },
  t: { name: 'Двигатели', short: 'двигатели', category: 'core' },
  fsd: { name: 'Гипердвигатель (FSD)', short: 'FSD', category: 'core' },
  ls: { name: 'Жизнеобеспечение', short: 'жизнеобеспечение', category: 'core' },
  pd: { name: 'Распределитель питания', short: 'распределитель', category: 'core' },
  s: { name: 'Сенсоры', short: 'сенсоры', category: 'core' },
  ft: { name: 'Топливный бак', short: 'бак', category: 'core' },
  // Опциональные
  am: { name: 'Ремонтный модуль (AFMU)', category: 'internal' },
  bsg: { name: 'Bi-Weave щит', category: 'internal' },
  cr: { name: 'Грузовой отсек', category: 'internal' },
  crl: { name: 'Грузовой отсек (большой)', category: 'internal' },
  cc: { name: 'Контроллер сборщиков', category: 'internal' },
  dc: { name: 'Стыковочный компьютер', category: 'internal' },
  dtl: { name: 'Контроллер дезактивации', category: 'internal' },
  fh: { name: 'Ангар истребителей', category: 'internal' },
  fi: { name: 'Интердиктор FSD', category: 'internal' },
  fs: { name: 'Топливозаборник', category: 'internal' },
  fx: { name: 'Контроллер перекачки топлива', category: 'internal' },
  hb: { name: 'Контроллер взлома люков', category: 'internal' },
  hr: { name: 'Усиление корпуса', category: 'internal' },
  mahr: { name: 'Мета-сплав: усиление корпуса', category: 'internal' },
  mlc: { name: 'Универсальный контроллер дронов', category: 'internal' },
  mrp: { name: 'Защита модулей', category: 'internal' },
  pv: { name: 'Ангар SRV', category: 'internal' },
  psg: { name: 'Призматический щит', category: 'internal' },
  pc: { name: 'Контроллер разведчиков', category: 'internal' },
  pce: { name: 'Каюты: эконом', category: 'internal' },
  pci: { name: 'Каюты: бизнес', category: 'internal' },
  pcm: { name: 'Каюты: первый класс', category: 'internal' },
  pcq: { name: 'Каюты: люкс', category: 'internal' },
  rf: { name: 'Обогатитель', category: 'internal' },
  scb: { name: 'Батарея щита (SCB)', category: 'internal' },
  sg: { name: 'Генератор щита', category: 'internal' },
  ss: { name: 'Детальный сканер (DSS)', category: 'internal' },
  rpl: { name: 'Контроллер ремонтных дронов', category: 'internal' },
  rcpl: { name: 'Контроллер разведдронов', category: 'internal' },
  rsl: { name: 'Контроллер исследовательских дронов', category: 'internal' },
  gsrp: { name: 'Стражи: усиление щита', category: 'internal' },
  gfsb: { name: 'Стражи: ускоритель FSD', category: 'internal' },
  ghrp: { name: 'Стражи: усиление корпуса', category: 'internal' },
  gmrp: { name: 'Стражи: защита модулей', category: 'internal' },
  sua: { name: 'Помощник суперкруиза', category: 'internal' },
  ews: { name: 'Стабилизатор экспериментальных орудий', category: 'internal' },
  pas: { name: 'Комплект планетарной посадки', category: 'internal' },
  mm: { name: 'Пустой слот', category: 'internal' },
  // Орудия
  pl: { name: 'Импульсный лазер', category: 'hardpoint' },
  ul: { name: 'Очередной лазер', category: 'hardpoint' },
  bl: { name: 'Лучевой лазер', category: 'hardpoint' },
  mc: { name: 'Мультипушка', category: 'hardpoint' },
  advmc: { name: 'Мультипушка (улучшенная)', category: 'hardpoint' },
  axmc: { name: 'AX мультипушка', category: 'hardpoint' },
  axmce: { name: 'AX мультипушка (улучшенная)', category: 'hardpoint' },
  c: { name: 'Пушка', category: 'hardpoint' },
  fc: { name: 'Картечница', category: 'hardpoint' },
  rfl: { name: 'Зенитная установка', category: 'hardpoint' },
  rg: { name: 'Рельсотрон', category: 'hardpoint' },
  pa: { name: 'Плазменный ускоритель', category: 'hardpoint' },
  mr: { name: 'Ракетная установка', category: 'hardpoint' },
  amr: { name: 'Ракеты (улучшенные)', category: 'hardpoint' },
  axmr: { name: 'AX ракеты', category: 'hardpoint' },
  axmre: { name: 'AX ракеты (улучшенные)', category: 'hardpoint' },
  tp: { name: 'Торпедный пилон', category: 'hardpoint' },
  ntp: { name: 'Торпеды с нанитами', category: 'hardpoint' },
  nl: { name: 'Минный постановщик', category: 'hardpoint' },
  ml: { name: 'Добывающий лазер', category: 'hardpoint' },
  abl: { name: 'Абразивный бластер', category: 'hardpoint' },
  scl: { name: 'Сейсмический заряд', category: 'hardpoint' },
  sdm: { name: 'Подповерхностная ракета', category: 'hardpoint' },
  mvr: { name: 'Добывающий репитер', category: 'hardpoint' },
  gpc: { name: 'Стражи: плазменный заряжатель', category: 'hardpoint' },
  ggc: { name: 'Стражи: гаусс-пушка', category: 'hardpoint' },
  gsc: { name: 'Стражи: осколочная пушка', category: 'hardpoint' },
  tbsc: { name: 'Шоковая пушка', category: 'hardpoint' },
  tbem: { name: 'Ферментные ракеты', category: 'hardpoint' },
  tbrfl: { name: 'Флешетная установка', category: 'hardpoint' },
  mh: { name: 'Пустой пилон', category: 'hardpoint' },
  // Утилиты (класс 0)
  sb: { name: 'Усилитель щита', category: 'utility' },
  ch: { name: 'Отражатель (chaff)', category: 'utility' },
  ec: { name: 'РЭБ (ECM)', category: 'utility' },
  hs: { name: 'Теплоотвод', category: 'utility' },
  po: { name: 'Турель ПРО', category: 'utility' },
  cs: { name: 'Сканер манифеста', category: 'utility' },
  kw: { name: 'Сканер ордеров', category: 'utility' },
  ws: { name: 'Сканер следов FSD', category: 'utility' },
  pwa: { name: 'Импульсный анализатор', category: 'utility' },
  sfn: { name: 'Нейтрализатор поля', category: 'utility' },
  xs: { name: 'Ксено-сканер', category: 'utility' },
  csl: { name: 'Каустический теплоотвод', category: 'utility' },
};

function sourceDir() {
  const argument = process.argv[2];
  if (argument && existsSync(argument)) return { dir: argument, temporary: null };
  const dir = mkdtempSync(join(tmpdir(), 'coriolis-data-'));
  execFileSync('git', ['clone', '--depth', '1', '--quiet', REPO, dir], { stdio: 'inherit' });
  return { dir, temporary: dir };
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Оставить только поля, нужные калькулятору и интерфейсу. */
function slim(record) {
  const out = {};
  for (const [key, value] of Object.entries(record)) {
    if (DROP.has(key)) continue;
    if (value === null || value === undefined) continue;
    out[key] = value;
  }
  if (!out.name && record.ukName) out.name = record.ukName;
  // Внутреннее имя Frontier нужно целиком: по нему узнаётся `Loadout` из
  // журнала и собирается выгрузка в SLEF. Обёртку `$…_name;` снимаем.
  if (out.symbol) out.symbol = String(out.symbol).replace(/^\$/, '').replace(/_name;?$/i, '');
  return out;
}

function collectModules(dir) {
  const modules = {};
  for (const section of ['standard', 'internal', 'hardpoints']) {
    const base = join(dir, 'modules', section);
    for (const file of readdirSync(base)) {
      if (!file.endsWith('.json')) continue;
      const data = readJson(join(base, file));
      for (const [group, list] of Object.entries(data)) {
        if (!Array.isArray(list)) continue;
        // Топливный бак есть и в «основных», и в «опциональных» — это один
        // и тот же модуль, поэтому объединяем по id.
        const target = modules[group] ?? (modules[group] = []);
        const known = new Set(target.map((item) => item.id));
        for (const item of list) {
          if (known.has(item.id)) continue;
          target.push(slim(item));
        }
      }
    }
  }
  for (const list of Object.values(modules)) {
    list.sort((left, right) => (left.class - right.class) || String(left.rating).localeCompare(String(right.rating)));
  }
  return modules;
}

function collectShips(dir) {
  const ships = {};
  const base = join(dir, 'ships');
  for (const file of readdirSync(base)) {
    if (!file.endsWith('.json')) continue;
    const data = readJson(join(base, file));
    for (const [id, ship] of Object.entries(data)) {
      ships[id] = {
        id,
        properties: ship.properties,
        retailCost: ship.retailCost,
        bulkheads: (ship.bulkheads ?? []).map(slim),
        slots: ship.slots,
        defaults: ship.defaults,
      };
    }
  }
  return ships;
}

/**
 * Экспериментальные эффекты: справочник Coriolis знает только их названия, а
 * числовые поправки лежат отдельно в `modifierActions.json`. Пять эффектов там
 * отсутствуют, у нескольких цифры устарели — недостающее и уточнения держим в
 * `scripts/data/experimental-effects.json` (сверено с EDSY). Оттуда же берём
 * `kind` (ключ перевода) и `tag` (боевой эффект без числового выражения).
 */
function buildSpecials(specials, modifierActions) {
  const overlay = readJson(EFFECTS).effects ?? {};
  const result = {};
  for (const [id, special] of Object.entries(specials)) {
    const curated = overlay[id];
    if (!curated) throw new Error(`Нет описания эффекта ${id} в scripts/data/experimental-effects.json`);
    const features = {};
    for (const [property, value] of Object.entries(modifierActions[id] ?? {})) {
      features[property] = RESISTANCES.has(property) ? round(value / 100) : value;
    }
    // Значения из нашего файла приоритетнее: они сверены с игрой через EDSY.
    Object.assign(features, curated.features ?? {});
    const ordered = {};
    for (const property of Object.keys(features).sort()) ordered[property] = features[property];
    result[id] = {
      name: special.name,
      kind: curated.kind,
      ...(curated.tag ? { tag: curated.tag } : {}),
      features: ordered,
      components: special.components ?? {},
    };
  }
  const missing = Object.keys(overlay).filter((id) => !result[id]);
  if (missing.length) console.warn(`Лишние эффекты в overlay (нет в coriolis-data): ${missing.join(', ')}`);
  return result;
}

/**
 * Coriolis не перечисляет эффекты у некоторых групп (например, у ракетных
 * установок их нет вовсе, хотя в игре они есть). Списки для таких групп
 * держим у себя — они сверены с EDSY.
 */
function addMissingSpecialLists(moduleBlueprints, specials) {
  const extra = readJson(EFFECTS).extraSpecials ?? {};
  for (const [group, ids] of Object.entries(extra)) {
    const entry = moduleBlueprints[group];
    if (!entry) {
      console.warn(`extraSpecials: нет группы ${group}`);
      continue;
    }
    const known = ids.filter((id) => {
      if (specials[id]) return true;
      console.warn(`extraSpecials: нет эффекта ${id}`);
      return false;
    });
    entry.specials = [...new Set([...(entry.specials ?? []), ...known])];
  }
}

const round = (value) => Math.round(value * 1e6) / 1e6;

/**
 * Заводская настройка и MercGear (`scripts/data/factory-modules.json`).
 *
 *  * `fixes` правит уже существующие `preEngineered`-блоки Coriolis (у четырёх
 *    модулей там стоит уровень 1, хотя их же описание говорит про 5);
 *  * `mercRefs` помечает модули, которые продаются ещё и за Merc Coin: флаг
 *    `merc`, официальное английское имя и цена в жетонах, если она известна;
 *  * `modules` добавляет MercGear, которого в Coriolis нет: модуль собирается
 *    из стокового (`base`) и получает заводской `preEngineered`-блок.
 */
function applyFactory(modules, blueprints, modifications) {
  const file = readJson(FACTORY);
  const byRef = (ref) => {
    const [group, id] = String(ref).split(':');
    return (modules[group] ?? []).find((module) => module.id === id) ?? null;
  };

  for (const [ref, patch] of Object.entries(file.fixes ?? {})) {
    const module = byRef(ref);
    if (!module?.preEngineered) throw new Error(`factory-modules: нет preEngineered у ${ref}`);
    const { note, ...fields } = patch;
    module.preEngineered = { ...module.preEngineered, ...fields };
    if (note) module.factoryNote = note;
  }

  for (const [ref, meta] of Object.entries(file.mercRefs ?? {})) {
    const module = byRef(ref);
    if (!module) throw new Error(`factory-modules: нет модуля ${ref}`);
    module.merc = true;
    if (meta.name) {
      module.sourceName = module.name;
      module.name = meta.name;
    }
    if (typeof meta.coins === 'number') module.coins = meta.coins;
  }

  for (const entry of file.modules ?? []) {
    const list = modules[entry.group] ?? (modules[entry.group] = []);
    if (list.some((module) => module.id === entry.id)) {
      throw new Error(`factory-modules: id ${entry.group}:${entry.id} уже занят`);
    }
    const base = list.find((module) => module.id === entry.base);
    if (!base) throw new Error(`factory-modules: нет базового модуля ${entry.group}:${entry.base}`);
    const pre = entry.preEngineered ?? {};
    for (const id of pre.blueprints ?? []) {
      if (!blueprints[id]) throw new Error(`factory-modules: нет чертежа ${id} (${entry.name})`);
    }
    for (const property of Object.keys(pre.features ?? {})) {
      if (!modifications[property]) throw new Error(`factory-modules: нет правила для поля ${property} (${entry.name})`);
    }
    const module = {
      ...base,
      id: entry.id,
      name: entry.name,
      // MercGear покупается за жетоны, а не за кредиты: цена в справочнике
      // не хранится (в FDev ID её нет), поэтому 0 — «смотри Merc Coin».
      cost: 0,
      merc: true,
      preEngineered: { ...pre },
      sourceName: base.name ?? base.id,
    };
    if (typeof entry.coins === 'number') module.coins = entry.coins;
    list.push(module);
  }

  for (const list of Object.values(modules)) {
    list.sort((left, right) => (left.class - right.class) || String(left.rating).localeCompare(String(right.rating)));
  }
  return modules;
}

/**
 * Чертежи, которых нет в наборе Coriolis (`scripts/data/extra-blueprints.json`).
 *
 * Сейчас это единственный чертёж — `FuelScoop_Efficiency` («Scoop rate
 * enhanced»): в игре он есть и приходит в журнале ровно с этим именем, а в
 * `modifications/blueprints.json` у топливозаборника лежит только «Shielded».
 * Без записи в справочнике живой `Loadout` давал «чертёж не распознан», и
 * дальность считалась без доработки.
 *
 * Данные источника главнее: если Coriolis однажды опишет тот же чертёж сам,
 * наша запись просто не применяется.
 */
function applyExtraBlueprints(blueprints, moduleBlueprints) {
  const file = readJson(EXTRA_BLUEPRINTS);
  for (const [group, entries] of Object.entries(file.groups ?? {})) {
    const target = moduleBlueprints[group] ?? (moduleBlueprints[group] = { blueprints: {} });
    target.blueprints ??= {};
    for (const [id, extra] of Object.entries(entries)) {
      if (blueprints[id] && target.blueprints[id]) continue;
      const trimmed = {};
      const indexed = {};
      for (const [grade, info] of Object.entries(extra.grades ?? {})) {
        trimmed[grade] = { features: info.features ?? {}, components: info.components ?? {} };
        indexed[grade] = {
          engineers: extra.engineers?.[grade] ?? [],
          features: info.features ?? {},
          components: info.components ?? {},
        };
      }
      if (!Object.keys(trimmed).length) throw new Error(`extra-blueprints: у ${id} нет уровней`);
      blueprints[id] = { grades: trimmed };
      target.blueprints[id] = { grades: indexed };
    }
  }
}

/**
 * Наложить проверенные обновления кораблей и модулей из EDSY поверх набора
 * Coriolis: по файлу на игровое обновление, от старого к новому.
 */
function applyShipUpdate(ships, modules) {
  const applied = [];
  for (const file of SHIP_UPDATES) applied.push(applyShipUpdateFile(ships, modules, file));
  return applied;
}

function applyShipUpdateFile(ships, modules, file) {
  const patch = readJson(file);
  for (const [id, entry] of Object.entries(patch.ships ?? {})) {
    const current = ships[id];
    if (current) {
      current.properties = { ...current.properties, ...entry.properties };
      current.retailCost = entry.retailCost;
      if (entry.bulkheads) current.bulkheads = entry.bulkheads;
      current.slots = entry.slots;
      current.defaults = entry.defaults;
    } else {
      if (entry.id !== id || !entry.bulkheads?.length) {
        throw new Error(`ship-update: некорректная новая запись корабля ${id}`);
      }
      ships[id] = entry;
    }
  }

  for (const entry of patch.modules ?? []) {
    const list = modules[entry.grp] ?? (modules[entry.grp] = []);
    if (list.some((module) => module.id === entry.id)) {
      throw new Error(`ship-update: ID модуля ${entry.grp}:${entry.id} уже занят`);
    }
    list.push(entry);
  }
  for (const update of patch.moduleUpdates ?? []) {
    const list = modules[update.grp] ?? [];
    const matches = list.filter((module) => module.class === update.class && module.rating === update.rating);
    if (matches.length !== 1) {
      throw new Error(`ship-update: ожидался один модуль ${update.grp} ${update.class}${update.rating}, найдено ${matches.length}`);
    }
    Object.assign(matches[0], update);
  }

  for (const [group, list] of Object.entries(modules)) {
    for (const module of list) {
      if (module.ships && module.ships.some((id) => !ships[id])) {
        throw new Error(`ship-update: ограничение корабля у ${group}:${module.id} ссылается на неизвестный корабль`);
      }
    }
    list.sort((left, right) => (left.class - right.class) || String(left.rating).localeCompare(String(right.rating)));
  }
  applySymbols(modules, patch.symbols ?? {});
  return patch;
}

/**
 * Точное внутреннее имя Frontier для модуля (`группа:id` → `Int_…`/`Hpt_…`).
 *
 * Нужно там, где правило имени не работает или ошибается: Mk II модули,
 * многофункциональные контроллеры дронов, награды за общественные цели.
 * Без имени живой `Loadout` не узнаётся, а выгрузка в SLEF подставляет
 * обычный модуль того же класса — то есть молча врёт.
 */
function applySymbols(modules, symbols) {
  for (const [ref, symbol] of Object.entries(symbols)) {
    const index = ref.indexOf(':');
    const group = ref.slice(0, index);
    const id = ref.slice(index + 1);
    const module = (modules[group] ?? []).find((item) => item.id === id);
    if (!module) throw new Error(`символы: нет модуля ${ref}`);
    if (module.symbol && module.symbol !== symbol) {
      throw new Error(`символы: у ${ref} уже есть другой символ (${module.symbol})`);
    }
    module.symbol = symbol;
  }
}

function main() {
  const { dir, temporary } = sourceDir();
  try {
    const modules = collectModules(dir);
    const ships = collectShips(dir);
    const blueprints = readJson(join(dir, 'modifications', 'blueprints.json'));
    const moduleBlueprints = readJson(join(dir, 'modifications', 'modules.json'));
    const specials = readJson(join(dir, 'modifications', 'specials.json'));
    const modifications = readJson(join(dir, 'modifications', 'modifications.json'));
    const modifierActions = readJson(join(dir, 'modifications', 'modifierActions.json'));

    // Чертёж из игры, которого нет в наборе Coriolis, — до подсчёта инженеров,
    // чтобы он попал и в их карту.
    applyExtraBlueprints(blueprints, moduleBlueprints);

    // Инженеры в обратную сторону: кто какой чертёж и до какого уровня может.
    const engineers = {};
    for (const [group, entry] of Object.entries(moduleBlueprints)) {
      for (const [blueprint, info] of Object.entries(entry.blueprints ?? {})) {
        for (const [grade, gradeInfo] of Object.entries(info.grades ?? {})) {
          for (const engineer of gradeInfo.engineers ?? []) {
            const person = engineers[engineer] ?? (engineers[engineer] = {});
            const key = `${group}:${blueprint}`;
            person[key] = Math.max(person[key] ?? 0, Number(grade));
          }
        }
      }
    }

    // Чертежи без описания составляющих: материалы нужны, названия — нет.
    const trimmedBlueprints = {};
    for (const [name, blueprint] of Object.entries(blueprints)) {
      const grades = {};
      for (const [grade, info] of Object.entries(blueprint.grades ?? {})) {
        grades[grade] = { features: info.features ?? {}, components: info.components ?? {} };
      }
      trimmedBlueprints[name] = { grades };
    }

    const trimmedSpecials = buildSpecials(specials, modifierActions);
    addMissingSpecialLists(moduleBlueprints, trimmedSpecials);
    applyFactory(modules, trimmedBlueprints, modifications);
    const shipUpdates = applyShipUpdate(ships, modules);

    const payload = {
      version: 1,
      generatedAt: new Date().toISOString(),
      source: `EDCD/coriolis-data + EDSY ${shipUpdates.map((patch) => patch.source?.gameUpdate).filter(Boolean).join(' + ')}`,
      groups: GROUPS,
      ships,
      modules,
      blueprints: trimmedBlueprints,
      moduleBlueprints,
      specials: trimmedSpecials,
      modifications,
      engineers,
    };

    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify(payload));
    const size = (readFileSync(OUT).length / 1024).toFixed(0);
    console.log(`Справочник верфи собран: ${OUT} (${size} КБ, кораблей ${Object.keys(ships).length}, групп модулей ${Object.keys(modules).length})`);
  } finally {
    if (temporary) rmSync(temporary, { recursive: true, force: true });
  }
}

main();
