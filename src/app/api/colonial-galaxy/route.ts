import { NextResponse } from 'next/server';
import { authFromRequest } from '@/lib/requestUser';
import { createServiceClient } from '@/lib/supabaseServer';
import { checkRateLimit } from '@/lib/rateLimit';
import { publicOrigin } from '@/lib/siteUrl';
import {
  GALAXY_SIZE,
  freshEmpire,
  normalizeEmpire,
  applyEmpire,
  type EmpireAccount,
  type SectorState,
  type GalaxyWorld,
} from '@/lib/colonialGalaxy';
import { parseGalaxyCommand } from '@/lib/colonialGalaxyProtocol';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Authorization, Cookie' },
  });
type Service = ReturnType<typeof createServiceClient>;
async function load(svc: Service, user: string): Promise<EmpireAccount> {
  const { data, error } = await svc
    .from('colonial_game_profiles')
    .select('version,document')
    .eq('user_id', user)
    .maybeSingle();
  if (error) throw error;
  return data
    ? { version: data.version, profile: normalizeEmpire(data.document) }
    : { version: 0, profile: freshEmpire() };
}
async function snapshot(svc: Service): Promise<{ revision: number; sectors: SectorState[] }> {
  const { data, error } = await svc.rpc('colonial_galaxy_snapshot');
  if (error || !data?.revision || data.sectors?.length !== GALAXY_SIZE)
    throw error ?? Error('Galaxy migration missing');
  return data;
}
async function overview(svc: Service, user: string): Promise<GalaxyWorld> {
  const snap = await snapshot(svc);
  const owners = [...new Set(snap.sectors.flatMap((s) => (s.owner ? [s.owner] : [])))];
  const names = new Map<string, string>();
  // Keep PostgREST URLs below proxy request-line limits as the world grows.
  for (let start = 0; start < owners.length; start += 80) {
    const batch = owners.slice(start, start + 80);
    const flags = await svc.from('colonial_game_profiles').select('user_id,visible').in('user_id', batch);
    if (flags.error) throw flags.error;
    const visible = (flags.data ?? []).filter((p) => p.visible).map((p) => p.user_id);
    if (visible.length) {
      const people = await svc.from('public_profiles').select('id,cmdr_name').in('id', visible);
      if (people.error) throw people.error;
      for (const p of people.data ?? []) names.set(p.id, (p.cmdr_name || 'CMDR').slice(0, 64));
    }
  }
  const rank = await svc.rpc('colonial_galaxy_ranking', { p_user: user });
  if (rank.error) throw rank.error;
  const events = await svc
    .from('colonial_galaxy_events')
    .select('sector,kind,created_at')
    .order('id', { ascending: false })
    .limit(12);
  if (events.error) throw events.error;
  // Stable palette only; never expose owner IDs or private profile/stock.
  const color = (id: string) => Array.from(id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % 6;
  return {
    revision: snap.revision,
    sectors: snap.sectors.map((s) => ({
      id: s.id,
      relation: !s.owner ? 'neutral' : s.owner === user ? 'own' : 'rival',
      name: !s.owner
        ? 'Свободная система'
        : s.owner === user
          ? 'Ваше владение'
          : (names.get(s.owner) ?? 'Закрытый позывной'),
      color: s.owner === user ? 0 : s.owner ? 1 + (color(s.owner) % 5) : 6,
      garrison: s.owner ? s.garrison : 0,
      development: s.owner ? (s.development ?? 1) : 0,
      shieldUntil: s.owner ? s.shieldUntil : 0,
      version: s.version,
    })),
    leaderboard: rank.data ?? [],
    events: (events.data ?? []).map((e) => ({ sector: e.sector, kind: e.kind, at: e.created_at })),
    serverTime: Date.now(),
  };
}
async function body(request: Request) {
  if (Number(request.headers.get('content-length')) > 8192) throw new Error('Слишком большая команда.');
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
  try {
    const { user } = await authFromRequest(request);
    if (!user) return json({ error: 'Войдите в аккаунт проекта.' }, 401);
    if (!checkRateLimit(`colonial-galaxy:read:${user.id}`, 120))
      return json({ error: 'Слишком много запросов.' }, 429);
    const svc = createServiceClient();
    return json({ account: await load(svc, user.id), world: await overview(svc, user.id) });
  } catch {
    return json({ error: 'Галактика недоступна. Проверьте подключение и миграцию v3.' }, 503);
  }
}
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== publicOrigin() && origin !== new URL(request.url).origin)
    return json({ error: 'Недопустимый Origin.' }, 403);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return json({ error: 'Ожидается JSON.' }, 415);
  try {
    const { user } = await authFromRequest(request);
    if (!user) return json({ error: 'Войдите в аккаунт проекта.' }, 401);
    if (!checkRateLimit(`colonial-galaxy:write:${user.id}`, 90))
      return json({ error: 'Слишком много приказов.' }, 429);
    let parsed;
    try {
      parsed = parseGalaxyCommand(await body(request));
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Некорректный приказ.' }, 400);
    }
    const svc = createServiceClient();
    const account = await load(svc, user.id);
    const snap = await snapshot(svc);
    if (account.version !== parsed.version || snap.revision !== parsed.worldVersion)
      return json({ error: 'Мир или профиль изменился. Обновите карту. Приказ не повторялся.' }, 409);
    let next;
    try {
      next = applyEmpire(account.profile, parsed.command, {
        user: user.id,
        sectors: snap.sectors,
        now: Date.now(),
      });
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Приказ недоступен.' }, 400);
    }
    const result = await svc.rpc('colonial_galaxy_commit', {
      p_user: user.id,
      p_expected: account.version,
      p_world: snap.revision,
      p_document: next.profile,
      p_sector: next.sector ?? null,
      p_kind: parsed.command.op === 'sector' ? parsed.command.mode : null,
    });
    if (result.error) throw result.error;
    if (result.data === null)
      return json({ error: 'Другой приказ уже изменил галактику. Обновите карту.' }, 409);
    // Never let an optional overview failure disguise a committed purchase/battle.
    return json({
      account: { version: result.data, profile: next.profile },
      message: next.message,
      worldChanged: !!next.sector,
    });
  } catch {
    return json(
      { error: 'Не удалось подтвердить приказ. Он мог сохраниться: обновите профиль перед повтором.' },
      503,
    );
  }
}
