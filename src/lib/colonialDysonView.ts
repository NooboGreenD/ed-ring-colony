import { TECH, technologyCost, type Empire } from './colonialGalaxy.ts';
import { BUILDINGS, RESOURCE_NAMES, type Resource } from './colonialGame.ts';
import {
  DYSON_REQUIRED,
  DYSON_STAGES,
  dysonBonus,
  dysonPower,
  dysonReady,
} from './colonialMegastructures.ts';
import { researchDependencies } from './colonialResearchRules.ts';

/** Presentation only: never mutates investments, stock, research or economic forecasts. */
export function dysonProject(p: Empire) {
  const d = p.colony.dyson ?? { stage: 0, invested: {} };
  const next = DYSON_STAGES[d.stage];
  const requirements = DYSON_REQUIRED.map((kind) => {
    const level = Math.max(
      0,
      ...p.colony.sites.map((b, i) => (b === kind ? p.colony.levels[i] : 0)),
    );
    return { kind, level, ready: level >= 5, name: BUILDINGS[kind].name };
  });
  const rows = next
    ? (Object.entries(next.cost) as [Resource, number][]).map(([resource, total]) => {
        const paid = d.invested[resource] ?? 0,
          left = Math.max(0, total - paid),
          stock = p.colony.stock[resource];
        return {
          resource,
          total,
          paid,
          left,
          stock,
          percent: Math.min(100, (paid / total) * 100),
          max: Math.max(0, Math.min(left, stock, 100000)),
          transfers: Math.ceil(left / 100000),
        };
      })
    : [];
  const ready = dysonReady(p.colony),
    studied = !!p.tech.dyson;
  const missing = requirements.filter((r) => !r.ready);
  const researchCost = technologyCost('dyson', 0);
  const researchReasons = [
    ...(studied ? ['Звёздная инженерия уже изучена.'] : []),
    ...(!ready ? [`Нужен V уровень: ${missing.map((r) => r.name.toLowerCase()).join(', ')}.`] : []),
    ...researchDependencies('dyson', 1)
      .filter((d) => (p.tech[d.tech] ?? 0) < d.rank)
      .map((d) => `Требуется: ${TECH[d.tech].name} · ранг ${d.rank}.`),
    ...(p.colony.stock.credits < researchCost.credits
      ? [`Нужно ${researchCost.credits} кредитов для исследования.`]
      : []),
    ...(p.colony.stock.data < researchCost.data
      ? [`Нужно ${researchCost.data} исследований для исследования.`]
      : []),
  ];
  return {
    stage: d.stage,
    complete: !next,
    next,
    requirements,
    ready,
    studied,
    researchCost,
    researchReasons,
    rows,
    power: dysonPower(p.colony),
    bonus: dysonBonus(p.colony),
    multiplier: 1 + dysonBonus(p.colony) / 100,
    // A mean of normalized material shares, NOT a sum of unlike resources or a time estimate.
    fundingPercent: rows.length ? rows.reduce((sum, r) => sum + r.percent, 0) / rows.length : 100,
    paidMaterials: rows.filter((r) => r.left === 0).length,
    fundingReasons: !next
      ? ['Все пять этапов уже завершены.']
      : [
          ...(!studied ? ['Сначала изучите звёздную инженерию.'] : []),
          ...(!ready ? ['Для новых вкладов нужны все пять производств V уровня.'] : []),
        ],
  };
}
export function dysonContribution(p: Empire, resource: Resource, rawAmount: number | string) {
  const project = dysonProject(p),
    row = project.rows.find((r) => r.resource === resource);
  const amount = typeof rawAmount === 'string' ? Number(rawAmount) : rawAmount;
  const reasons = [...project.fundingReasons];
  if (project.next) {
    if (!row) reasons.push('Этот ресурс не входит в смету этапа.');
    else {
      if (!row.left) reasons.push('Этот материал уже полностью оплачен.');
      if (!row.stock && row.left)
        reasons.push(`На складе нет ресурса «${RESOURCE_NAMES[resource]}».`);
      if (!Number.isSafeInteger(amount) || amount < 1)
        reasons.push('Введите положительное целое число.');
      else if (amount > 100000)
        reasons.push('Не более 100 000 за один вклад. Остаток вносится частями.');
      else if (amount > row.left && row.left)
        reasons.push(`Осталось оплатить ${row.left.toLocaleString('ru-RU')}. Переплата запрещена.`);
      else if (amount > row.stock && row.stock)
        reasons.push(`На складе только ${row.stock.toLocaleString('ru-RU')}.`);
    }
  }
  const valid = reasons.length === 0;
  return {
    amount,
    row,
    max: row?.max ?? 0,
    reasons,
    valid,
    afterStock: valid && row ? row.stock - amount : null,
    afterPaid: valid && row ? row.paid + amount : null,
    completesStage:
      valid &&
      !!row &&
      amount === row.left &&
      project.rows.every((r) => r.resource === resource || r.left === 0),
  };
}
