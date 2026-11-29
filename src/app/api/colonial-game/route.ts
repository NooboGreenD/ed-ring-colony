import { randomInt, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authFromRequest } from '@/lib/requestUser';
import { createServiceClient } from '@/lib/supabaseServer';
import { checkRateLimit } from '@/lib/rateLimit';
import { publicOrigin } from '@/lib/siteUrl';
import {
  GAME_RULES,
  freshProfile,
  levelForXp,
  prepareCommand,
  type GameAccount,
  type GameProfile,
} from '@/lib/colonialGameProgression';
import { parseAccountCommand } from '@/lib/colonialGameProtocol';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const PRIVATE = { 'Cache-Control': 'private, no-store', Vary: 'Authorization, Cookie' };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE });
type Service = ReturnType<typeof createServiceClient>;
async function load(svc: Service, userId: string): Promise<GameAccount> {
  const { data, error } = await svc
    .from('colonial_game_profiles')
    .select('version,document')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { version: 0, profile: freshProfile() };
  const profile = data.document as GameProfile;
  if (profile.schema !== 1 || profile.rules !== GAME_RULES) throw new Error('incompatible game rules');
  return { version: data.version, profile };
}
async function leaderboard(svc: Service, userId: string) {
  const { data, error } = await svc
    .from('colonial_game_profiles')
    .select('user_id,xp,wins,best_score')
    .eq('rules_version', GAME_RULES)
    .eq('visible', true)
    .gt('best_score', 0)
    .order('best_score', { ascending: false })
    .order('user_id', { ascending: true })
    .limit(50);
  if (error) throw error;
  const rows = data ?? [];
  const names = new Map<string, string>();
  if (rows.length) {
    const profiles = await svc
      .from('public_profiles')
      .select('id,cmdr_name')
      .in(
        'id',
        rows.map((r) => r.user_id),
      );
    if (profiles.error) throw profiles.error;
    for (const p of profiles.data ?? []) names.set(p.id, p.cmdr_name || 'CMDR');
  }
  return rows.map((r, i) => ({
    rank: i + 1,
    name: names.get(r.user_id) ?? 'CMDR',
    score: r.best_score,
    level: levelForXp(r.xp),
    wins: r.wins,
    isYou: r.user_id === userId,
  }));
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
    // Project sessions only: never use billing's development preview-admin fallback.
    const { user } = await authFromRequest(request);
    if (!user) return json({ error: 'Войдите в аккаунт проекта.' }, 401);
    if (!checkRateLimit(`colonial-game:read:${user.id}`, 120))
      return json({ error: 'Слишком много запросов.' }, 429);
    const svc = createServiceClient();
    const account = await load(svc, user.id);
    return json({ account, leaderboard: await leaderboard(svc, user.id) });
  } catch {
    return json(
      {
        error:
          'Аккаунтный режим временно недоступен. Проверьте подключение и установку миграции ColonialGame.',
      },
      503,
    );
  }
}
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  // nginx may pass Docker's internal Host; trust configured public origin,
  // not arbitrary X-Forwarded-Host headers. Same-origin dev/preview also works.
  if (origin && origin !== publicOrigin() && origin !== new URL(request.url).origin)
    return json({ error: 'Недопустимый источник запроса.' }, 403);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return json({ error: 'Ожидается JSON-команда.' }, 415);
  try {
    const { user } = await authFromRequest(request);
    if (!user) return json({ error: 'Войдите в аккаунт проекта.' }, 401);
    if (!checkRateLimit(`colonial-game:write:${user.id}`, 90))
      return json({ error: 'Слишком много команд. Подождите минуту.' }, 429);
    let parsed;
    try {
      parsed = parseAccountCommand(await body(request));
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Некорректная команда.' }, 400);
    }
    const svc = createServiceClient();
    const account = await load(svc, user.id);
    if (account.version !== parsed.version)
      return json(
        { error: 'Профиль изменился в другой вкладке. Обновите данные; команда не была повторена.' },
        409,
      );
    let next;
    try {
      next = prepareCommand(account.profile, parsed.command, {
        id: randomUUID(),
        seed: randomInt(0, 0x100000000),
      });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Команда недоступна.' }, 400);
    }
    const result = await svc.rpc('colonial_game_commit', {
      p_user: user.id,
      p_expected: account.version,
      p_document: next,
    });
    if (result.error) throw result.error;
    if (result.data === null)
      return json({ error: 'Другая команда уже изменила профиль. Обновите данные.' }, 409);
    // Ranking is loaded separately: a failed optional ranking read must never
    // turn an already committed command into an apparent failed write.
    return json({ account: { version: result.data, profile: next } });
  } catch {
    return json(
      {
        error:
          'Не удалось подтвердить команду. Обновите профиль перед повтором; локальные данные не отправлялись на сервер.',
      },
      503,
    );
  }
}
