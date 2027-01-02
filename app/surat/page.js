import { createAdminClient } from '@/lib/supabase-admin';
import Link from 'next/link';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import { absoluteUrl, limitMetaText, safeJsonLd } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DEFAULT_ADDRESS = 'B - 20, Dhiraj Compound Road, Simada Gam, Nana Varachha, Surat, Gujarat 395006, India';
const GOOGLE_MAPS_URL = 'https://maps.google.com/maps?cid=4149647135231733382';

async function getStoreSettings() {
  const db = createAdminClient();
  const { data } = await db
    .from('website_settings')
    .select('company_id,website_name,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,logo_url')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  return data;
}

function normalizeIndianPhone(value) {
  const digits = String(value || '').replace(/\\D/g, '');
  if (digits.length === 10) return '+91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '+91' + digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return '+' + digits;
  return '';
}

export async function generateMetadata() {
  const settings = await getStoreSettings();
  const title = 'Sanitary Pads & Baby Diapers in Surat | PinkBox';
  const description = limitMetaText(
    'Shop sanitary pads, sanitary napkins and 7 Soft baby diapers from PinkBox in Nana Varachha, Surat. Compare packs online and enquire about retail or bulk supply.',
    160,
  );

  return {
    title,
    description,
    alternates: { canonical: absoluteUrl('/surat') },
    openGraph: { title, description, url: absoluteUrl('/surat'), type: 'website', images: settings?.logo_url ? [settings.logo_url] : undefined },
    twitter: { card: 'summary', title, description },
  };
}

