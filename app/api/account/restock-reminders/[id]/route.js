import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function DELETE(_request, { params }) {
  // Preview deployments use the production database but must remain read-only.
  if (process.env.VERCEL_ENV !== 'production') {
    return Response.json({ error: 'Reminder changes are disabled in Preview. Use the live PinkBox store.' }, { status: 403 });
  }

  try {
    const { id } = await params;
    if (!UUID_PATTERN.test(String(id || ''))) {
      return Response.json({ error: 'Invalid reminder.' }, { status: 400 });
    }

    const jar = await cookies();
    const auth = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { cookies: { getAll() { return jar.getAll(); }, setAll() {} } }
    );
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user?.id || !user?.email) {
      return Response.json({ error: 'Please sign in to manage reminders.' }, { status: 401 });
    }

    const db = createAdminClient();
    const { data: settings, error: settingsError } = await db.from('website_settings')
      .select('company_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();

    if (settingsError || !settings?.company_id) {
      return Response.json({ error: 'PinkBox is temporarily unavailable.' }, { status: 500 });
    }

    const { data, error } = await db.from('website_customer_restock_reminders')
      .update({ status: 'cancelled', last_error: null, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('company_id', settings.company_id)
      .eq('user_id', user.id)
      .in('status', ['active', 'paused'])
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('Restock reminder cancel failed:', error);
      return Response.json({ error: 'Unable to cancel this reminder.' }, { status: 500 });
    }
    if (!data) return Response.json({ error: 'Reminder not found.' }, { status: 404 });

    return Response.json({ ok: true });
  } catch (error) {
    console.error('Restock reminder DELETE failed:', error);
    return Response.json({ error: 'Unable to cancel this reminder.' }, { status: 500 });
  }
}
