'use client';
import { PERKS, skillPoints, type GameProfile, type Perk } from '@/lib/colonialGameProgression';
import DevelopmentTree from './DevelopmentTree';
import DevelopmentIcon from './DevelopmentIcon';
import type { DevelopmentBranch, DevelopmentIcon as IconKind } from '@/lib/colonialDevelopmentTree';
import styles from './DevelopmentTree.module.css';
const paths: Record<
  Perk,
  {
    angle: number;
    icon: IconKind;
    branch: DevelopmentBranch;
    label: string[];
    resource: string;
    amount: number;
  }
> = {
  logistics: {
    angle: -150,
    icon: 'trade',
    branch: 'trade',
    label: ['Торговая сеть'],
    resource: 'кредитов',
    amount: 15,
  },
  reserves: {
    angle: -30,
    icon: 'reserves',
    branch: 'supply',
    label: ['Резерв снабжения'],
    resource: 'снабжения',
    amount: 8,
  },
  engineering: {
    angle: 90,
    icon: 'engineering',
    branch: 'industry',
    label: ['Инженерный корпус'],
    resource: 'сплавов',
    amount: 8,
  },
};
export default function SkillTree({
  profile,
  busy,
  active,
  onUpgrade,
}: {
  profile: GameProfile;
  busy: boolean;
  active: boolean;
  onUpgrade: (perk: Perk) => void;
}) {
  const points = skillPoints(profile);
  const items = (Object.keys(PERKS) as Perk[]).map((id) => ({
    id,
    name: PERKS[id].name,
    ...paths[id],
    rank: profile.upgrades[id],
    max: PERKS[id].max,
    available: !active && points > 0 && profile.upgrades[id] < PERKS[id].max,
  }));
  return (
    <DevelopmentTree
      items={items}
      title="Навыки координатора"
      coreLabel="КООРДИНАТОР"
      subtitle="Три ветви подготовки экспедиции. Один ранг — одно очко навыков. Бонусы применяются только на старте новой кампании; рейтинговые миссии остаются равными."
    >
      {(item, previewRank) => {
        const key = item.id as Perk,
          rank = profile.upgrades[key],
          p = paths[key],
          maxed = rank >= PERKS[key].max;
        return (
          <article aria-label={`Навык: ${item.name}`}>
            <div className={styles.illustration}>
              <DevelopmentIcon kind={p.icon} size={52} />
            </div>
            <small className={styles.branchName}>ПОДГОТОВКА КАМПАНИИ</small>
            <h3>{item.name}</h3>
            <p>{PERKS[key].description}.</p>
            <div className={styles.rankHeading}>
              <span>РАНГ</span>
              <b>
                {rank} / {item.max}
              </b>
            </div>
            <div className={styles.progress}>
              {Array.from({ length: item.max }, (_, i) => (
                <i key={i} data-filled={i < rank} />
              ))}
            </div>
            <div className={styles.effect}>
              <small>ТЕКУЩИЙ БОНУС НА СТАРТЕ</small>
              <b>
                +{p.amount * rank} {p.resource}
              </b>
            </div>
            {!maxed && (
              <div className={styles.effect}>
                <small>СЛЕДУЮЩИЙ РАНГ · {rank + 1}</small>
                <b>
                  +{p.amount * (rank + 1)} {p.resource}
                </b>
              </div>
            )}
            {previewRank > rank + 1 && (
              <p>
                Ранг {previewRank}: +{p.amount * previewRank} {p.resource}. Сначала изучите предыдущие ранги.
              </p>
            )}
            <div className={styles.price}>
              <span>
                <small>ЦЕНА РАНГА</small>
                <b>{maxed ? '—' : '1 очко'}</b>
              </span>
              <span>
                <small>ДОСТУПНО ОЧКОВ</small>
                <b>{points}</b>
              </span>
            </div>
            <button
              className={styles.action}
              type="button"
              disabled={busy || !item.available}
              onClick={() => onUpgrade(key)}
            >
              {maxed ? 'Максимальный ранг' : 'Улучшить · 1 очко'}
            </button>
            <p className={styles.blocker}>
              {active
                ? 'Покупайте улучшения между экспедициями. Сначала завершите или прервите текущую миссию.'
                : maxed
                  ? 'Ветка изучена полностью.'
                  : points < 1
                    ? 'Нужно очко навыков: один новый уровень даёт одно очко.'
                    : 'Изменения повлияют только на новые кампании. Текущие ресурсы не изменятся.'}
            </p>
          </article>
        );
      }}
    </DevelopmentTree>
  );
}
