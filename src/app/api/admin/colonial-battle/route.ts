import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/billing/auth';
import { checkRateLimit } from '@/lib/rateLimit';
import { publicOrigin } from '@/lib/siteUrl';
import { runBattleScenario } from '@/lib/colonialBattleLab';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function POST(request: Request) {
  try {
    const auth = await requireAdmin(request);
    if ('response' in auth) return auth.response;
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin && origin !== publicOrigin())
      return json({ error: 'Недопустимый Origin.' }, 403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return json({ error: 'Ожидается JSON.' }, 415);
    if (!checkRateLimit(`colonial-battle-lab:${auth.actor.userId}`, 30))
      return json({ error: 'Слишком много тестов.' }, 429);
    if (Number(request.headers.get('content-length')) > 16000)
      return json({ error: 'Слишком большой сценарий.' }, 413);
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'Пустой сценарий.' }, 400);
    const decoder = new TextDecoder();
    let text = '',
      size = 0;
    try {
      while (true) {
        const item = await reader.read();
        if (item.done) break;
        size += item.value.byteLength;
        if (size > 16000) {
          await reader.cancel();
          return json({ error: 'Слишком большой сценарий.' }, 413);
        }
        text += decoder.decode(item.value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    try {
      return json({ sandbox: true, ...runBattleScenario(JSON.parse(text)) });
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Некорректный сценарий.' }, 400);
    }
  } catch {
    return json({ error: 'Полигон временно недоступен.' }, 503);
  }
}
