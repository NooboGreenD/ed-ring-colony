import type { Empire, PublicSector, empireProduction } from './colonialGalaxy.ts';
import { GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
import { politicalCapacityBreakdown, politicalUpkeep } from './colonialPolitics.ts';
import { activeMegaSites, megaLimits } from './colonialStateMegas.ts';
import { OUTPOST_MODULES } from './colonialOutposts.ts';
import type { Resource } from './colonialGame.ts';

export type RealmEconomy = ReturnType<typeof empireProduction>;
export type RealmNotice = {
  id: string;
  level: 'warning' | 'critical';
  title: string;
  detail: string;
  target: 'council' | 'tree' | 'map';
  sector?: number;
};
/** Read-only snapshot. No enemy manifests, guessed attack probabilities or synthetic history. */
export function realmIntel(p: Empire, sectors: PublicSector[], economy?: RealmEconomy | null) {
  const own = sectors.filter((s) => s.relation === 'own');
  const ids = new Set(own.map((s) => s.id));
  const known = new Map(sectors.map((s) => [s.id, s]));
  const capacity = politicalCapacityBreakdown(p, own.length);
  const excess = Math.max(0, own.length - capacity.total);
  const border = own.filter((s) => GALAXY_NEIGHBORS[s.id].some((id) => !ids.has(id)));
  const contacts = new Set<number>();
  for (const s of own)
    for (const id of GALAXY_NEIGHBORS[s.id]) {
      const neighbor = known.get(id);
      if (neighbor?.relation === 'rival' || neighbor?.pirate) contacts.add(id);
    }
  const watch = border
    .filter((s) => s.garrison < 3)
    .sort((a, b) => a.garrison - b.garrison || a.id - b.id);
  const infrastructure = [1, 2, 3].map(
    (level) => own.filter((s) => (s.development ?? 1) === level).length,
  );
  const districts = Object.keys(OUTPOST_MODULES).map((key) => ({
    key: key as keyof typeof OUTPOST_MODULES,
    ...OUTPOST_MODULES[key as keyof typeof OUTPOST_MODULES],
    count: own.filter((s) => (p.outposts?.[s.id]?.[key as keyof typeof OUTPOST_MODULES] ?? 0) > 0)
      .length,
    ranks: own.reduce(
      (n, s) => n + (p.outposts?.[s.id]?.[key as keyof typeof OUTPOST_MODULES] ?? 0),
      0,
    ),
  }));
  const sites = Object.entries(p.megaprojects?.sites ?? {}).filter(([id]) => ids.has(Number(id)));
  const active = activeMegaSites(p, own);
  const notices: RealmNotice[] = [];
  const add = (notice: RealmNotice) => notices.push(notice);
  const state = p.politics;
  if (state && !ids.has(state.capital))
    add({
      id: 'capital',
      level: 'critical',
      title: 'Столица вне контроля',
      detail: 'Статус основан на текущих владениях. Прогресс державы сохранён.',
      target: 'map',
      sector: state.capital,
    });
  if (state?.arrears)
    add({
      id: 'arrears',
      level: 'critical',
      title: 'Задолженность бюджета',
      detail: `Неоплаченных циклов: ${state.arrears}. Проверьте содержание и доступные ресурсы.`,
      target: 'council',
    });
  if (state && state.legitimacy < 30)
    add({
      id: 'legitimacy',
      level: 'critical',
      title: 'Реформы приостановлены',
      detail: 'Легитимность ниже 30: новые реформы недоступны.',
      target: 'council',
    });
  if (state && state.unrest >= 40)
    add({
      id: 'unrest',
      level: 'warning',
      title: 'Высокое недовольство',
      detail: `Недовольство ${state.unrest}%. Оно снижает регулярный выпуск.`,
      target: 'council',
    });
  if (excess)
    add({
      id: 'capacity',
      level: 'warning',
      title: 'Перегрузка управления',
      detail: `Сверх ёмкости: ${excess} систем. Развивайте государственное устройство и представительство колоний.`,
      target: 'tree',
    });
  if (state?.petition)
    add({
      id: 'petition',
      level: 'warning',
      title: 'Обращение требует ответа',
      detail: `До решения: ${Math.max(0, state.petition.due - p.colony.cycle)} циклов.`,
      target: 'council',
    });
  if (watch.length)
    add({
      id: 'border',
      level: 'warning',
      title: 'Слабые пограничные гарнизоны',
      detail: `${watch.length} систем с гарнизоном ниже 3. Это рекомендация по укреплению, не обнаруженная атака.`,
      target: 'map',
      sector: watch[0].id,
    });
  if (p.colony.integrity < 40)
    add({
      id: 'integrity',
      level: 'critical',
      title: 'Повреждена домашняя колония',
      detail: `Целостность ${p.colony.integrity}%. Часть операций недоступна до ремонта.`,
      target: 'map',
    });
  if (economy) {
    const deficits = (Object.keys(economy.net) as Resource[]).filter((k) => economy.net[k] < 0);
    if (deficits.length)
      add({
        id: 'deficit',
        level: 'warning',
        title: 'Отрицательный баланс ресурсов',
        detail:
          'В сводке экономики показаны ресурсы с расходом выше ожидаемого дохода. События и переполнение могут изменить итог.',
        target: 'council',
      });
  }
  return {
    own,
    capacity,
    excess,
    border: border.length,
    contacts: contacts.size,
    watch,
    infrastructure,
    fortified: own.filter((s) => s.garrison >= 3).length,
    garrisons: own.reduce((n, s) => n + s.garrison, 0),
    districts,
    megas: {
      total: sites.length,
      ready: sites.filter(([, s]) => s.ready).length,
      operational: sites.filter(
        ([id, s]) =>
          s.ready && s.enabled && active.has(Number(id)) && s.lastStatus === 'operational',
      ).length,
      building: sites.filter(([, s]) => !s.ready).length,
      limits: megaLimits(own.length),
    },
    upkeep: politicalUpkeep(p, own.length),
    notices: notices.sort(
      (a, b) => Number(b.level === 'critical') - Number(a.level === 'critical'),
    ),
  };
}
