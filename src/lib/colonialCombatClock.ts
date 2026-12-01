import type { createServiceClient } from './supabaseServer';
import { settleEmpireClock, galaxySnapshot } from './colonialGalaxyClock';
import { advanceCombat, type CombatState } from './colonialFleetCombat';
type Service = ReturnType<typeof createServiceClient>;
/** Either participant's read or the scheduled worker advances due rounds, even offline.
 * Every round is a separate CAS transaction affecting both profiles and the battle row. */
export async function settleCombatClock(
  svc: Service,
  world: number,
  user: string | null,
  now = Date.now(),
) {
  const due = await svc.rpc('colonial_combat_due', {
    p_world: world,
    p_user: user,
    p_now: new Date(now).toISOString(),
  });
  if (due.error) throw due.error;
  for (const row of due.data ?? []) {
    for (let round = 0; round < 6; round++) {
      const battle = await svc
        .from('colonial_world_combats')
        .select('*')
        .eq('world_id', world)
        .eq('id', row.id)
        .maybeSingle();
      if (battle.error) throw battle.error;
      const b = battle.data;
      if (!b || b.finished || Date.parse(b.next_at) > now) break;
      // Settle production due BEFORE this round's timestamp against pre-capture
      // ownership. Later shifts run after the round has committed.
      const at = Date.parse(b.next_at);
      const a = (await settleEmpireClock(svc, b.attacker, at, world)).account;
      const d = b.defender ? (await settleEmpireClock(svc, b.defender, at, world)).account : null;
      if (!a || (b.defender && !d) || a.nextShiftAt <= at || (d && d.nextShiftAt <= at)) break;
      const snap = await galaxySnapshot(svc, world);
      const next = advanceCombat(
        a.profile,
        d?.profile,
        b.state as CombatState,
        snap.sectors,
        b.attacker,
        now,
      );
      const result = await svc.rpc('colonial_combat_commit', {
        p_world: world,
        p_id: b.id,
        p_version: b.version,
        p_user: b.attacker,
        p_expected: a.version,
        p_defender: b.defender,
        p_defender_expected: d?.version ?? null,
        p_world_version: snap.revision,
        p_document: next.profile,
        p_defender_document: next.defender ?? null,
        p_state: next.state,
        p_sector: next.sector ?? null,
        p_start: false,
      });
      if (result.error) throw result.error;
      if (result.data === null) break;
    }
  }
}
