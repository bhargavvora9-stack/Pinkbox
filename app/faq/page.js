import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import { createAdminClient } from '@/lib/supabase-admin';

const FAQ_GROUPS = [
  {
    title: 'Products and sizing',
    questions: [
      {
        question: 'Which products are available at PinkBox?',
        answer: 'PinkBox currently lists sanitary pads and 7 Soft baby diapers. Browse the live shop to compare available brands, sizes, pack counts and current prices.',
        links: [{ label: 'Browse all products', href: '/shop' }],
      },
      {
        question: 'How do I choose the right size or pack?',
        answer: 'For baby diapers, start with the weight guidance and confirm the range printed on the exact pack. For sanitary pads, compare the length and size stated on the product listing and physical pack.',
        links: [
          { label: 'Baby diaper size guide', href: '/pages/baby-diaper-size-guide' },
          { label: 'Sanitary pad guide', href: '/pages/320mm-sanitary-pads' },
        ],
      },
      {
        question: 'Where can I confirm product features and pack quantity?',
        answer: 'Each product page shows the listed size, pack count, current price, images and product-specific features. Check the physical pack for the manufacturer’s exact specifications and instructions.',
      },
    ],
  },
  {
    title: 'Shipping, payment and orders',
    questions: [
      {
        question: 'How much does standard shipping cost?',
        answer: 'Standard shipping is free on every order across India, with no minimum order value. Orders are typically processed within 1–2 business days; standard delivery usually takes 3–7 business days after dispatch. Delivery depends on the destination PIN code.',
        links: [{ label: 'Read the shipping policy', href: '/pages/shipping-policy' }],
      },
      {
        question: 'Is my PIN code serviceable and is COD available?',
        answer: 'The product-page PIN checker confirms the postal area only. Courier serviceability and Cash on Delivery eligibility depend on the selected products and PIN code and are confirmed at checkout.',
      },
      {
        question: 'Which payment options can I use?',
        answer: 'Online payment and Cash on Delivery are offered. COD is available only for eligible products and delivery PIN codes; the available option and any applicable COD fee are shown before you place the order.',
      },
      {
        question: 'How can I track an existing order?',
        answer: 'Enter your order number and the mobile number used at checkout on the Track Order page. You do not need to sign in.',
        links: [{ label: 'Track my order', href: '/track-order' }],
      },
      {
        question: 'How are PinkBox orders packaged?',
        answer: 'Orders are sent in plain, discreet packaging with no indication of the contents on the outside.',
      },
    ],
  },
  {
    title: 'Returns and refunds',
    questions: [
      {
        question: 'Can I return or replace a hygiene product?',
        answer: 'For damaged, defective or incorrect items, contact PinkBox within 48 hours of delivery with your order number and a photo. Unopened, sealed products may be returned within 7 days. Opened hygiene products cannot be returned for a change of mind. Approved online-payment refunds are typically credited within 5–7 business days.',
        links: [{ label: 'Read returns and refunds policy', href: '/pages/refund-policy' }],
      },
    ],
  },
  {
    title: 'Bulk and dealer enquiries',
    questions: [
      {
        question: 'Can I enquire about wholesale or bulk orders?',
        answer: 'Yes. Share the exact product name, pack size, quantity and delivery city or PIN code. PinkBox will confirm current stock, trade pricing, any applicable minimum order quantity and delivery details for your enquiry.',
        links: [
          { label: 'Wholesale sanitary pad information', href: '/pages/sanitary-pads' },
          { label: 'Contact PinkBox', href: '/contact' },
        ],
      },
    ],
  },
];

export const metadata = {
  title: 'Frequently Asked Questions | PinkBox',
  description: 'Answers about PinkBox products, checkout, delivery policies and order support.',
};

export default async function FaqPage() {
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
    // Keep the FAQ page available if optional store settings are unavailable.
  }

  return (
    <div className="min-h-screen bg-background">
      <ZipReferenceHeader settings={settings} />
      <main className="container mx-auto max-w-3xl px-4 py-12 md:py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">PinkBox help</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-5xl">Frequently asked questions</h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">
          Helpful information about product details, placing an order and getting support.
        </p>
        <div className="mt-10 space-y-10">
          {FAQ_GROUPS.map((group) => (
            <section key={group.title} aria-labelledby={'faq-' + group.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
              <h2 id={'faq-' + group.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')} className="border-b border-border pb-3 font-display text-xl font-semibold text-foreground">{group.title}</h2>
              <div className="border-b border-border">
                {group.questions.map((item) => (
                  <details key={item.question} name="pinkbox-faq" className="group border-b border-border last:border-b-0">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left text-sm font-semibold text-foreground hover:text-primary [&::-webkit-details-marker]:hidden">
                      <span>{item.question}</span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <div className="pb-5 text-sm leading-7 text-muted-foreground">
                      <p>{item.answer}</p>
                      {item.links?.length ? (
                        <div className="mt-3 flex flex-wrap gap-4">
                          {item.links.map((link) => (
                            <Link key={link.href} href={link.href} className="font-semibold text-primary underline underline-offset-4">
                              {link.label}
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
      <ZipReferenceFooter settings={settings} />
    </div>
  );
}
