import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const escapeLikePattern = (value) => String(value || '').replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');

export async function GET() {
  try {
    const jar = await cookies();
    const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      cookies: { getAll() { return jar.getAll(); }, setAll() {} },
    });
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user?.email) return Response.json({ error: 'Unauthorized.' }, { status: 401 });

    const db = createAdminClient();
    const { data: settings, error: settingsError } = await db
      .from('website_settings')
      .select('company_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();
    if (settingsError || !settings?.company_id) return Response.json({ error: 'Store unavailable.' }, { status: 404 });

    const qualifyingStatuses = ['paid', 'captured', 'success'];
    const pageSize = 1000;
    let offset = 0;
    let eligibleSpend = 0;
    let qualifyingOrders = 0;

    while (true) {
      const { data, error } = await db
        .from('website_orders')
        .select('subtotal,discount_amount')
        .eq('company_id', settings.company_id)
        .eq('is_test', false)
        .eq('order_status', 'delivered')
        .in('payment_status', qualifyingStatuses)
        .ilike('customer_email', escapeLikePattern(user.email))
        .order('created_at', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) return Response.json({ error: 'Unable to calculate loyalty points.' }, { status: 500 });

      const rows = data || [];
      qualifyingOrders += rows.length;
      for (const row of rows) {
        eligibleSpend += Math.max(0, Number(row.subtotal || 0) - Number(row.discount_amount || 0));
      }
      if (rows.length < pageSize) break;
      offset += pageSize;
    }

    return Response.json({
      points: Math.floor(eligibleSpend / 100),
      eligible_spend: Number(eligibleSpend.toFixed(2)),
      qualifying_orders: qualifyingOrders,
      earn_rate: 1,
      earn_every: 100,
      redemption_enabled: false,
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate', Vary: 'Cookie' },
    });
  } catch (error) {
    console.error('Account loyalty GET failed:', error);
    return Response.json({ error: 'Unable to load loyalty details.' }, { status: 500 });
  }
}
