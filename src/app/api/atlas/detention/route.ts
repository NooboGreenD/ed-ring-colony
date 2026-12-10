import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { loadDetentionCatalogue } from '@/lib/detentionStore';
export const dynamic='force-dynamic';
/** Public static locations only; no pilot data, credentials, inventories or financial data. */
export async function GET(){
 const catalogue=await loadDetentionCatalogue(supabaseAdmin);
 return NextResponse.json(catalogue,{headers:{'Cache-Control':'public, max-age=60, s-maxage=300'}});
}