export default async function SuratLocalPage() {
  const settings = await getStoreSettings();
  if (!settings) return null;

  const name = settings.website_name || 'PinkBox';
  const address = String(settings.address || DEFAULT_ADDRESS).trim();
  const phone = normalizeIndianPhone(settings.phone);
  const whatsapp = normalizeIndianPhone(settings.whatsapp_number);
  const mapsEmbedUrl = 'https://www.google.com/maps?q=' + encodeURIComponent(address) + '&output=embed';
  const localBusiness = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': absoluteUrl('/surat#local-business'),
    name: 'Sanitary Napkins & Baby Diaper',
    alternateName: name,
    url: absoluteUrl('/surat'),
    description: 'A Surat-based shop and wholesaler for sanitary pads, sanitary napkins and baby diapers, with retail ordering and bulk enquiries.',
    telephone: phone || undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'B - 20, Dhiraj Compound Road, Simada Gam, Nana Varachha',
      addressLocality: 'Surat',
      addressRegion: 'Gujarat',
      postalCode: '395006',
      addressCountry: 'IN',
    },
    openingHoursSpecification: [{
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: [
        'https://schema.org/Monday',
        'https://schema.org/Tuesday',
        'https://schema.org/Wednesday',
        'https://schema.org/Thursday',
        'https://schema.org/Friday',
        'https://schema.org/Saturday',
        'https://schema.org/Sunday',
      ],
      opens: '09:00',
      closes: '20:00',
    }],
    hasMap: GOOGLE_MAPS_URL,
    areaServed: { '@type': 'Country', name: 'India' },
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <ZipReferenceHeader settings={settings} />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(localBusiness) }} />
        <section className="bg-gradient-to-br from-[#fff5f8] via-white to-[#f6f0fb]">
          <div className="mx-auto max-w-6xl px-5 py-14 md:py-20">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#b72d62]">PinkBox · Nana Varachha, Surat</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight text-[#2e1c2a] md:text-5xl">
              Sanitary Pads & Baby Diapers in Surat
            </h1>
            <p className="mt-5 max-w-3xl text-base leading-8 text-[#604d5b] md:text-lg">
              Explore sanitary pads and sanitary napkins alongside 7 Soft baby diapers at PinkBox. Compare product sizes, pack counts, listed features and current prices online, or send an enquiry for retail and bulk requirements.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/collections/sanitary-pads" className="inline-flex items-center justify-center rounded-full bg-[#d9295f] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#bd2453]">
                Shop sanitary pads
              </Link>
              <Link href="/collections/baby-diapers" className="inline-flex items-center justify-center rounded-full border border-[#d9295f] px-6 py-3 text-sm font-semibold text-[#b72d62] hover:bg-white">
                Shop baby diapers
              </Link>
              <Link href="/#contact" className="inline-flex items-center justify-center rounded-full border border-[#d8cbd2] px-6 py-3 text-sm font-semibold text-[#604d5b] hover:bg-white">
                Bulk enquiry
              </Link>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1fr_1fr] md:py-16">
          <div>
            <h2 className="text-2xl font-bold text-foreground">PinkBox in Nana Varachha, Surat</h2>
            <p className="mt-4 leading-7 text-muted-foreground">
              PinkBox is an independently run online store based in Surat, Gujarat. The catalogue focuses on everyday hygiene essentials, including sanitary pads and napkins, plus baby diapers. Product pages show the available brand, variant, pack quantity, listed details and current availability.
            </p>
            <p className="mt-4 leading-7 text-muted-foreground">
              Retail customers can order online. Retailers, schools, NGOs and other organisations can use the enquiry form to ask about bulk requirements. Delivery information and availability are confirmed by destination pincode.
            </p>
            <div className="mt-7 space-y-3 rounded-2xl border border-border bg-card p-5">
              <h3 className="font-semibold text-foreground">Business location</h3>
              <p className="text-sm leading-6 text-muted-foreground">{address}</p>
              <p className="text-sm text-muted-foreground">Listed business hours: Monday to Sunday, 9:00 AM–8:00 PM.</p>
              <div className="flex flex-wrap gap-4 text-sm font-semibold">
                <a href={GOOGLE_MAPS_URL} target="_blank" rel="noopener noreferrer" className="text-[#b72d62] underline underline-offset-4">Open Google Maps directions</a>
                {phone && <a href={'tel:' + phone} className="text-[#b72d62] underline underline-offset-4">Call PinkBox</a>}
                {whatsapp && <a href={'https://wa.me/' + whatsapp.replace(/\\D/g, '') + '?text=' + encodeURIComponent('Hi PinkBox, I have a product or order enquiry.')} target="_blank" rel="noopener noreferrer" className="text-[#168B45] underline underline-offset-4">WhatsApp PinkBox</a>}
              </div>
            </div>
          </div>
          <div className="min-h-[320px] overflow-hidden rounded-2xl border border-border bg-muted">
            <iframe
              title="PinkBox business location in Nana Varachha, Surat"
              src={mapsEmbedUrl}
              width="100%"
              height="100%"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              className="min-h-[320px] w-full border-0"
            />
          </div>
        </section>

        <section className="border-y border-border bg-[#fff9fb]">
          <div className="mx-auto grid max-w-6xl gap-6 px-5 py-12 md:grid-cols-3">
            <div>
              <h2 className="font-semibold text-foreground">Sanitary pads & napkins</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Compare sizes, pack counts and listed product details before choosing a pack.</p>
              <Link href="/collections/sanitary-pads" className="mt-3 inline-block text-sm font-semibold text-[#b72d62] underline underline-offset-4">Browse sanitary pads</Link>
            </div>
            <div>
              <h2 className="font-semibold text-foreground">7 Soft baby diapers</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Review the size guide and check the exact pack details and availability on each product page.</p>
              <Link href="/collections/baby-diapers" className="mt-3 inline-block text-sm font-semibold text-[#b72d62] underline underline-offset-4">Browse baby diapers</Link>
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Delivery across India</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">PinkBox currently offers free standard shipping across India, subject to pincode availability. Read the shipping policy for processing and delivery timelines.</p>
              <Link href="/pages/shipping-policy" className="mt-3 inline-block text-sm font-semibold text-[#b72d62] underline underline-offset-4">View shipping policy</Link>
            </div>
          </div>
        </section>
      </main>
      <ZipReferenceFooter settings={settings} />
    </div>
  );
}
