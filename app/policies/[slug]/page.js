import { notFound } from 'next/navigation';
import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase-admin';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';

const INFO_PAGES = {
  shipping: {
    title: 'Shipping Policy',
    description: 'How and when Pink Box orders are delivered.',
    sections: [
      { heading: 'Delivery areas', body: 'We currently offer shipping across India under the active shipping rules configured for PinkBox. Enter your 6-digit PIN code on a product page or at checkout to verify the postal area.' },
      { heading: 'Delivery estimate', body: 'Orders are generally dispatched within 1–2 working days and usually arrive in 3–7 working days. These are estimates, not guaranteed delivery dates. PIN code lookup verifies the postal area; it does not provide a live courier serviceability check or an exact delivery date.' },
      { heading: 'Shipping charges', body: 'The applicable shipping charge is calculated using the current order and product shipping rules and is shown at checkout before you place the order. Any shipping charge will be visible in the order total.' },
      { heading: 'Cash on Delivery (COD)', body: 'Any applicable COD fee is shown separately at checkout before you place the order. The checkout total is the final amount to review before confirming.' },
      { heading: 'Discreet packaging', body: 'Every order ships in plain, discreet packaging.' },
      { heading: 'Order tracking', body: 'Use the secure tracking link in your order confirmation, or visit the Track Order page and enter your order number and mobile number.' },
    ],
  },
  returns: {
    title: 'Returns & Refunds',
    description: 'Our policy on returns, replacements and refunds.',
    sections: [
      { heading: 'Hygiene products', body: 'For hygiene reasons, opened packs cannot be returned.' },
      { heading: 'Damaged or incorrect items', body: 'If your order arrives damaged or you receive an incorrect item, contact PinkBox within 7 days of delivery. Share your order number and clear photos of the item and outer packaging so our team can review the issue and arrange a replacement or refund.' },
      { heading: 'How to request help', body: 'Keep your order number ready when contacting us. Requests made after the 7-day reporting window may not be eligible for replacement or refund.' },
      { heading: 'Refund timeline', body: 'Approved refunds are processed to the original payment method within 5–7 working days.' },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    description: 'How Pink Box collects and uses your information.',
    sections: [
      { heading: 'What we collect', body: 'Your name, contact details and order information when you shop, subscribe or send an enquiry.' },
      { heading: 'How we use it', body: 'To process orders, reply to enquiries and — only if you opt in — send offers by email or WhatsApp.' },
      { heading: 'Your choices', body: 'You can unsubscribe at any time or ask us to delete your data by contacting us.' },
    ],
  },
  terms: {
    title: 'Terms of Service',
    description: 'Terms for using the Pink Box website.',
    sections: [
      { heading: 'Orders', body: 'All orders are subject to availability and confirmation of payment.' },
      { heading: 'Pricing', body: 'Prices are in INR and include applicable taxes unless stated otherwise.' },
      { heading: 'Health note', body: 'Our products are for personal hygiene. For medical concerns, please consult a doctor.' },
    ],
  },
};

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const page = INFO_PAGES[slug];
  if (!page) return { title: 'Not found | Pink Box', robots: { index: false } };
  return { title: page.title + ' | Pink Box', description: page.description };
}

export const dynamic = 'force-dynamic';

async function getSupportContact() {
  try {
    const db = createAdminClient();
    const { data } = await db
      .from('website_settings')
      .select('phone,email,whatsapp_number')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();
    return data || {};
  } catch {
    return {};
  }
}

export default async function PolicyPage({ params }) {
  const { slug } = await params;
  const page = INFO_PAGES[slug];
  if (!page) notFound();

  const support = await getSupportContact();
  const phone = String(support.phone || '').trim();
  const email = String(support.email || '').trim();
  const whatsappDigits = String(support.whatsapp_number || support.phone || '').replace(/\D/g, '');
  const whatsappNumber = whatsappDigits.length === 10 ? '91' + whatsappDigits : whatsappDigits;
  const whatsappHref = whatsappNumber
    ? 'https://wa.me/' + whatsappNumber + '?text=' + encodeURIComponent('Hi PinkBox, I need help with my order. Order number: ')
    : '';

  return (
    <div className="min-h-screen bg-background">
      <ZipReferenceHeader />
      <main className="container mx-auto max-w-3xl px-4 py-12 md:py-16">
        <h1 className="font-display text-3xl font-semibold text-foreground md:text-5xl">{page.title}</h1>
        <p className="mt-3 text-muted-foreground">{page.description}</p>
        <div className="mt-10 space-y-8">
          {page.sections.map((section) => <section key={section.heading}><h2 className="font-display text-xl font-semibold text-foreground">{section.heading}</h2><p className="mt-2 leading-relaxed text-muted-foreground">{section.body}</p></section>)}
        </div>
        {['shipping', 'returns'].includes(slug) && (
        <section className="mt-12 rounded-2xl border border-border bg-secondary/40 p-6">
          <h2 className="font-display text-xl font-semibold text-foreground">
            {slug === 'returns' ? 'Need help with a replacement or refund?' : 'Need help with delivery?'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Keep your order number ready so our team can help you with the right order.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/track-order" className="inline-flex min-h-10 items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              Track your order
            </Link>
            {whatsappHref && <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center justify-center rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground">WhatsApp support</a>}
            {phone && <a href={'tel:' + phone.replace(/[^\d+]/g, '')} className="inline-flex min-h-10 items-center justify-center rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground">Call {phone}</a>}
            {email && <a href={'mailto:' + email} className="inline-flex min-h-10 items-center justify-center rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground">Email support</a>}
          </div>
        </section>
        )}
      </main>
      <ZipReferenceFooter />
    </div>
  );
}
