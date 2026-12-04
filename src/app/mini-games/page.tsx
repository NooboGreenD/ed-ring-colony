import type { Metadata } from 'next';
import Link from 'next/link';
import { getServerI18n } from '@/lib/i18n/server';
import styles from './page.module.css';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerI18n();
  return { title: `${t('miniGames.title')} — ED Ring Colony`, description: t('miniGames.intro') };
}

/** Lightweight catalogue: no game renderer, session checks or galaxy polling here. */
export default async function MiniGamesPage() {
  const { t } = await getServerI18n();
  return (
    <div className={styles.catalogue}>
      <header className={styles.heading}>
        <span className={styles.eyebrow}>{t('miniGames.eyebrow')}</span>
        <h1>{t('miniGames.title')}</h1>
        <p>{t('miniGames.intro')}</p>
      </header>
      <ul className={styles.games} aria-label={t('miniGames.title')}>
        <li>
          <article className={styles.game} aria-labelledby="colonial-game-title">
            <div className={styles.art} aria-hidden="true">
              <svg viewBox="0 0 560 320" fill="none">
                <defs>
                  <radialGradient id="mini-game-star">
                    <stop stopColor="#ffe0a1" stopOpacity=".7" />
                    <stop offset="1" stopColor="#e98f32" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="mini-game-planet" cx=".3" cy=".2" r=".8">
                    <stop stopColor="#adc8cb" />
                    <stop offset=".4" stopColor="#4b7686" />
                    <stop offset="1" stopColor="#0c1b27" />
                  </radialGradient>
                </defs>
                <path
                  d="m55 215 80-94 110 28 86-65 112 55 61-65M135 121l36 131 74-103 109 94 89-104M245 149l-4-97"
                  stroke="#69899c"
                  strokeOpacity=".3"
                />
                <ellipse
                  cx="290"
                  cy="171"
                  rx="185"
                  ry="80"
                  stroke="#7da2ae"
                  strokeOpacity=".15"
                  transform="rotate(-22 290 171)"
                />
                <ellipse
                  cx="290"
                  cy="171"
                  rx="226"
                  ry="111"
                  stroke="#c8a267"
                  strokeOpacity=".22"
                  transform="rotate(-22 290 171)"
                  strokeDasharray="3 7"
                />
                <circle cx="245" cy="149" r="110" fill="url(#mini-game-star)" />
                <circle cx="245" cy="149" r="17" fill="#f1c680" />
                <circle cx="360" cy="210" r="52" fill="url(#mini-game-planet)" />
                <ellipse
                  cx="360"
                  cy="210"
                  rx="83"
                  ry="19"
                  stroke="#b7cbd0"
                  strokeOpacity=".6"
                  transform="rotate(-25 360 210)"
                />
                {[
                  [55, 215],
                  [135, 121],
                  [331, 84],
                  [443, 139],
                  [504, 74],
                  [171, 252],
                  [241, 52],
                ].map(([x, y]) => (
                  <g key={x}>
                    <circle cx={x} cy={y} r="8" stroke="#d8ad6b" strokeOpacity=".45" />
                    <circle cx={x} cy={y} r="2.5" fill="#dfbd87" />
                  </g>
                ))}
                <path
                  d="M26 28h27M26 28v27m508-27h-27m27 0v27M26 292h27m-27 0v-27m508 27h-27m27 0v-27"
                  stroke="#9fb6bf"
                  strokeOpacity=".4"
                />
              </svg>
              <span className={styles.status}>
                <i />
                {t('miniGames.available')}
              </span>
              <span className={styles.artLabel}>COLONIAL GAME / 01</span>
            </div>
            <div className={styles.description}>
              <span className={styles.eyebrow}>{t('miniGames.genre')}</span>
              <h2 id="colonial-game-title">{t('miniGames.colonialTitle')}</h2>
              <p>{t('miniGames.colonialDescription')}</p>
              <ul className={styles.features}>
                <li>{t('miniGames.shared')}</li>
                <li>{t('miniGames.colonies')}</li>
                <li>{t('miniGames.saved')}</li>
              </ul>
              <Link href="/ColonialGame" prefetch={false} className={styles.play}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="m6 3 11 7-11 7z" fill="currentColor" />
                </svg>
                {t('miniGames.play')}
                <span aria-hidden="true">↗</span>
              </Link>
              <small>{t('miniGames.fullscreen')}</small>
            </div>
          </article>
        </li>
        <li>
          <article
            className={`${styles.game} ${styles.detective}`}
            aria-labelledby="last-train-title"
          >
            <div className={`${styles.art} ${styles.trainArt}`} aria-hidden="true">
              <span className={styles.status}>
                <i />
                {t('miniGames.available')}
              </span>
              <span className={styles.artLabel}>LAST TRAIN / 02</span>
            </div>
            <div className={styles.description}>
              <span className={styles.eyebrow}>{t('miniGames.detectiveGenre')}</span>
              <h2 id="last-train-title">{t('miniGames.detectiveTitle')}</h2>
              <p>{t('miniGames.detectiveDescription')}</p>
              <ul className={styles.features}>
                <li>{t('miniGames.detectiveClues')}</li>
                <li>{t('miniGames.detectiveTime')}</li>
                <li>{t('miniGames.detectiveSave')}</li>
              </ul>
              <Link href="/LastTrain" prefetch={false} className={styles.play}>
                {t('miniGames.detectivePlay')}
                <span aria-hidden="true">↗</span>
              </Link>
              <small>{t('miniGames.detectiveAccess')}</small>
            </div>
          </article>
        </li>
      </ul>
      <p className={styles.guest}>{t('miniGames.guest')}</p>
    </div>
  );
}
