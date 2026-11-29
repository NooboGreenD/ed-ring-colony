import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabaseServer';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// Public reference names only. No identity, membership, stock or owner IDs.
export async function GET() {
  try {
    const { data, error } = await createServiceClient().rpc('colonial_system_name_snapshot');
    if (error) throw error;
    return NextResponse.json(
      { names: data ?? {} },
      { headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' } },
    );
  } catch {
    return NextResponse.json(
      { names: {}, error: 'Каталог названий временно недоступен.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
