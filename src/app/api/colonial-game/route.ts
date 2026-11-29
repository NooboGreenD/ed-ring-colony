import { NextResponse } from 'next/server';
/** Retired mission API must not recreate old profiles or bypass world revisions. */
export function GET() {
  return NextResponse.json(
    { error: 'Миссии закрыты. Обновите страницу ColonialGame: доступна бесконечная галактика v3.' },
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  );
}
export const POST = GET;
