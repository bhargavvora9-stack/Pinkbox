import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const noStoreHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
};

export async function GET() {
  try {
    const db = createAdminClient();
    const { data, error } = await db
      .from('website_settings')
      .select('ga4_measurement_id,meta_pixel_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();

    if (error) throw error;

    // These are public measurement identifiers, not secret credentials.
    return Response.json({
      ga4_measurement_id: data?.ga4_measurement_id || '',
      meta_pixel_id: data?.meta_pixel_id || '',
    }, { headers: noStoreHeaders });
  } catch (error) {
    console.error('PinkBox tracking config request failed:', error);
    return Response.json(
      { error: 'Tracking configuration is temporarily unavailable.' },
      { status: 503, headers: noStoreHeaders },
    );
  }
}
