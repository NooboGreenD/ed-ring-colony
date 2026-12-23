import { NextResponse } from 'next/server';
import { authFromRequest } from '@/lib/supabaseServer';
export const dynamic = 'force-dynamic';
const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  Vary: 'Cookie, Authorization',
};
/** No user-id parameter: the only available catalogue belongs to the verified session. */
export async function GET(request: Request) {
  try {
    const { user, supabase } = await authFromRequest(request);
    if (!user)
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers },
      );
    const params = new URL(request.url).searchParams;
    if ([...params.keys()].some((k) => k !== 'after'))
      return NextResponse.json(
        { error: 'Unsupported query parameter' },
        { status: 400, headers },
      );
    const after = params.get('after');
    if (after && (after.length > 120 || /[\u0000-\u001f]/.test(after)))
      return NextResponse.json(
        { error: 'Invalid cursor' },
        { status: 400, headers },
      );
    let q = supabase
      .from('pilot_visited_systems')
      .select('system_key,system_name,x,y,z,last_visited_at')
      .eq('user_id', user.id)
      .order('system_key', { ascending: true })
      .limit(1000);
    if (after) q = q.gt('system_key', after);
    const { data, error } = await q;
    if (error || !Array.isArray(data))
      return NextResponse.json(
        { error: 'Visit catalogue unavailable' },
        { status: 503, headers },
      );
    return NextResponse.json(
      {
        systems: data.map((p) => ({
          key: p.system_key,
          name: p.system_name,
          x: p.x,
          y: p.y,
          z: p.z,
          lastVisitedAt: p.last_visited_at,
        })),
        next: data.length === 1000 ? data[data.length - 1].system_key : null,
      },
      { headers },
    );
  } catch {
    return NextResponse.json(
      { error: 'Visit catalogue unavailable' },
      { status: 503, headers },
    );
  }
}
