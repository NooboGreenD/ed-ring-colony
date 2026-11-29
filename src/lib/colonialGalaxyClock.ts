import type { createServiceClient } from './supabaseServer';
import {
  GALAXY_SIZE,
  advanceDueEmpire,
  freshEmpire,
  normalizeEmpire,
  type EmpireAccount,
  type SectorState,
} from './colonialGalaxy';

type Service = ReturnType<typeof createServiceClient>;
export type ClockAccount = EmpireAccount & { nextShiftAt: number };

export async function galaxySnapshot(svc: Service): Promise<{ revision: number; sectors: SectorState[] }> {
  const { data, error } = await svc.rpc('colonial_galaxy_snapshot');
  if (error || !data?.revision || data.sectors?.length !== GALAXY_SIZE)
    throw error ?? Error('Galaxy migration missing');
  return data;
}

export async function clockAccount(svc: Service, user: string): Promise<ClockAccount> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await svc
      .from('colonial_game_profiles')
      .select('version,document,next_shift_at')
      .eq('user_id', user)
      .maybeSingle();
    if (error) throw error;
    if (data) {
      const nextShiftAt = Date.parse(data.next_shift_at);
      if (!Number.isSafeInteger(nextShiftAt) || nextShiftAt <= 0) throw Error('Clock migration missing');
      return { version: data.version, profile: normalizeEmpire(data.document), nextShiftAt };
    }
    // Merely opening the game enrolls the account in offline shifts. DB time,
    // not a client-supplied timestamp, establishes its first ten-minute period.
    const snap = await galaxySnapshot(svc);
    const result = await svc.rpc('colonial_galaxy_commit', {
      p_user: user,
      p_expected: 0,
      p_world: snap.revision,
      p_document: freshEmpire(),
      p_sector: null,
      p_kind: null,
    });
    if (result.error) throw result.error;
  }
  throw Error('Clock initialization conflict');
}

export async function settleEmpireClock(svc: Service, user: string, now = Date.now()) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const account = await clockAccount(svc, user);
    if (account.nextShiftAt > now) return { account, shifts: 0 };
    const snap = await galaxySnapshot(svc);
    const next = advanceDueEmpire(account.profile, account.nextShiftAt, now, { user, sectors: snap.sectors });
    const result = await svc.rpc('colonial_galaxy_clock_commit', {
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
        account: { version: result.data, profile: next.profile, nextShiftAt: next.nextShiftAt },
        shifts: next.shifts,
      };
    // Retrying a CAS calculation is safe: an already committed cursor is read
    // afresh. Never retry the player's purchase/attack here.
  }
  throw Error('Clock settlement conflict');
}

export async function runDueGalaxyShifts(svc: Service, now = Date.now()) {
  const { data, error } = await svc
    .from('colonial_game_profiles')
    .select('user_id')
    .eq('rules_version', 3)
    .lte('next_shift_at', new Date(now).toISOString())
    .order('next_shift_at')
    .order('user_id')
    .limit(50);
  if (error) throw error;
  let shifts = 0,
    processed = 0,
    failed = 0;
  for (const row of data ?? []) {
    try {
      const result = await settleEmpireClock(svc, row.user_id, now);
      shifts += result.shifts;
      processed++;
    } catch {
      failed++;
    }
  }
  // Aggregate diagnostics only: no profile documents or private owner IDs.
  return { ok: failed === 0, processed, shifts, failed, batchFull: data?.length === 50 };
}
