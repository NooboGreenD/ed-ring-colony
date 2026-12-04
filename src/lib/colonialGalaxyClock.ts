import { settleOperations } from './colonialFlotillas';
import { settleFleetVoyage } from './colonialFleetManeuvers';
import { settleExpeditionReturns } from './colonialExpeditions';
import type { createServiceClient } from './supabaseServer';
import {
  GALAXY_SIZE,
  advanceDueEmpire,
  normalizeEmpire,
  type EmpireAccount,
  type SectorState,
} from './colonialGalaxy';

type Service = ReturnType<typeof createServiceClient>;
export type ClockAccount = EmpireAccount & { nextShiftAt: number };

export async function galaxySnapshot(
  svc: Service,
  worldId = 1,
): Promise<{ revision: number; sectors: SectorState[] }> {
  const { data, error } = await svc.rpc('colonial_world_snapshot', {
    p_world_id: worldId,
  });
  if (error || !data?.revision || data.sectors?.length !== GALAXY_SIZE)
    throw error ?? Error('Galaxy migration missing');
  return data;
}

export async function clockAccount(
  svc: Service,
  user: string,
  worldId = 1,
): Promise<ClockAccount | null> {
  const { data, error } = await svc
    .from('colonial_world_profiles')
    .select('version,document,next_shift_at')
    .eq('world_id', worldId)
    .eq('user_id', user)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const nextShiftAt = Date.parse(data.next_shift_at);
  if (!Number.isSafeInteger(nextShiftAt) || nextShiftAt <= 0)
    throw Error('Clock migration missing');
  return {
    version: data.version,
    profile: normalizeEmpire(data.document),
    nextShiftAt,
  };
}

export async function settleEmpireClock(svc: Service, user: string, now = Date.now(), worldId = 1) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const account = await clockAccount(svc, user, worldId);
    if (!account) return { account: null, shifts: 0 };
    const navy = account.profile.admiralty;
    const navyFleet = account.profile.operations?.flotillas.find(f => f.id === navy?.flotilla);
    const navalDue = !!navy && ((navy.combat?.nextAt ?? Infinity) <= now || (navyFleet?.voyage?.arrivesAt ?? Infinity) <= now);
    if (account.nextShiftAt > now && !navalDue) {
      const arrival = settleExpeditionReturns(structuredClone(account.profile), now);
      const fleetArrived = arrival.profile.fleet
        ? settleFleetVoyage(arrival.profile.fleet, now)
        : false;
      const flotillasArrived = settleOperations(arrival.profile, now);
      if (!arrival.completed && !fleetArrived && !flotillasArrived) return { account, shifts: 0 };
      const snap = await galaxySnapshot(svc, worldId);
      const saved = await svc.rpc('colonial_world_commit', {
        p_world_id: worldId,
        p_user: user,
        p_expected: account.version,
        p_world: snap.revision,
        p_document: arrival.profile,
        p_sector: null,
        p_kind: null,
      });
      if (saved.error) throw saved.error;
      if (saved.data !== null)
        return {
          account: {
            ...account,
            version: saved.data,
            profile: arrival.profile,
          },
          shifts: 0,
        };
      continue;
    }
    const snap = await galaxySnapshot(svc, worldId);
    const next = advanceDueEmpire(account.profile, account.nextShiftAt, now, {
      user,
      sectors: snap.sectors,
    });
    const result = await svc.rpc('colonial_world_clock_commit', {
      p_world_id: worldId,
      p_sectors: next.sectors,
      p_user: user,
      p_expected: account.version,
      p_world: snap.revision,
      p_document: next.profile,
      p_expected_tick: new Date(account.nextShiftAt).toISOString(),
      p_next_tick: new Date(next.nextShiftAt).toISOString(),
    });
    if (result.error) throw result.error;
    if (result.data !== null)
      return {
        account: {
          version: result.data,
          profile: next.profile,
          nextShiftAt: next.nextShiftAt,
        },
        shifts: next.shifts,
      };
    // Retrying a CAS calculation is safe: an already committed cursor is read
    // afresh. Never retry the player's purchase/attack here.
  }
  throw Error('Clock settlement conflict');
}

export async function runDueGalaxyShifts(svc: Service, now = Date.now()) {
  const { data, error } = await svc.rpc('colonial_world_due_profiles', {
    p_now: new Date(now).toISOString(),
  });
  if (error) throw error;
  let shifts = 0,
    processed = 0,
    failed = 0;
  const { settleCombatClock } = await import('./colonialCombatClock');
  const worlds = await svc.from('colonial_worlds').select('id');
  if (worlds.error) failed++;
  for (const world of worlds.data ?? [])
    try {
      await settleCombatClock(svc, world.id, null, now);
    } catch {
      failed++;
    }
  for (const row of data ?? []) {
    try {
      const result = await settleEmpireClock(svc, row.user_id, now, row.world_id);
      shifts += result.shifts;
      processed++;
    } catch {
      failed++;
    }
  }
  // Aggregate diagnostics only: no profile documents or private owner IDs.
  return {
    ok: failed === 0,
    processed,
    shifts,
    failed,
    batchFull: data?.length === 50,
  };
}
