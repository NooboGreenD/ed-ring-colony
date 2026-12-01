'use client';
import { useState } from 'react';
import { authFetch } from '@/lib/supabaseClient';
import { freshLabSide, type BattleScenario, type LabSide } from '@/lib/colonialBattleLab';
import { NAVY_RESEARCH } from '@/lib/colonialNavyResearch';
import { SHIPS, SPECIALTIES, type Ship } from '@/lib/colonialFleet';
import { TACTICS, type BattleRecord, type Tactic } from '@/lib/colonialTacticalBattle';
import { FORMATIONS } from '@/lib/colonialFleetOrders';
import BattleReplay from '@/components/ColonialGame/BattleReplay';
import styles from '@/components/ColonialGame/Navy.module.css';
export default function ColonialBattleLab() {
  const [scenario, setScenario] = useState<BattleScenario>({
    attacker: freshLabSide(),
    defender: freshLabSide(),
    garrison: 2,
  });
  const [record, setRecord] = useState<BattleRecord | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const update = (side: 'attacker' | 'defender', patch: Partial<LabSide>) =>
    setScenario((s) => ({ ...s, [side]: { ...s[side], ...patch } }));
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await authFetch('/api/admin/colonial-battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scenario),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? 'Ошибка полигона.');
      setRecord(data.record);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Нет связи с сервером.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={`${styles.console} ${styles.lab}`} aria-label="Административный полигон флота">
      <header className={styles.heading}>
        <div>
          <small>ADMIN / ISOLATED SIMULATION</small>
          <h1>Тактический полигон</h1>
        </div>
        <span className={styles.badge}>БЕЗ ЗАПИСИ В МИР</span>
      </header>
      <p>
        Тот же серверный движок, что в реальном бою. Сценарий не обращается к профилям игроков: без наград,
        захватов и потерь в галактике.
      </p>
      <fieldset disabled={busy}>
        <legend>Сценарий отладки</legend>
        <div className={styles.cards}>
          {(['attacker', 'defender'] as const).map((side) => {
            const s = scenario[side];
            return (
              <article key={side} className={styles.card}>
                <h2>{side === 'attacker' ? 'Атакующая флотилия' : 'Обороняющаяся флотилия'}</h2>
                {(Object.keys(SHIPS) as Ship[]).map((ship) => (
                  <label key={ship}>
                    {SHIPS[ship].name}
                    <input
                      aria-label={`${side}: ${ship}`}
                      type="number"
                      min={0}
                      max={1000}
                      value={s.ships[ship]}
                      onChange={(e) =>
                        update(side, { ships: { ...s.ships, [ship]: Number(e.target.value) } })
                      }
                    />
                  </label>
                ))}
                {(['weapons', 'armor', 'level'] as const).map((key) => (
                  <label key={key}>
                    {key === 'weapons' ? 'Вооружение' : key === 'armor' ? 'Броня' : 'Уровень командира'}
                    <input
                      aria-label={`${side}: ${key}`}
                      type="number"
                      min={key === 'level' ? 1 : 0}
                      max={10}
                      value={s[key]}
                      onChange={(e) => update(side, { [key]: Number(e.target.value) })}
                    />
                  </label>
                ))}
                <label>
                  Командир
                  <select
                    aria-label={`${side}: командир`}
                    value={s.specialty ?? ''}
                    onChange={(e) =>
                      update(side, { specialty: (e.target.value || null) as LabSide['specialty'] })
                    }
                  >
                    <option value="">Нет командира</option>
                    {Object.entries(SPECIALTIES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Построение
                  <select
                    aria-label={`${side}: построение`}
                    value={s.formation}
                    onChange={(e) => update(side, { formation: e.target.value as LabSide['formation'] })}
                  >
                    {Object.entries(FORMATIONS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
                {s.orders.maneuvers.map((t, i) => (
                  <label key={i}>
                    Манёвр {i + 1}
                    <select
                      aria-label={`${side}: фаза ${i + 1}`}
                      value={t}
                      onChange={(e) => {
                        const maneuvers = [...s.orders.maneuvers] as LabSide['orders']['maneuvers'];
                        maneuvers[i] = e.target.value as Tactic;
                        update(side, { orders: { ...s.orders, maneuvers } });
                      }}
                    >
                      {Object.entries(TACTICS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  Приоритет
                  <select
                    aria-label={`${side}: приоритет`}
                    value={s.orders.priority}
                    onChange={(e) =>
                      update(side, {
                        orders: { ...s.orders, priority: e.target.value as LabSide['orders']['priority'] },
                      })
                    }
                  >
                    <option value="screen">Эскорт</option>
                    <option value="capital">Крупные корабли</option>
                  </select>
                </label>
                <label>
                  Отход
                  <select
                    aria-label={`${side}: отход`}
                    value={s.orders.retreat}
                    onChange={(e) =>
                      update(side, {
                        orders: {
                          ...s.orders,
                          retreat: Number(e.target.value) as LabSide['orders']['retreat'],
                        },
                      })
                    }
                  >
                    <option value={0}>Никогда</option>
                    <option value={25}>25%</option>
                    <option value={50}>50%</option>
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={s.research.length === 36}
                    onChange={(e) =>
                      update(side, { research: e.target.checked ? NAVY_RESEARCH.map((n) => n.id) : [] })
                    }
                  />{' '}
                  Все 36 доктрин
                </label>
              </article>
            );
          })}
        </div>
        <label>
          Гарнизон (0–50)
          <input
            aria-label="Тестовый гарнизон"
            type="number"
            min={0}
            max={50}
            value={scenario.garrison}
            onChange={(e) => setScenario({ ...scenario, garrison: Number(e.target.value) })}
          />
        </label>
        <div className={styles.actions}>
          <button type="button" onClick={() => void run()}>
            {busy ? 'Расчёт…' : 'Запустить тестовый бой'}
          </button>
          <button
            type="button"
            onClick={() => {
              setScenario({ attacker: freshLabSide(), defender: freshLabSide(), garrison: 2 });
              setRecord(null);
            }}
          >
            Сбросить сценарий
          </button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {record && (
        <>
          <BattleReplay record={record} />
          <details>
            <summary>JSON-протокол для отладки</summary>
            <pre style={{ overflow: 'auto', maxHeight: 400 }}>{JSON.stringify(record, null, 2)}</pre>
          </details>
        </>
      )}
    </section>
  );
}
