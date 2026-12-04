import { validIdentity, type PublicRealm } from '@/lib/colonialPolitics';
import { randomUUID } from 'node:crypto';
import { settleCombatClock } from '@/lib/colonialCombatClock';
import { startCombat } from '@/lib/colonialFleetCombat';
import { NextResponse } from 'next/server';
import { authFromRequest } from '@/lib/requestUser';
import { createServiceClient } from '@/lib/supabaseServer';
import { checkRateLimit } from '@/lib/rateLimit';
import { NEUTRAL_COLOR } from '@/lib/colonialGalaxyPalette';
import { publicOrigin } from '@/lib/siteUrl';
import { GALAXY_SIZE, freshEmpire, applyEmpire, type GalaxyWorld } from '@/lib/colonialGalaxy';
import { galaxySnapshot as snapshot, settleEmpireClock } from '@/lib/colonialGalaxyClock';
import { galaxyReadDiagnostic } from '@/lib/colonialGalaxyConnection';
import { parseGalaxyCommand } from '@/lib/colonialGalaxyProtocol';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      Vary: 'Authorization, Cookie',
      ...extraHeaders,
    },
  });
type Service = ReturnType<typeof createServiceClient>;
async function overview(
  svc: Service,
  user: string | null,
  worldId = 1,
  compact = false,
  markStage: (stage: string) => void = () => {},
): Promise<GalaxyWorld & { size: number }> {
  markStage('snapshot');
  const snap = await snapshot(svc, worldId);
  const owners = [...new Set(snap.sectors.flatMap((s) => (s.owner ? [s.owner] : [])))];
  const names = new Map<string, string>();
  const palette = new Map<string, number>();
  const realms = new Map<string, PublicRealm>();
  // Keep PostgREST URLs below proxy request-line limits as the world grows.
  for (let start = 0; start < owners.length; start += 80) {
    const batch = owners.slice(start, start + 80);
    markStage('owner-flags');
    const flags = await svc
      .from('colonial_world_profiles')
      .select(
        'user_id,visible,palette_slot,realm_identity:document->politics->identity,realm_capital:document->politics->capital',
      )
      .eq('world_id', worldId)
      .in('user_id', batch);
    if (flags.error) throw flags.error;
    for (const p of flags.data ?? []) palette.set(p.user_id, p.palette_slot);
    for (const p of flags.data ?? []) {
      if (
        (p.visible || p.user_id === user) &&
        validIdentity(p.realm_identity) &&
        Number.isInteger(p.realm_capital) &&
        Number(p.realm_capital) >= 0 &&
        Number(p.realm_capital) < GALAXY_SIZE
      )
        realms.set(p.user_id, {
          slot: p.palette_slot,
          identity: p.realm_identity,
          capital: Number(p.realm_capital),
        });
    }
    const visible = (flags.data ?? []).filter((p) => p.visible).map((p) => p.user_id);
    if (visible.length) {
      markStage('public-names');
      const people = await svc.from('public_profiles').select('id,cmdr_name').in('id', visible);
      if (people.error) throw people.error;
      for (const p of people.data ?? []) names.set(p.id, (p.cmdr_name || 'CMDR').slice(0, 64));
    }
  }
  markStage('ranking');
  const rank = await svc.rpc('colonial_world_ranking', {
    p_user: user,
    p_world_id: worldId,
  });
  if (rank.error) throw rank.error;
  markStage('events');
  const events = await svc
    .from('colonial_world_events')
    .select('sector,kind,created_at')
    .eq('world_id', worldId)
    .order('id', { ascending: false })
    .limit(12);
  if (events.error) throw events.error;
  const combats = await svc
    .from('colonial_world_combats')
    .select('target')
    .eq('world_id', worldId)
    .eq('finished', false);
  if (combats.error) throw combats.error;
  // Public slots are unique in this world, stable on joins, and reveal no UUIDs.
  return {
    battles: (combats.data ?? []).map((b) => b.target),
    revision: snap.revision,
    size: GALAXY_SIZE,
    sectors: snap.sectors
      .filter((s) => !compact || s.owner || s.version !== 1)
      .map((s) => ({
        ...(s.owner && realms.has(s.owner) ? { realm: realms.get(s.owner) } : {}),
        id: s.id,
        relation: !s.owner ? 'neutral' : s.owner === user ? 'own' : 'rival',
        name: !s.owner
          ? 'Свободная система'
          : s.owner === user
            ? 'Ваше владение'
            : (names.get(s.owner) ?? `Закрытый пилот ${1 + (palette.get(s.owner) ?? 0)}`),
        color: s.owner ? palette.get(s.owner)! : NEUTRAL_COLOR,
        garrison: s.owner ? s.garrison : 0,
        development: s.owner ? (s.development ?? 1) : 0,
        shieldUntil: s.shieldUntil,
        version: s.version,
      })),
    leaderboard: rank.data ?? [],
    events: (events.data ?? []).map((e) => ({
      sector: e.sector,
      kind: e.kind,
      at: e.created_at,
    })),
    serverTime: Date.now(),
  };
}
async function body(request: Request) {
  if (Number(request.headers.get('content-length')) > 8192)
    throw new Error('Слишком большая команда.');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Пустая команда.');
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        throw new Error('Слишком большая команда.');
      }
      text += decoder.decode(item.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } finally {
    reader.releaseLock();
  }
}

