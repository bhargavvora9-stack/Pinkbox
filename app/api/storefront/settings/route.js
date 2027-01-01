import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const db = createAdminClient();
    const { data: store, error: storeError } = await db
      .from('website_settings')
      .select('company_id,website_name,slug,logo_url,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,announcement_text,free_shipping_threshold,default_shipping_charge,cod_enabled,online_payment_enabled,shipping_enabled')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();

    if (storeError) throw storeError;
    if (!store) {
      return Response.json(
        { error: 'PinkBox store is not configured.' },
        { status: 404, headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' } },
      );
    }

    const [menuResult, themeResult, footerResult] = await Promise.all([
      db.from('website_menus')
        .select('location,name,items')
        .eq('company_id', store.company_id)
        .eq('location', 'header')
        .maybeSingle(),
      db.from('website_theme_settings')
        .select('settings')
        .eq('company_id', store.company_id)
        .maybeSingle(),
      db.from('website_footer_settings')
        .select('columns,social_links,copyright_text')
        .eq('company_id', store.company_id)
        .maybeSingle(),
    ]);

    const queryError = menuResult.error || themeResult.error || footerResult.error;
    if (queryError) throw queryError;

    const settings = {
      website_name: store.website_name,
      slug: store.slug,
      logo_url: store.logo_url,
      phone: store.phone,
      whatsapp_number: store.whatsapp_number,
      email: store.email,
      address: store.address,
      instagram_url: store.instagram_url,
      facebook_url: store.facebook_url,
      youtube_url: store.youtube_url,
      announcement_text: store.announcement_text,
      free_shipping_threshold: store.free_shipping_threshold,
      default_shipping_charge: store.default_shipping_charge,
      cod_enabled: store.cod_enabled,
      online_payment_enabled: store.online_payment_enabled,
      shipping_enabled: store.shipping_enabled,
    };

    return Response.json(
      {
        settings,
        headerMenu: menuResult.data || null,
        theme: themeResult.data?.settings || {},
        footer: footerResult.data || null,
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' } },
    );
  } catch (error) {
    console.error('Public storefront settings failed:', error);
    return Response.json(
      { error: 'Storefront settings are temporarily unavailable.' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' } },
    );
  }
}
