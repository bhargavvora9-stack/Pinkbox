import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const db = createAdminClient();
    const { data, error } = await db
      .from('website_settings')
      .select('ga4_measurement_id,meta_pixel_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      console.error('Storefront analytics config lookup failed:', error.message);
      return Response.json(
        { error: 'Analytics configuration is temporarily unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'no-store, max-age=0' } },
      );
    }

    return Response.json(
      {
        ga4_measurement_id: data?.ga4_measurement_id || '',
        meta_pixel_id: data?.meta_pixel_id || '',
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  } catch (error) {
    console.error('Storefront analytics config failed:', error);
    return Response.json(
      { error: 'Analytics configuration is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  }
}
