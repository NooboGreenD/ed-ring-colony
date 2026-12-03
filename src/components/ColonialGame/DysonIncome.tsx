import type { empireProduction } from '@/lib/colonialGalaxy';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import styles from './Galaxy.module.css';
import dysonStyles from './DysonPanel.module.css';
import ResourceIcon from './ResourceIcon';

/** Attribution of already-counted production, not another grant or multiplier. */
export default function DysonIncome({
  report,
  graphical = false,
}: {
  report: ReturnType<typeof empireProduction>;
  graphical?: boolean;
}) {
  const d = report.dyson;
  if (!d.percent) return null;
  if (graphical) {
    const sources = [
      { label: 'домашние здания', gain: d.home.data },
      { label: 'технологии и навыки', gain: d.development.data },
      { label: 'колонии и научные районы', gain: d.colonies.data },
      { label: 'мегаконструкции', gain: d.megas.data },
    ];
    return (
      <section className={dysonStyles.card} aria-label="Ресурсный бонус Дайсона" data-dyson-income>
        <header className={dysonStyles.sectionHead}>
          <div>
            <span className={dysonStyles.eyebrow}>ВКЛАД В РЕГУЛЯРНОЕ ПРОИЗВОДСТВО</span>
            <h2>Что даёт Сфера сейчас</h2>
          </div>
          <span className={dysonStyles.badge}>+{d.percent}% уже включено</span>
        </header>
        <div className={dysonStyles.effectResources}>
          {(Object.keys(RESOURCE_NAMES) as Resource[])
            .filter((k) => k !== 'credits')
            .map((k) => (
              <div key={k}>
                <ResourceIcon kind={k} size={24} decorative />
                <span>{RESOURCE_NAMES[k]}</span>
                <b>+{d.gain[k].toLocaleString('ru-RU')}</b>
                <small>прямой вклад / смена</small>
              </div>
            ))}
        </div>
        <p className={dysonStyles.researchGain} data-dyson-research>
          Исследования: прямая прибавка Дайсона +{d.gain.data.toLocaleString('ru-RU')} за смену.
        </p>
        <div className={dysonStyles.researchSources}>
          {sources.map((source) => (
            <div key={source.label}>
              <p>
                <span>{source.label} </span>
                <b>+{source.gain.toLocaleString('ru-RU')}</b>
              </p>
              <div
                className={dysonStyles.meter}
                role="meter"
                aria-label={`Вклад в исследования: ${source.label}`}
                aria-valuemin={0}
                aria-valuemax={Math.max(1, d.gain.data)}
                aria-valuenow={source.gain}
              >
                <i style={{ width: `${d.gain.data ? (source.gain / d.gain.data) * 100 : 0}%` }} />
              </div>
              <small>Доля в прямой прибавке исследований</small>
            </div>
          ))}
        </div>
        <small>
          Прибавки уже включены в доход — повторно добавлять их не нужно. Это вклад в выпуск до
          реликвий, политики, содержания и ограничений склада, а не итоговое изменение запаса.
          Публикация научной серии учитывается только в смену её завершения. При полном складе
          лишнее не сохраняется.
        </small>
      </section>
    );
  }
  return (
    <section className={styles.economyHint} aria-label="Ресурсный бонус Дайсона" data-dyson-income>
      <strong>Сфера Дайсона · +{d.percent}% к регулярному выпуску ресурсов державы</strong>
      <p data-dyson-research>
        Исследования: прямая прибавка Дайсона +{d.gain.data.toLocaleString('ru-RU')} за смену.
      </p>
      <p>
        В том числе исследования: домашние здания +{d.home.data.toLocaleString('ru-RU')}, технологии
        и навыки +{d.development.data.toLocaleString('ru-RU')}, колонии и научные районы +
        {d.colonies.data.toLocaleString('ru-RU')}, мегаконструкции +
        {d.megas.data.toLocaleString('ru-RU')}.
      </p>
      <p>
        {(Object.keys(RESOURCE_NAMES) as Resource[])
          .filter((k) => k !== 'credits')
          .map((k) => `${RESOURCE_NAMES[k]} +${d.gain[k].toLocaleString('ru-RU')}`)
          .join(' · ')}
      </p>
      <small>
        Прибавки уже включены в доход, повторно добавлять их не нужно. Это вклад в выпуск, до
        реликвий, политики, содержания и ограничений склада. Публикация научной серии учитывается
        только в смену её завершения. При полном складе лишнее не сохраняется.
      </small>
    </section>
  );
}
