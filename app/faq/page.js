import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import { createAdminClient } from '@/lib/supabase-admin';

const FAQS = [
  {
    question: 'Which products are available at PinkBox?',
    answer: 'PinkBox currently lists sanitary pads and baby diapers. Browse the current products page to see the available brands, pack sizes and product details.',
  },
  {
    question: 'How do I choose the right pack?',
    answer: 'Check the size, piece count, dimensions and other details shown on each product page and pack image before placing an order.',
  },
  {
    question: 'Where can I see the final price and availability?',
    answer: 'The product page shows the current selling price and stock status. The checkout page confirms the order total and the payment options available for your order.',
  },
  {
    question: 'Which payment options can I use?',
    answer: 'Available Cash on Delivery and online payment options are shown during checkout. Any applicable charge is displayed separately before you place the order.',
  },
  {
    question: 'Where can I read delivery and return details?',
    answer: 'Please review the current shipping and returns policies for delivery estimates, shipping charges and return conditions.',
    links: [
      { label: 'Shipping policy', href: '/pages/shipping-policy' },
      { label: 'Returns & refunds', href: '/pages/refund-policy' },
    ],
  },
  {
    question: 'How can I track an existing order?',
    answer: 'Enter your order number and the mobile number used at checkout on the Track Order page. You do not need to sign in.',
    links: [{ label: 'Track my order', href: '/track-order' }],
  },
  {
    question: 'Can I enquire about bulk orders?',
    answer: 'Yes. Use the contact or bulk enquiry section on the homepage and share the products and quantities you need.',
    links: [{ label: 'Send an enquiry', href: '/contact' }],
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
        <div className="mt-10 border-t border-border">
          {FAQS.map((item) => (
            <details key={item.question} name="pinkbox-faq" className="group border-b border-border">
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
      </main>
      <ZipReferenceFooter settings={settings} />
    </div>
  );
}
