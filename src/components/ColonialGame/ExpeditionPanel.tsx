'use client';
import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
import { TECH, type Empire, type EmpireCommand } from '@/lib/colonialGalaxy';
import {
  EXPEDITION_MISSIONS,
  expeditionCapacity,
  expeditionOffer,
  type ExpeditionMission,
} from '@/lib/colonialExpeditions';
import DevelopmentIcon from './DevelopmentIcon';
import ResourceIcon from './ResourceIcon';
import styles from './ExpeditionPanel.module.css';
const time = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const icons = {
  debris: 'scavenger',
  mining: 'extraction',
  salvage: 'engineer',
  survey: 'scientist',
  trade: 'economy',
} as const;
export default function ExpeditionPanel({
  profile: p,
  now,
  busy,
  send,
}: {
  profile: Empire;
  now: number;
  busy: boolean;
  send: (c: EmpireCommand) => Promise<void>;
}) {
  const active = p.expeditions?.active ?? [],
    reports = p.expeditions?.reports ?? [];
  const cargo = (reward: Partial<Record<Resource, number>>) => (
    <div className={styles.cargo}>
      {(Object.keys(RESOURCE_NAMES) as Resource[])
        .filter((k) => reward[k] !== undefined)
        .map((k) => (
          <span key={k} title={RESOURCE_NAMES[k]}>
            <ResourceIcon kind={k} decorative />
            <span className={styles.sr}>{RESOURCE_NAMES[k]}: </span>+{reward[k]}
          </span>
        ))}
    </div>
  );
  return (
    <section className={styles.panel} aria-label="Ресурсные экспедиции">
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>ГРАЖДАНСКИЕ ОПЕРАЦИИ</span>
          <h2>Экспедиционный центр</h2>
          <p>Разовый рейс → возвращение → награда. Не занимает боевой флот.</p>
        </div>
        <div
          className={styles.slots}
          aria-label={`Занято групп: ${active.length} из ${expeditionCapacity(p)}`}
        >
          {Array.from({ length: expeditionCapacity(p) }, (_, i) => (
            <span className={i < active.length ? styles.occupied : undefined} key={i}>
              ⌁
            </span>
          ))}
          <small>
            {active.length} / {expeditionCapacity(p)}
          </small>
        </div>
      </header>
      <div className={styles.flights} aria-label="Группы в полёте">
        {active.length ? (
          active.map((f) => {
            const progress = Math.max(0, Math.min(100, ((now - f.sentAt) / (f.returnsAt - f.sentAt)) * 100));
            return (
              <article key={f.id} className={styles.flight}>
                <div className={styles.flightTitle}>
                  <DevelopmentIcon kind={icons[f.mission]} size={32} />
                  <strong>{EXPEDITION_MISSIONS[f.mission].name}</strong>
                  <time>{f.returnsAt > now ? time(f.returnsAt - now) : 'Возвращение · синхронизация…'}</time>
                </div>
                <div
                  className={styles.route}
                  role="progressbar"
                  aria-label={`${EXPEDITION_MISSIONS[f.mission].name}: полёт`}
                  aria-valuenow={Math.floor(progress)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ width: `${progress}%` }} />
                  <b style={{ left: `${Math.min(progress, 96)}%` }}>➤</b>
                </div>
                <div className={styles.routeEnds}>
                  <span>Колония · −{f.supplies} снабжения</span>
                  <span>
                    Возврат{' '}
                    {new Date(f.returnsAt).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {cargo(f.rewards)}
              </article>
            );
          })
        ) : (
          <div className={styles.empty}>
            <DevelopmentIcon kind="pathfinder" size={46} />
            <div>
              <strong>Группа готова к вылету</strong>
              <p>Выберите контракт ниже. Снабжение расходуется сразу.</p>
            </div>
          </div>
        )}
      </div>
      <div className={styles.missions}>
        {(Object.keys(EXPEDITION_MISSIONS) as ExpeditionMission[]).map((id) => {
          const m = EXPEDITION_MISSIONS[id],
            offer = expeditionOffer(p, id);
          return (
            <article className={styles.mission} key={id}>
              <div className={styles.art}>
                <DevelopmentIcon kind={icons[id]} size={62} />
                <span>{m.tag}</span>
              </div>
              <h3>{m.name}</h3>
              <p>{m.description}</p>
              <div className={styles.metrics}>
                <span title="Длительность рейса">
                  ◷ {(offer.duration / 60000).toLocaleString('ru-RU')} мин
                </span>
                <span title="Снабжение на отправку">
                  <ResourceIcon kind="supplies" />−{offer.supplies}
                </span>
              </div>
              {cargo(offer.rewards)}
              <small>+{offer.xp} опыта координатора</small>
              {offer.requirements.length > 0 && (
                <div className={styles.requirements}>
                  {offer.requirements.map((r) => (
                    <span key={r.tech} data-met={r.met}>
                      {r.met ? '✓' : '⌑'} {TECH[r.tech].name} {r.rank}
                    </span>
                  ))}
                </div>
              )}
              <button
                disabled={busy || !!offer.reason}
                onClick={() => void send({ op: 'expedition', mission: id })}
                title={offer.reason ?? 'Снабжение будет списано немедленно'}
                aria-label={`Отправить: ${m.name}`}
              >
                Отправить <span>↗</span>
              </button>
              {offer.reason && <small className={styles.blocked}>{offer.reason}</small>}
            </article>
          );
        })}
      </div>
      {reports.length > 0 && (
        <details className={styles.reports}>
          <summary>
            Журнал возвращений <b>{reports.length}</b>
          </summary>
          {reports.map((r) => (
            <article key={r.id}>
              <div>
                <strong>✓ {EXPEDITION_MISSIONS[r.mission].name}</strong>
                <small>
                  {new Date(r.returnsAt).toLocaleString('ru-RU')} · +{r.xp} XP
                </small>
              </div>
              {cargo(r.credited)}
              {Object.entries(r.rewards).some(([k, v]) => r.credited[k as Resource] !== v) && (
                <small>Часть груза не поместилась: предел склада 100 000.</small>
              )}
            </article>
          ))}
        </details>
      )}
      <footer>
        Награды начисляются сервером автоматически по возвращении, в том числе после выхода. Улучшения
        применяются только к новым рейсам. Лимит склада: 100 000.
      </footer>
    </section>
  );
}
