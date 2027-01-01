import './globals.css';
import StorefrontAnalytics from '@/components/StorefrontAnalytics';
import ExitIntentPopup from '@/components/ExitIntentPopup';
import GlobalWhatsAppButton from '@/components/GlobalWhatsAppButton';
import { createAdminClient } from '@/lib/supabase-admin';
import { getSiteUrl, limitMetaText } from '@/lib/seo';
import { Fraunces, Manrope } from 'next/font/google';

const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap' });
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' });

const defaultTitle = 'Sanitary Napkins & 320mm Pads Online | PinkBox';
const defaultDescription = 'Shop sanitary pads, sanitary napkins and baby diapers online at PinkBox. Compare 320mm and everyday hygiene products, check current prices and order for delivery across India.';
const defaultKeywords = [
  'sanitary pads online',
  'sanitary napkins online',
  'baby diapers online',
  '320mm sanitary pads',
  'menstrual care products',
  'PinkBox',
];

export async function generateMetadata() {
  let settings = null;
  try {
    const db = createAdminClient();
    const { data } = await db
      .from('website_settings')
      .select('website_name,meta_title,meta_description')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();
    settings = data;
  } catch {
    // Use safe site-level metadata if the store settings are temporarily unavailable.
  }

  const mentionsRemovedCategory = /\b(bags?|tote|handbags?|office bags?)\b/i;
  const storedTitle = String(settings?.meta_title || '').trim();
  const storedDescription = String(settings?.meta_description || '').trim();
  const hasSanitaryNapkinTitle = /\bsanitary\s+napkins?\b/i.test(storedTitle);
  const hasSanitaryAndDiaperDescription =
    /\bsanitary\s+(?:pads?|napkins?)\b/i.test(storedDescription)
    && /\bbaby diapers?\b/i.test(storedDescription);
  const title = limitMetaText(
    storedTitle && hasSanitaryNapkinTitle && !mentionsRemovedCategory.test(storedTitle)
      ? storedTitle
      : defaultTitle,
    60,
  );
  const description = limitMetaText(
    storedDescription && hasSanitaryAndDiaperDescription && !mentionsRemovedCategory.test(storedDescription)
      ? storedDescription
      : defaultDescription,
    160,
  );
  const siteName = settings?.website_name || 'PinkBox';

  return {
    metadataBase: new URL(getSiteUrl()),
    title,
    description,
    applicationName: siteName,
    keywords: defaultKeywords,
    openGraph: {
      type: 'website',
      url: '/',
      siteName,
      title,
      description,
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
}

export default function RootLayout({ children }) {
  return <html lang="en" className={`${fraunces.variable} ${manrope.variable}`}><body><StorefrontAnalytics />{children}<GlobalWhatsAppButton /><ExitIntentPopup /></body></html>;
}
