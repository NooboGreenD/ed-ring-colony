import type { empireProduction } from '@/lib/colonialGalaxy';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import styles from './Galaxy.module.css';

/** Attribution of already-counted production, not another grant or multiplier. */
export default function DysonIncome({ report }: { report: ReturnType<typeof empireProduction> }) {
  const d = report.dyson;
  if (!d.percent) return null;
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
