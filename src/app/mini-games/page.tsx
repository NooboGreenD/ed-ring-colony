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
        <li>
          <article className={`${styles.game} ${styles.heist}`} aria-labelledby="quiet-step-title">
            <div className={`${styles.art} ${styles.heistArt}`} aria-hidden="true">
              <svg viewBox="0 0 560 340" fill="none">
                <defs>
                  <pattern id="heist-grid" width="35" height="35" patternUnits="userSpaceOnUse">
                    <path d="M35 0H0v35" stroke="#e78231" strokeOpacity=".14" />
                  </pattern>
                </defs>
                <rect width="560" height="340" fill="url(#heist-grid)" />
                <ellipse
                  cx="280"
                  cy="165"
                  rx="230"
                  ry="140"
                  stroke="#ef8a34"
                  strokeOpacity=".1"
                  strokeDasharray="3 5"
                />
                <path
                  d="M23 52h65m384 0h65M23 288h65m384 0h65"
                  stroke="#ff963a"
                  strokeOpacity=".2"
                />
                <g transform="translate(105 55)">
                  <path
                    d="M0 0h350v220H0zm175 0v75m0 70v75M0 110h70m70 0h135m75 0h-25M70 0v55m0 110v55m205-220v55m0 110v55"
                    stroke="#a77646"
                    strokeWidth="12"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M35 35v145h70v-45h105V35h105"
                    stroke="#75cddc"
                    strokeWidth="2"
                    strokeDasharray="5 8"
                  />
                  <path d="m210 90 70-35v70Z" fill="#f77139" fillOpacity=".17" />
                  <circle cx="210" cy="90" r="10" fill="#9f4a2c" stroke="#ff9e52" strokeWidth="2" />
                  <circle cx="35" cy="35" r="12" fill="#14343b" stroke="#87e0ee" strokeWidth="2" />
                  <path
                    d="m315 22 13 10-13 15-13-15Z"
                    stroke="#ffaa43"
                    strokeWidth="2"
                    fill="#ff9d39"
                    fillOpacity=".16"
                  />
                  <rect x="92" y="165" width="25" height="25" rx="3" stroke="#ed8c39" />
                  <path d="M100 173h10m-10 8h6" stroke="#ed8c39" />
                </g>
                <path
                  d="M25 25h30m-30 0v30m510-30h-30m30 0v30M25 315h30m-30 0v-30m510 30h-30m30 0v-30"
                  stroke="#ff9c42"
                  strokeOpacity=".5"
                />
              </svg>
              <span className={styles.status}>
                <i />
                {t('miniGames.available')}
              </span>
              <span className={styles.artLabel}>ORBITAL CONTRACTS / 03</span>
            </div>
            <div className={styles.description}>
              <span className={styles.eyebrow}>{t('miniGames.heistGenre')}</span>
              <h2 id="quiet-step-title">{t('miniGames.heistTitle')}</h2>
              <p>{t('miniGames.heistDescription')}</p>
              <ul className={styles.features}>
                <li>{t('miniGames.heistTactics')}</li>
                <li>{t('miniGames.heistMissions')}</li>
                <li>{t('miniGames.heistUndo')}</li>
              </ul>
              <Link href="/QuietStep" prefetch={false} className={styles.play}>
                {t('miniGames.heistPlay')}
                <span aria-hidden="true">↗</span>
              </Link>
              <small>{t('miniGames.heistAccess')}</small>
            </div>
          </article>
        </li>
        <li>
          <article className={`${styles.game} ${styles.powerGame}`} aria-labelledby="emergency-circuit-title">
            <div className={`${styles.art} ${styles.powerArt}`} aria-hidden="true">
              <svg viewBox="0 0 560 340" fill="none">
                <defs><pattern id="power-catalog-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0v28" stroke="#b68b4f" strokeOpacity=".12" /></pattern></defs>
                <rect width="560" height="340" fill="url(#power-catalog-grid)" />
                <circle cx="280" cy="170" r="133" stroke="#d38b3b" strokeOpacity=".2" strokeDasharray="2 7" />
                <path d="M104 171h88v-70h96m-96 70h112v70h144m-144-70h96v-70h48" stroke="#493e2a" strokeWidth="16" />
                <path d="M104 171h88v-70h96m-96 70h112v70h144" stroke="#83d9d7" strokeWidth="3" />
                <path d="M304 171h96v-70h48" stroke="#b68d50" strokeWidth="3" />
                <g fill="#101a1e" stroke="#9bcec7"><rect x="171" y="151" width="40" height="40" /><rect x="284" y="151" width="40" height="40" /></g>
                <path d="M184 172h15m-8-7v14m105-7h16m-8-7v14" stroke="#9bdcd7" />
                <path d="m96 146 22 13v25l-22 13-22-13v-25Z" fill="#181b18" stroke="#f7ac58" strokeWidth="2" />
                <path d="m99 154-12 21h12l-5 16 15-24H97Z" fill="#f7ac58" />
                <g stroke="#e9a356" fill="#201b11"><rect x="429" y="82" width="38" height="38" /><rect x="429" y="222" width="38" height="38" /></g>
                <path d="M448 90v12m-7-7a12 12 0 1 0 14 0" stroke="#e9a356" strokeWidth="2" /><path d="M448 230v12m-7-7a12 12 0 1 0 14 0" stroke="#e9a356" strokeWidth="2" />
                <path d="M25 25h30m-30 0v30m510-30h-30m30 0v30M25 315h30m-30 0v-30m510 30h-30m30 0v-30" stroke="#efa658" strokeOpacity=".45" />
              </svg>
              <span className={styles.status}><i />{t('miniGames.available')}</span>
              <span className={styles.artLabel}>EMERGENCY CIRCUIT / 104</span>
            </div>
            <div className={styles.description}>
              <span className={styles.eyebrow}>{t('miniGames.powerGenre')}</span>
              <h2 id="emergency-circuit-title">{t('miniGames.powerTitle')}</h2>
              <p>{t('miniGames.powerDescription')}</p>
              <ul className={styles.features}><li>{t('miniGames.powerCircuits')}</li><li>{t('miniGames.powerLevels')}</li><li>{t('miniGames.powerSave')}</li></ul>
              <Link href="/EmergencyCircuit" prefetch={false} className={styles.play}>{t('miniGames.powerPlay')}<span aria-hidden="true">↗</span></Link>
              <small>{t('miniGames.powerAccess')}</small>
            </div>
          </article>
        </li>
        <li>
          <article className={`${styles.game} ${styles.commandGame}`} aria-labelledby="frontier-command-title">
            <div className={`${styles.art} ${styles.commandArt}`} aria-hidden="true"><svg viewBox="0 0 560 340" fill="none"><defs><radialGradient id="command-catalogue-planet" cx=".3" cy=".2"><stop stopColor="#96bcc8"/><stop offset=".45" stopColor="#37546c"/><stop offset="1" stopColor="#0d1b2d"/></radialGradient></defs><ellipse cx="300" cy="170" rx="235" ry="95" stroke="#b18e5c" strokeOpacity=".3" transform="rotate(-25 300 170)"/><circle cx="100" cy="340" r="162" fill="url(#command-catalogue-planet)"/><circle cx="100" cy="340" r="165" stroke="#85b7ce" strokeOpacity=".3"/><path d="m90 130 150-65 170 65 70-70m-240 5 15 130 155-65" stroke="#c2a273" strokeOpacity=".35" strokeDasharray="4 7"/>{[[90,130],[240,65],[410,130],[480,60],[255,195]].map(([x,y])=><g key={x}><circle cx={x} cy={y} r="15" stroke="#e8ba7e" strokeOpacity=".3"/><circle cx={x} cy={y} r="3" fill="#efc185"/></g>)}<g transform="translate(330 220) rotate(-20)"><path d="m66 0-40-20-20-45-24 19-37-6 9 33-13 19 13 19-9 33 37-6 24 19 20-45Z" fill="#476576" stroke="#a3cbd0"/><path d="m58 0-76-24 18 24-18 24Z" fill="#87a3b0"/><path d="M-47-15h-30m30 30h-30" stroke="#88d9e7" strokeWidth="5"/><path d="m20 0-28-7v14Z" fill="#b8efe2"/></g><path d="m183 222-43-21 7 17-9 4 9 4-7 17Z" fill="#6f8c9a" stroke="#a6c5c8"/><path d="m445 284-43-21 7 17-9 4 9 4-7 17Z" fill="#6f8c9a" stroke="#a6c5c8"/><path d="M25 25h30m-30 0v30m510-30h-30m30 0v30" stroke="#cfa66f" strokeOpacity=".5"/></svg><span className={styles.status}><i/>{t('miniGames.available')}</span><span className={styles.artLabel}>FRONTIER COMMAND / CAMPAIGN 01</span></div>
            <div className={styles.description}><span className={styles.eyebrow}>{t('miniGames.commandGenre')}</span><h2 id="frontier-command-title">{t('miniGames.commandTitle')}</h2><p>{t('miniGames.commandDescription')}</p><ul className={styles.features}><li>{t('miniGames.commandScale')}</li><li>{t('miniGames.commandCampaign')}</li><li>{t('miniGames.commandSave')}</li></ul><Link href="/FrontierCommand" prefetch={false} className={styles.play}>{t('miniGames.commandPlay')}<span aria-hidden="true">↗</span></Link><small>{t('miniGames.commandAccess')}</small></div>
          </article>
        </li>
      </ul>
      <p className={styles.guest}>{t('miniGames.guest')}</p>
    </div>
  );
}