export async function GET(request: Request) {
  let stage = 'auth';
  try {
    const { user } = await authFromRequest(request);

    if (
      !checkRateLimit(
        `colonial-galaxy:read:${user?.id ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'public'}`,
        120,
      )
    )
      return json(
        {
          error: 'Слишком много запросов. Подключение будет повторено автоматически.',
        },
        429,
        { 'Retry-After': '60' },
      );
    const worldId = Number(new URL(request.url).searchParams.get('world') ?? 1);
    if (!Number.isSafeInteger(worldId) || worldId < 1 || worldId > 2147483647)
      return json({ error: 'Некорректный мир.' }, 400);
    const svc = createServiceClient();
    stage = 'world-list';
    const listed = await svc.rpc('colonial_world_list', {
      p_user: user?.id ?? null,
    });
    if (listed.error) throw listed.error;
    if (!(listed.data ?? []).some((w: { id: number }) => w.id === worldId))
      return json({ error: 'Мир не найден.' }, 404);
    stage = 'clock';
    if (user) await settleCombatClock(svc, worldId, user.id);
    const settled = user ? await settleEmpireClock(svc, user.id, Date.now(), worldId) : null;
    return json({
      worldId,
      worlds: listed.data,
      account: settled?.account ?? null,
      world: await overview(
        svc,
        user?.id ?? null,
        worldId,
        new URL(request.url).searchParams.get('compact') === '1',
        (value) => {
          stage = value;
        },
      ),
    });
  } catch (error) {
    console.warn('[colonial-galaxy]', galaxyReadDiagnostic(stage, error));
    return json(
      {
        error: 'Сервер галактики временно недоступен. Подключение будет повторено автоматически.',
        code: 'GALAXY_READ_UNAVAILABLE',
      },
      503,
      { 'Retry-After': '30' },
    );
  }
}
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== publicOrigin() && origin !== new URL(request.url).origin)
    return json({ error: 'Недопустимый Origin.' }, 403);
  if (
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  )
    return json({ error: 'Ожидается JSON.' }, 415);
  try {
    const { user } = await authFromRequest(request);
    if (!user) return json({ error: 'Войдите в аккаунт проекта.' }, 401);
    if (!checkRateLimit(`colonial-galaxy:write:${user.id}`, 90))
      return json({ error: 'Слишком много приказов.' }, 429, {
        'Retry-After': '60',
      });
    let parsed, worldId: number;
    const svc = createServiceClient();
    try {
      const raw = await body(request);
      worldId = raw?.worldId;
      if (!Number.isSafeInteger(worldId) || worldId < 0 || worldId > 2147483647)
        throw Error('Укажите мир.');
      if (raw.op === 'join') {
        if (Object.keys(raw).sort().join(',') !== 'op,worldId')
          throw Error('Некорректное вступление.');
        if (!checkRateLimit(`colonial-galaxy:join:${user.id}`, 5))
          return json({ error: 'Слишком много вступлений. Попробуйте позже.' }, 429, {
            'Retry-After': '60',
          });
        const joined = await svc.rpc('colonial_world_join', {
          p_user: user.id,
          p_requested: worldId,
          p_document: freshEmpire(),
        });
        if (joined.error) throw joined.error;
        return json({ worldId: joined.data, joined: true });
      }
      if (worldId < 1) throw Error('Укажите мир.');
      const { worldId: _, ...command } = raw;
      parsed = parseGalaxyCommand(command);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Некорректный приказ.' }, 400);
    }
    const now = Date.now();
    await settleCombatClock(svc, worldId, user.id, now);
    const { account } = await settleEmpireClock(svc, user.id, now, worldId);
    if (!account) return json({ error: 'Вы наблюдаете этот мир. Сначала вступите.' }, 403);
    const snap = await snapshot(svc, worldId);
    if (account.nextShiftAt <= now)
      return json({ error: 'Рассчитываются пропущенные смены. Обновите профиль.' }, 409);
    let defenderAccount: Awaited<ReturnType<typeof settleEmpireClock>>['account'] = null;
    let defenderId: string | null = null;
    if (
      parsed.command.op === 'sector' ||
      parsed.command.op === 'battle' ||
      parsed.command.op === 'flotillaBattle'
    ) {
      const defender = snap.sectors[parsed.command.sector]?.owner;
      if (defender && defender !== user.id) {
        await settleCombatClock(svc, worldId, defender, now);
        const settled = await settleEmpireClock(svc, defender, now, worldId);
        defenderAccount = settled.account;
        defenderId = defender;
        if (settled.account && settled.account.nextShiftAt <= now)
          return json({ error: 'Рассчитываются смены защитника. Обновите карту.' }, 409);
      }
    }
    if (account.version !== parsed.version || snap.revision !== parsed.worldVersion)
      return json(
        {
          error: 'Мир или профиль изменился. Обновите карту. Приказ не повторялся.',
        },
        409,
      );
    const command = parsed.command;
    if (command.op === 'flotillaBattle' || command.op === 'battle') {
      const id =
        command.op === 'flotillaBattle'
          ? command.id
          : account.profile.operations?.flotillas.find(
              (f) => f.location === command.sector && !f.voyage && !f.battle,
            )?.id;
      if (!id)
        return json(
          {
            error: 'Сначала сформируйте флотилию и прилетите в систему противника.',
          },
          400,
        );
      let next;
      try {
        next = startCombat(
          account.profile,
          defenderAccount?.profile,
          snap.sectors,
          user.id,
          id,
          command.sector,
          now,
          randomUUID(),
        );
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : 'Бой недоступен.' }, 400);
      }
      const saved = await svc.rpc('colonial_combat_commit', {
        p_world: worldId,
        p_id: next.state.id,
        p_version: 0,
        p_user: user.id,
        p_expected: account.version,
        p_defender: defenderId,
        p_defender_expected: defenderAccount?.version ?? null,
        p_world_version: snap.revision,
        p_document: next.profile,
        p_defender_document: next.defender ?? null,
        p_state: next.state,
        p_sector: null,
        p_start: true,
      });
      if (saved.error) throw saved.error;
      if (saved.data === null)
        return json({ error: 'Система или флот уже заняты. Обновите карту.' }, 409);
      return json({
        account: { ...account, version: saved.data, profile: next.profile },
        message: 'Бой начался. Сервер рассчитывает каждый залп по наступлении раунда.',
        worldChanged: true,
      });
    }
    if (command.op === 'sector' && command.mode === 'attack')
      return json(
        {
          error: 'Для атаки сформируйте флотилию и доставьте её в систему цели.',
        },
        400,
      );
    // Active fleets and their reserve defence cannot be reassigned while committed to combat.
    if (
      account.profile.operations?.active.length &&
      !['flotillaMove', 'flotillaCreate', 'flotillaDisband', 'visibility', 'admiraltyStop', 'admiraltyTransfer'].includes(command.op)
    )
      return json(
        {
          error: 'Дождитесь окончания боя перед изменением резерва, исследований или штаба.',
        },
        409,
      );
    let next;
    try {
      next = applyEmpire(account.profile, parsed.command, {
        user: user.id,
        sectors: snap.sectors,
        now: Date.now(),
        defender: defenderAccount?.profile,
      });
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Приказ недоступен.' }, 400);
    }
    const result = await svc.rpc(
      next.defender ? 'colonial_world_battle_commit' : 'colonial_world_commit',
      {
        ...(next.defender
          ? {
              p_defender: defenderId,
              p_defender_expected: defenderAccount?.version,
              p_defender_document: next.defender,
            }
          : {}),
        p_world_id: worldId,
        p_user: user.id,
        p_expected: account.version,
        p_world: snap.revision,
        p_document: next.profile,
        p_sector: next.sector ?? null,
        p_kind: parsed.command.op === 'sector' ? parsed.command.mode : null,
      },
    );
    if (result.error) throw result.error;
    if (result.data === null)
      return json({ error: 'Другой приказ уже изменил галактику. Обновите карту.' }, 409);
    // Never let an optional overview failure disguise a committed purchase/battle.
    return json({
      account: {
        version: result.data,
        profile: next.profile,
        nextShiftAt: account.nextShiftAt,
      },
      message: next.message,
      worldChanged: !!next.sector,
    });
  } catch {
    return json(
      {
        error:
          'Не удалось подтвердить приказ. Он мог сохраниться: обновите профиль перед повтором.',
      },
      503,
    );
  }
}
