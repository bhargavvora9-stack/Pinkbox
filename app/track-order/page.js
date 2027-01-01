import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import GuestOrderTracker from '@/components/GuestOrderTracker';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'Track Your Order | PinkBox',
  description: 'Check the status of your PinkBox order using your order number and registered mobile number.',
};

export default async function TrackOrderPage() {
  let settings = {};
  try {
    const db = createAdminClient();
    const { data } = await db
      .from('website_settings')
      .select('website_name,logo_url,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,announcement_text')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();
    settings = data || {};
  } catch {
    // Keep guest order tracking available even when optional site settings fail.
  }

  return (
    <div className="min-h-screen bg-[#fffaf7]">
      <ZipReferenceHeader settings={settings} />
      <main className="container mx-auto px-4 py-10 md:py-14">
        <GuestOrderTracker />
      </main>
      <ZipReferenceFooter settings={settings} />
    </div>
  );
}
