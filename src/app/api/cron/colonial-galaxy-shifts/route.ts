import { NextResponse } from 'next/server';
import { runCronTask } from '@/lib/cronAuth';
import { createServiceClient } from '@/lib/supabaseServer';
import { runDueGalaxyShifts } from '@/lib/colonialGalaxyClock';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;
export async function GET(request: Request) {
  return runCronTask(request, 'colonial-galaxy-shifts', async () => {
    const result = await runDueGalaxyShifts(createServiceClient());
    return NextResponse.json(result, {
      status: result.ok ? 200 : 500,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  });
}
export const POST = GET;
