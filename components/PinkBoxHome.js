'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { zipHeroImage, zipAboutImage } from '@/lib/zip-reference-artwork';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import ZipReferenceProductCard from '@/components/ZipReferenceProductCard';
import Image from 'next/image';
import Link from 'next/link';
import {
  Award, BadgeCheck, Building2, Check, ChevronLeft, ChevronRight,
  Copy, Droplets, Feather, HeartHandshake, Leaf, Loader2, Tag,
  Mail, MessageSquareHeart, PackageCheck, Search, Send, ShieldCheck,
  Sparkles, Star, Truck, Wind, Camera
} from 'lucide-react';

const PRODUCT_PACKET_SALES = Object.freeze([
  {
    "brand": "7 Soft",
    "product": "Maxi Dry (XL) 6 Pads ( Orange )(280mm)",
    "packetsSold": 6422400
  },
  {
    "brand": "Extra Sure",
    "product": "Maxi Care-(XXL) 40 Pads(320mm)",
    "packetsSold": 1078240
  },
  {
    "brand": "7 Soft",
    "product": "Maxi Care (XL) 6 Pads ( Blue )(280mm)",
    "packetsSold": 687840
  },
  {
    "brand": "7 Soft",
    "product": "Maxi Dry (XL) 6 Pads (Purple)(280mm)",
    "packetsSold": 444480
  },
  {
    "brand": "Extra Soft",
    "product": "Maxi Care-(3XL) 40 Pads (Purple)(320mm)",
    "packetsSold": 400560
  },
  {
    "brand": "7 Soft",
    "product": "Ultra Cottony Care (XXL) 40 Pads(320mm)",
    "packetsSold": 337800
  },
  {
    "brand": "Extra Soft",
    "product": "Maxi Care-(3XL) 40 Pads (Pink)(320mm)",
    "packetsSold": 178240
  },
  {
    "brand": "7 Soft",
    "product": "Maxi Dry (XL) 18 Pads (Purple)(280mm)",
    "packetsSold": 165888
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (36 Pieces)(Small)",
    "packetsSold": 131952
  },
  {
    "brand": "7 Soft",
    "product": "Maxi Cottony Care (XXL) 40 Pads(320mm)",
    "packetsSold": 131600
  },
  {
    "brand": "7 Soft",
    "product": "Maxi Dry (XL) 18 Pads ( Orange )(280mm)",
    "packetsSold": 124032
  },
  {
    "brand": "7 Soft",
    "product": "Maxi Dry (L) 6 Pads(235mm)",
    "packetsSold": 122240
  },
  {
    "brand": "Extra Sure",
    "product": "Maxi Care-(XXL) 40+10(320mm)",
    "packetsSold": 92880
  },
  {
    "brand": "Extra Soft",
    "product": "OLD SKU Maxi Care-(2XL) 40 Pads (Purple)(280mm)",
    "packetsSold": 88600
  },
  {
    "brand": "Extra Soft",
    "product": "Maxi Care-(2XL) 40 Pads (Purple)(280mm)",
    "packetsSold": 71328
  },
  {
    "brand": "Sport Girl",
    "product": "Maxi Care-(XXXL) 40 Pads Black(320mm)",
    "packetsSold": 70000
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (32 Pieces)(Medium)",
    "packetsSold": 44032
  },
  {
    "brand": "7 Soft",
    "product": "Ultra Dry (XL) 6 Pads(280mm)",
    "packetsSold": 32000
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (30 Pieces)(Large)",
    "packetsSold": 30864
  },
  {
    "brand": "7 Soft",
    "product": "Maxi Dry (XL) 18 Pads ( Blue )(280mm)",
    "packetsSold": 29568
  },
  {
    "brand": "7 Soft",
    "product": "OLD Baby Diaper Pants - (34 Pieces)(Medium)",
    "packetsSold": 27584
  },
  {
    "brand": "Loose",
    "product": "Dolphin Pant Style Diaper - (75 Pieces)(Medium)",
    "packetsSold": 26352
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (75 Pieces)(Large)",
    "packetsSold": 22344
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (75 Pieces)(Medium)",
    "packetsSold": 19872
  },
  {
    "brand": "Loose",
    "product": "Animal Pant Style Diaper - (75 Pieces)(Medium)",
    "packetsSold": 15888
  },
  {
    "brand": "Loose",
    "product": "Animal Pant Style Diaper - (75 Pieces)(Large)",
    "packetsSold": 15384
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (75 Pieces)(Small)",
    "packetsSold": 14808
  },
  {
    "brand": "Loose",
    "product": "Animal Pant Style Diaper - (75 Pieces)(Small)",
    "packetsSold": 12000
  },
  {
    "brand": "Loose",
    "product": "Dolphin Pant Style Diaper - (75 Pieces)(Small)",
    "packetsSold": 10872
  },
  {
    "brand": "Loose",
    "product": "Fruit Pant Style Diaper - (75 Pieces)(Extra Large)",
    "packetsSold": 7608
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (50 Pieces)(Small)",
    "packetsSold": 7488
  },
  {
    "brand": "Loose",
    "product": "Fruit Pant Style Diaper - (75 Pieces)(Large)",
    "packetsSold": 7392
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (24 Pieces)(Extra Large)",
    "packetsSold": 5568
  },
  {
    "brand": "Loose",
    "product": "Dolphin Pant Style Diaper - (75 Pieces)(Large)",
    "packetsSold": 4656
  },
  {
    "brand": "Loose",
    "product": "Fruit Pant Style Diaper - (75 Pieces)(Medium)",
    "packetsSold": 4584
  },
  {
    "brand": "Sport Girl",
    "product": "Maxi Care-(XXXL) 40 Pads Green(320mm)",
    "packetsSold": 3520
  },
  {
    "brand": "Loose",
    "product": "Fruit Pant Style Diaper - (75 Pieces)(Small)",
    "packetsSold": 3336
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (62 Pieces)(Large)",
    "packetsSold": 2848
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (56 Pieces)(Extra Large)",
    "packetsSold": 2400
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (72 Pieces)(Medium)",
    "packetsSold": 2272
  },
  {
    "brand": "Extra Soft",
    "product": "Maxi Care-(XXL) 40+10(320mm)",
    "packetsSold": 2240
  },
  {
    "brand": "24 Care",
    "product": "Ultra Anti Bacterial XXL+ 40 Pads(320mm)",
    "packetsSold": 2160
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (78 Pieces)(Small)",
    "packetsSold": 1920
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (50 Pieces)(Large)",
    "packetsSold": 1792
  },
  {
    "brand": "24 Care",
    "product": "Ultra Anti Bacterial XL+ 8 Pads(280mm)",
    "packetsSold": 1600
  },
  {
    "brand": "24 Care",
    "product": "Maxi Cottony Aloevera (L) 6 Pads(235mm)",
    "packetsSold": 1280
  },
  {
    "brand": "7 Soft",
    "product": "Baby Diaper Pants - (50 Pieces)(Medium)",
    "packetsSold": 992
  },
  {
    "brand": "Sport Girl",
    "product": "Maxi Care-(XXXL) 40 Pads Red(320mm)",
    "packetsSold": 400
  }
]);

const TOTAL_PACKETS_SOLD = PRODUCT_PACKET_SALES.reduce(
  (total, item) => total + item.packetsSold,
  0,
).toLocaleString('en-IN');


const shouldUnoptimizeImage = (src) => {
  if (typeof src !== 'string') return true;
  return !(src.startsWith('/') || /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(src));
};

const EXAMPLES = [
  'Heavy flow, overnight protection',
  'Soft-feel options',
  'Light days, thin and discreet',
];

const FEATURES = [
  { icon: Feather, title: 'Size and fit', text: 'Compare the size and length shown for the exact product variant.' },
  { icon: Droplets, title: 'Pack quantity', text: 'Check the number of pads or diapers listed in each pack.' },
  { icon: Wind, title: 'Product features', text: 'Review surface, wings and absorbency details only where stated for that specific product.' },
  { icon: ShieldCheck, title: 'Price and availability', text: 'Check the current listed price and stock status before ordering.' },
  { icon: Leaf, title: 'Delivery information', text: 'Review shipping details and any applicable charges before confirming checkout.' },
  { icon: Truck, title: 'Product support', text: 'Contact PinkBox for product questions, order support or bulk enquiries.' },
];

const TRUST = [
  { icon: Truck, label: 'Free standard shipping on every order' },
  { icon: PackageCheck, label: 'Plain, discreet packaging' },
  { icon: BadgeCheck, label: 'Cash on Delivery on eligible orders' },
  { icon: ShieldCheck, label: 'UPI and online payment' },
];

function Hero({ banner, featuredProducts = [], categories = [] }) {
  const [index, setIndex] = useState(0);
  const banners = Array.isArray(banner) ? banner : [];
  const count = banners.length;
  useEffect(() => {
    if (count < 2) return undefined;
    const timer = setInterval(() => setIndex((current) => (current + 1) % count), 6000);
    return () => clearInterval(timer);
  }, [count]);
  const active = banners.length ? banners[index % banners.length] : null;
  const categoryKeys = categories.map((category) => ({
    slug: String(category?.slug || '').trim().toLowerCase(),
    name: String(category?.name || '').trim().toLowerCase(),
  }));
  const hasSanitary = categoryKeys.some(({ slug, name }) =>
    slug === 'sanitary-pads' || name.includes('sanitary pad') || name.includes('sanitary napkin')
  );
  const hasDiapers = categoryKeys.some(({ slug, name }) =>
    slug === 'baby-diapers' || name.includes('baby diaper')
  );
  const fallbackTitle = hasSanitary && hasDiapers
    ? 'Sanitary Napkins & Sanitary Pads Online in India'
    : hasSanitary
      ? 'Sanitary Pads & Sanitary Napkins Online'
      : 'Everyday care, thoughtfully chosen';
  const hasSanitaryPurchasePhrase = (value) => {
    const text = String(value || '').toLowerCase();
    return text.includes('sanitary pad') || text.includes('sanitary napkin');
  };
  // Preserve configured campaign copy when it names the product category.
  // Otherwise use a clear product-search headline instead of a generic banner.
  const title = hasSanitaryPurchasePhrase(active?.title) ? active.title : fallbackTitle;
  const eyebrow = hasSanitary && hasDiapers
    ? 'PINKBOX · SANITARY PADS & BABY DIAPERS'
    : hasSanitary
      ? 'PINKBOX · SANITARY PADS & NAPKINS'
      : 'PINKBOX · EVERYDAY ESSENTIALS';
  const defaultDescription = hasSanitary && hasDiapers
    ? 'Shop sanitary napkins and sanitary pads along with 7 Soft baby diapers at PinkBox. Compare sizes, pack counts and current prices before ordering.'
    : hasSanitary
      ? 'Shop sanitary napkins and sanitary pads online at PinkBox. Compare available sizes, pack counts and current prices.'
      : hasDiapers
        ? 'Shop 7 Soft baby diapers online at PinkBox. Compare size and pack options with current prices.'
        : 'Explore the current PinkBox range and find everyday essentials in one place.';
  const description = hasSanitaryPurchasePhrase(active?.subtitle) ? active.subtitle : defaultDescription;
  const featuredImage = featuredProducts.find((product) => product?.image_url)?.image_url;
  const categoryImage = categories.find((category) => category?.image_url)?.image_url;
  const image = active?.image_url || featuredImage || categoryImage || zipHeroImage;
  const configuredButton = String(active?.button_text || '').trim();
  const buttonText = /^(shop|explore|discover|view|buy|browse)\b/i.test(configuredButton)
    ? configuredButton
    : 'Shop Products';
  const configuredButtonHref = active?.button_url || '/shop';
  // Route legacy banner links to the current stock-aware shop listing.
  const buttonHref = configuredButtonHref === '/products' ? '/shop' : configuredButtonHref;
  // Give consumer shoppers direct category routes from the first screen.
  const primaryButtonHref = hasSanitary ? '/collections/sanitary-pads' : buttonHref;
  const primaryButtonText = hasSanitary ? 'Shop sanitary pads' : buttonText;

  return (
    <section id="top" className="relative overflow-hidden bg-gradient-soft">
      <div className="container mx-auto grid items-center gap-12 px-4 py-16 md:py-24 lg:grid-cols-2">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-background/70 px-4 py-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
            <Sparkles className="h-3.5 w-3.5" /> {eyebrow}
          </span>
          <h1 className="mt-6 font-display text-4xl leading-[1.05] font-semibold text-foreground md:text-6xl">
            {active ? title : <>{title.includes('Online') ? title : <>Comfort that stays with you, <span className="text-primary">every single day</span></>}</>}
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">{description}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={primaryButtonHref} className="inline-flex items-center justify-center rounded-full bg-gradient-brand px-7 py-3 text-sm font-semibold text-primary-foreground shadow-soft transition-transform hover:-translate-y-0.5">{primaryButtonText}</Link>
            {hasDiapers && <Link href="/collections/baby-diapers" className="inline-flex items-center justify-center rounded-full border border-primary bg-background px-7 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5">Shop baby diapers</Link>}
            <a href="#why" className="inline-flex items-center justify-center rounded-full border border-border bg-background px-7 py-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary">Why PinkBox</a>
            {banners.length > 1 && (
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Previous slide" onClick={() => setIndex((v) => (v - 1 + banners.length) % banners.length)} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-primary hover:text-primary"><ChevronLeft className="h-4 w-4" /></button>
                <button type="button" aria-label="Next slide" onClick={() => setIndex((v) => (v + 1) % banners.length)} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-primary hover:text-primary"><ChevronRight className="h-4 w-4" /></button>
              </div>
            )}
          </div>
          {banners.length > 1 && <div className="mt-8 flex gap-2">{banners.map((item, i) => <button key={item.id || i} type="button" aria-label={'Go to slide ' + (i + 1)} onClick={() => setIndex(i)} className={'h-1.5 rounded-full transition-all ' + (i === index ? 'w-8 bg-primary' : 'w-3 bg-border')} />)}</div>}
          <div className="mt-10 flex flex-wrap items-center gap-6 text-sm text-muted-foreground">
            <span className="flex items-center gap-2"><Star className="h-4 w-4 fill-primary text-primary" /> Everyday care essentials</span>
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> Clear size & pack details</span>
          </div>
        </div>
        <div className="relative">
          <div className="absolute -top-8 -right-6 h-40 w-40 rounded-full bg-accent/50 blur-3xl" aria-hidden />
          <picture>
            {active?.mobile_image_url && <source media="(max-width: 767px)" srcSet={active.mobile_image_url}/>}
            <Image src={image} alt={title} width={1280} height={1280} priority sizes="(max-width: 1024px) 100vw, 50vw" unoptimized={shouldUnoptimizeImage(image)} className="relative w-full rounded-[2rem] object-cover shadow-soft"/>
          </picture>
          <div className="absolute bottom-5 left-5 rounded-2xl bg-background/90 px-5 py-3 shadow-soft backdrop-blur">
            <p className="font-display text-2xl font-semibold text-foreground">PinkBox</p>
            <p className="text-xs text-muted-foreground">Everyday care essentials</p>
          </div>
        </div>
      </div>
    </section>
  );
}


function ProductPacketSalesSection() {
  return (
    <section aria-labelledby="product-packet-sales-heading" className="container mx-auto px-4 py-8 md:py-12">
      <div className="flex flex-col gap-2 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-widest text-primary uppercase">PinkBox product performance</p>
          <h2 id="product-packet-sales-heading" className="mt-2 font-display text-2xl font-semibold text-foreground md:text-3xl">Product-wise packets sold</h2>
          <p className="mt-2 text-sm text-muted-foreground">{PRODUCT_PACKET_SALES.length} products · Pkt Sold from the supplied Product Performance report</p>
        </div>
        <p className="text-sm font-semibold text-foreground tabular-nums">Total: {TOTAL_PACKETS_SOLD} packets</p>
      </div>
      <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[520px] border-collapse text-left text-sm">
          <thead className="bg-secondary/60">
            <tr className="border-b border-border text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <th scope="col" className="px-4 py-3">Brand</th>
              <th scope="col" className="px-4 py-3">Product</th>
              <th scope="col" className="px-4 py-3 text-right">Pkt Sold</th>
            </tr>
          </thead>
          <tbody>
            {PRODUCT_PACKET_SALES.map((item, index) => (
              <tr key={item.brand + '-' + item.product + '-' + index} className="border-b border-border last:border-0">
                <td className="whitespace-nowrap px-4 py-3 font-medium text-foreground">{item.brand}</td>
                <td className="px-4 py-3 text-foreground">{item.product}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-foreground">{item.packetsSold.toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-primary/5">
            <tr>
              <th scope="row" colSpan={2} className="px-4 py-3 text-left font-bold text-foreground">Total packets sold</th>
              <td className="px-4 py-3 text-right font-bold tabular-nums text-foreground">{TOTAL_PACKETS_SOLD}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">Product names and packet quantities are shown as supplied in the Product Performance report. This is a report snapshot, not a live order counter.</p>
    </section>
  );
}

function CouponStrip({ coupons = [] }) {
  const [copied, setCopied] = useState(null);
  const [copyFailed, setCopyFailed] = useState(null);

  async function copyCoupon(code, couponId) {
    setCopyFailed(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const field = document.createElement('textarea');
        field.value = code;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const didCopy = document.execCommand('copy');
        field.remove();
        if (!didCopy) throw new Error('Clipboard unavailable');
      }
      setCopied(couponId);
      window.setTimeout(() => setCopied((current) => current === couponId ? null : current), 2200);
    } catch {
      setCopyFailed(couponId);
    }
  }

  if (!coupons.length) return null;
  return (
    <section className="border-y border-border bg-secondary/40">
      <div className="container mx-auto grid gap-4 px-4 py-8 sm:grid-cols-2 lg:grid-cols-3">
        {coupons.map((coupon) => (
          <div key={coupon.id} className="flex items-center justify-between gap-4 rounded-2xl border border-dashed border-primary/40 bg-background p-4">
            <div>
              <p className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
                <Tag className="h-4 w-4 text-primary" />
                {['percent', 'percentage'].includes(String(coupon.discount_type || '').toLowerCase()) ? coupon.discount_value + '% off' : '₹' + coupon.discount_value + ' off'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{coupon.description || (Number(coupon.min_order_amount || 0) > 0 ? 'On orders above ₹' + coupon.min_order_amount : 'Sitewide')}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <button type="button" onClick={() => copyCoupon(String(coupon.code || ''), coupon.id)} aria-label={copied === coupon.id ? 'Coupon code copied' : 'Copy coupon code ' + coupon.code} className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-semibold tracking-wide text-primary uppercase transition-transform hover:bg-primary/15 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                {copied === coupon.id ? 'Copied!' : coupon.code}{copied === coupon.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <span className="min-h-4 text-[10px] text-muted-foreground" aria-live="polite">{copyFailed === coupon.id ? 'Copy unavailable — select the code to copy.' : copied === coupon.id ? 'Ready to paste at checkout' : 'Tap to copy'}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function TrustBadges({ section }) {
  if (section && section.is_active === false) return null;
  const items = TRUST.map((item) => item.label);
  return (
    <section className="border-y border-border bg-background">
      <div className="container mx-auto px-4 py-10">
        {(section?.settings?.eyebrow || section?.title) && <div className="mb-5 text-center">{section?.settings?.eyebrow && <p className="text-xs font-semibold tracking-widest text-primary uppercase">{section.settings.eyebrow}</p>}{section?.title && <h2 className="mt-2 font-display text-xl font-semibold text-foreground">{section.title}</h2>}</div>}
        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          {items.map((item,index)=>{const Icon=TRUST[index%TRUST.length]?.icon||Award;const label=typeof item==='string'?item:item?.label||item?.title||'';return <div key={label||index} className="flex items-center justify-center gap-3 text-center"><Icon className="h-6 w-6 shrink-0 text-primary"/><span className="text-sm font-medium text-foreground">{label}</span></div>})}
        </div>
      </div>
    </section>
  );
}function ProductsSection({ categories = [], section }) {
  if (section && section.is_active === false) return null;
  return (
    <section id="products" className="container mx-auto px-4 py-16 md:py-24">
      <div className="max-w-2xl"><p className="text-xs font-semibold tracking-widest text-primary uppercase">{section?.settings?.eyebrow || 'Our range'}</p><h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">{section?.title || 'Explore our collections'}</h2>{section?.settings?.description && <p className="mt-4 text-muted-foreground">{section.settings.description}</p>}</div>
      {categories.length ? <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{categories.map((category)=><article key={category.id} className="group overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-sm transition-all hover:-translate-y-1 hover:shadow-soft"><Link href={`/collections/${encodeURIComponent(category.slug)}`} className="block"><div className="relative aspect-square overflow-hidden bg-muted">{category.image_url?<Image src={category.image_url} alt={category.name} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" unoptimized={shouldUnoptimizeImage(category.image_url)} className="h-full w-full object-contain p-3"/>:<div className="flex h-full items-center justify-center bg-gradient-to-br from-[#fff4f7] to-[#fce4ec] p-6"><span className="font-display text-2xl font-semibold text-primary">{category.name}</span></div>}</div><div className="flex items-center justify-between gap-4 p-5"><div><p className="text-xs font-semibold tracking-widest text-primary uppercase">PinkBox Collection</p><h3 className="mt-2 font-display text-xl font-semibold text-foreground">{category.name}</h3></div><span className="shrink-0 rounded-full bg-primary/10 px-4 py-2 text-sm font-semibold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">Explore</span></div></Link></article>)}</div>:<p className="mt-12 rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">Collections will appear here soon.</p>}
      {categories.some((category) => category.slug === 'baby-diapers') && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
          <p className="text-sm text-muted-foreground">Need help choosing a 7 Soft diaper size by weight?</p>
          <Link href="/pages/baby-diaper-size-guide" className="text-sm font-semibold text-primary underline underline-offset-4">
            Read the baby diaper size chart
          </Link>
        </div>
      )}
      {categories.some((category) => category.slug === 'sanitary-pads') && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
          <p className="text-sm text-muted-foreground">Need help choosing the right sanitary pad size or type?</p>
          <Link href="/pages/sanitary-pads" className="text-sm font-semibold text-primary underline underline-offset-4">
            Read the sanitary pads guide
          </Link>
        </div>
      )}
    </section>
  );
}function FeaturedProducts({ products = [], hasBestSellers = false }) {
  if (!products.length) return null;
  return (
    <section id="featured-products" className="container mx-auto px-4 py-14 md:py-20">
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-widest text-primary uppercase">{hasBestSellers ? 'Most ordered by PinkBox customers' : 'Picked for you'}</p>
          <h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">{hasBestSellers ? 'Best Sellers' : 'Featured Products'}</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{hasBestSellers ? 'Products are ranked using completed orders placed on the PinkBox website.' : 'Explore selected PinkBox products, pack details and current prices. Choose a product to see all available options.'}</p>
        </div>
        <Link href="/shop" className="inline-flex w-fit items-center text-sm font-semibold text-primary underline underline-offset-4">View all products</Link>
      </div>
      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => <ZipReferenceProductCard key={product.id} product={product} />)}
      </div>
    </section>
  );
}

function ProductFinder({ section }) {
  const eyebrow=section?.settings?.eyebrow||'AI-powered product finder';
  const title=section?.title||'Tell us what you need';
  const description=section?.settings?.description||'Describe your flow, comfort or skin needs — we’ll suggest the right pads.';
  const [query,setQuery]=useState(''),[result,setResult]=useState(null),[error,setError]=useState(''),[isPending,setIsPending]=useState(false);
  async function submit(value){
    const text=String(value||'').trim();if(text.length<3||text.length>500||isPending)return;
    setQuery(text);setError('');setResult(null);setIsPending(true);
    try{const response=await fetch('/api/storefront/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:text})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Couldn’t get suggestions right now. Please try again.');setResult(data)}
    catch(requestError){setError(requestError instanceof Error?requestError.message:'Couldn’t get suggestions right now. Please try again.')}
    finally{setIsPending(false)}
  }
  if (section && section.is_active === false) return null;
  return <section id="finder" className="bg-secondary/40 py-16 md:py-24"><div className="container mx-auto px-4"><div className="mx-auto max-w-2xl text-center"><p className="text-xs font-semibold tracking-widest text-primary uppercase">{eyebrow}</p><h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">{title}</h2><p className="mt-3 text-muted-foreground">{description}</p></div><form className="mx-auto mt-8 max-w-2xl space-y-3" onSubmit={event=>{event.preventDefault();submit(query)}}><textarea value={query} onChange={event=>setQuery(event.target.value)} placeholder="e.g. I have a heavy flow at night and sensitive skin" maxLength={500} rows={3} className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"/><div className="flex flex-wrap items-center gap-2">{EXAMPLES.map(example=><button key={example} type="button" onClick={()=>submit(example)} disabled={isPending} className="rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50">{example}</button>)}<button type="submit" className="ml-auto inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50" disabled={isPending||query.trim().length<3}>{isPending?<Loader2 className="h-4 w-4 animate-spin"/>:<Search className="h-4 w-4"/>}Find my match</button></div></form>{error&&<p className="mx-auto mt-6 max-w-2xl text-center text-sm text-destructive">{error}</p>}{result&&<div className="mt-10"><p className="mx-auto max-w-2xl text-center text-foreground">{result.message}</p>{result.products?.length>0&&<div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{result.products.map(product=><div key={product.id} className="space-y-2"><ZipReferenceProductCard product={product}/>{result.reasons?.[product.slug]&&<p className="px-1 text-sm text-muted-foreground">{result.reasons[product.slug]}</p>}</div>)}</div>}</div>}</div></section>;
}function AboutStrip({ section }) {
  if (section && section.is_active === false) return null;
  const eyebrow=section?.settings?.eyebrow||'About PinkBox';
  const title=section?.title||'Everyday care, with clearer product choices';
  const description=section?.settings?.description||'PinkBox is an online seller of the products shown on this website. Compare listed sanitary-pad and baby-diaper brands, sizes, pack quantities and product-specific features. Check the exact product page and physical pack for manufacturer information before ordering.';
  const points=Array.isArray(section?.settings?.items)&&section.settings.items.length?section.settings.items:['Browse listed brands and product variants','Compare sizes and pack quantities','Check the current price and stock before ordering','Contact PinkBox for retail or bulk enquiries'];
  const image=section?.settings?.image_url||zipAboutImage;
  return <section className="bg-cream/60"><div className="container mx-auto grid items-center gap-12 px-4 py-16 md:py-24 lg:grid-cols-2"><Image src={image} alt={section?.settings?.image_alt||'PinkBox sanitary care and cotton flowers'} width={1200} height={912} unoptimized loading="lazy" className="w-full rounded-[2rem] object-cover shadow-soft"/><div><p className="text-xs font-semibold tracking-widest text-primary uppercase">{eyebrow}</p><h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">{title}</h2><p className="mt-4 leading-relaxed text-muted-foreground">{description}</p><ul className="mt-7 space-y-3">{points.map((point,index)=><li key={String(point)+index} className="flex items-start gap-3 text-sm text-foreground"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground"><Check className="h-3 w-3"/></span>{typeof point==='string'?point:point?.title}</li>)}</ul></div></div></section>;
}function Features({ section }) {
  if(section&&section.is_active===false)return null;
  const items=Array.isArray(section?.settings?.items)&&section.settings.items.length?section.settings.items:FEATURES;
  return <section id="why" className="container mx-auto px-4 py-16 md:py-24"><div className="max-w-2xl"><p className="text-xs font-semibold tracking-widest text-primary uppercase">{section?.settings?.eyebrow||'Why PinkBox'}</p><h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">{section?.title||'Built on comfort, tested for safety'}</h2><p className="mt-4 text-muted-foreground">{section?.settings?.description||'Every pad goes through six quality checks before it reaches you.'}</p></div><div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{items.map((item,index)=>{const Icon=FEATURES[index%FEATURES.length]?.icon||Leaf;const title=typeof item==='string'?item:item?.title||'';const text=typeof item==='string'?'':item?.text||item?.description||'';return <article key={title||index} className="group rounded-3xl border border-border bg-card p-7 transition-all hover:-translate-y-1 hover:shadow-soft"><span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-primary transition-colors group-hover:bg-gradient-brand group-hover:text-primary-foreground"><Icon className="h-6 w-6"/></span><h3 className="mt-5 font-display text-xl font-semibold text-card-foreground">{title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p></article>})}</div></section>;
}function RatingStars({ rating }) {
  const safeRating = Math.max(0, Math.min(5, Number(rating) || 0));
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={safeRating + ' out of 5 stars'}>
      {Array.from({ length: 5 }).map((_, index) => {
        const fill = safeRating - index;
        return (
          <span key={index} className="relative inline-flex h-4 w-4" aria-hidden="true">
            <Star className="absolute inset-0 h-4 w-4 text-muted-foreground/40" />
            {fill >= 1 ? (
              <Star className="absolute inset-0 h-4 w-4 fill-primary text-primary" />
            ) : fill >= 0.5 ? (
              <span className="absolute inset-y-0 left-0 w-1/2 overflow-hidden">
                <Star className="h-4 w-4 fill-primary text-primary" />
              </span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

function Testimonials({ section, reviews = [], sampleReviews = [] }) {
  const verifiedReviews = reviews
    .filter((review) => review?.is_verified_purchase === true && Boolean(review?.verified_order_id))
    .filter((review) => {
      const rating = Number(review.rating);
      return Boolean(String(review.review_text || '').trim())
        && Number.isFinite(rating)
        && rating >= 1
        && rating <= 5
        && Boolean(String(review.customer_name || '').trim());
    })
    .slice(0, 6);

  if (section?.is_active === false) return null;

  return (
    <section id="reviews" className="bg-secondary/40" aria-label="Customer reviews">
      <div className="container mx-auto px-4 py-16 md:py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-widest text-primary uppercase">
            {section?.settings?.eyebrow || 'Customer feedback'}
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">
            Customer Reviews
          </h2>
        </div>

        {verifiedReviews.length ? (
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {verifiedReviews.map((review) => {
              const rating = Number(review.rating);
              return (
                <article key={review.id} className="rounded-2xl border border-border bg-card p-6 shadow-sm">
                  <div className="flex items-center gap-1" aria-label={rating + ' out of 5 stars'}>
                    {Array.from({ length: 5 }).map((_, index) => (
                      <Star key={index} className={'h-4 w-4 ' + (index < rating ? 'fill-primary text-primary' : 'text-muted-foreground/30')} />
                    ))}
                    <span className="ml-1 text-xs text-muted-foreground">{rating}/5</span>
                  </div>
                  {review.title && <h3 className="mt-4 font-semibold text-foreground">{review.title}</h3>}
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{review.review_text}</p>
                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{review.customer_name}</p>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">
                      <BadgeCheck className="h-3 w-3" />
                      Verified Buyer
                    </span>
                  </div>
                  {review.created_at && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(review.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        ) : sampleReviews.length === 0 ? (
          <div className="mt-10 rounded-3xl border border-dashed border-border bg-card p-8 text-center">
            <MessageSquareHeart className="mx-auto h-9 w-9 text-primary/50" />
            <p className="mt-4 font-display text-xl font-semibold text-foreground">Verified customer reviews will appear here</p>
            <p className="mt-2 text-sm text-muted-foreground">Reviews from eligible orders are published after verification and approval.</p>
            <Link href="/shop" className="mt-5 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">Explore products</Link>
          </div>
        ) : null}

        {sampleReviews.length > 0 && (
          <div className="mt-10">
            <div className="mb-5 inline-flex rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
              Sample feedback
            </div>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {sampleReviews.map((review, index) => {
                const rating = Number(review.rating);
                return (
                  <article key={review.productTitle + '-sample-home-' + index} className="rounded-2xl border border-dashed border-amber-300 bg-card p-6 shadow-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <RatingStars rating={rating} />
                      <span className="text-xs font-semibold text-muted-foreground">{rating.toFixed(1)} / 5</span>
                    </div>
                    {review.title && <h3 className="mt-4 font-semibold text-foreground">{review.title}</h3>}
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{review.text}</p>
                    <p className="mt-5 text-xs font-medium text-muted-foreground">{review.productTitle}</p>
                  </article>
                );
              })}
            </div>
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              Sample text and stars from the supplied workbook. These are not verified purchases and are not included in genuine review totals.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
const FALLBACK_INSTAGRAM_URL = 'https://www.instagram.com/mypinkbox.official/';

function BrandReelSection({ instagramUrl }) {
  const configuredUrl = String(instagramUrl || '').trim();
  let configuredHandle = '';
  try {
    const parsedProfile = new URL(configuredUrl);
    const pathHandle = parsedProfile.pathname.split('/').filter(Boolean)[0] || '';
    if (parsedProfile.protocol === 'https:' && ['instagram.com', 'www.instagram.com'].includes(parsedProfile.hostname) && /^[a-z0-9._]+$/i.test(pathHandle)) configuredHandle = pathHandle;
  } catch {
    // Use the official PinkBox profile when the configured URL is missing or invalid.
  }
  const handle = configuredHandle || 'mypinkbox.official';
  const profileUrl = configuredHandle ? 'https://www.instagram.com/' + configuredHandle + '/' : FALLBACK_INSTAGRAM_URL;
  const [posts, setPosts] = useState([]);
  const [feedState, setFeedState] = useState('loading');

  useEffect(() => {
    let active = true;
    fetch('/api/storefront/instagram-feed', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!active) return;
        const items = Array.isArray(data?.posts) ? data.posts : [];
        setPosts(items);
        setFeedState(data?.connected && items.length ? 'ready' : 'not-connected');
      })
      .catch(() => { if (active) setFeedState('not-connected'); });
    return () => { active = false; };
  }, []);

  // Keep the homepage clean while the API connection is pending or unavailable.
  if (feedState !== 'ready' || posts.length === 0) return null;

  return (
    <section className="bg-secondary/40 py-16 md:py-24" aria-labelledby="instagram-heading">
      <div className="container mx-auto grid items-start gap-10 px-4 lg:grid-cols-[0.8fr,1.2fr]">
        <div>
          <p className="text-xs font-semibold tracking-widest text-primary uppercase">From PinkBox</p>
          <h2 id="instagram-heading" className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">PinkBox on Instagram</h2>
          <p className="mt-4 max-w-xl leading-relaxed text-muted-foreground">
            Product updates, new arrivals and everyday care from our official Instagram profile.
          </p>
          <a href={profileUrl} target="_blank" rel="noopener noreferrer" className="mt-7 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
            <Camera className="h-4 w-4" aria-hidden="true" />
            Follow @{handle}
          </a>
          <p className="mt-3 text-xs text-muted-foreground">Recent public posts appear here when the Instagram account feed is connected.</p>
        </div>
        {feedState === 'ready' ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Recent PinkBox Instagram posts">
            {posts.map((post) => (
              <a key={post.id} href={post.permalink} target="_blank" rel="noopener noreferrer" className="group relative aspect-square overflow-hidden rounded-2xl border border-border bg-background shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <Image src={post.imageUrl} alt={post.caption || 'Recent PinkBox Instagram post'} fill unoptimized sizes="(max-width: 639px) 44vw, (max-width: 1023px) 28vw, 22vw" className="object-cover transition-transform duration-300 group-hover:scale-105" />
                <span className="absolute inset-0 flex items-end bg-gradient-to-t from-black/60 via-transparent to-transparent p-3 opacity-0 transition-opacity group-hover:opacity-100">
                  <span className="line-clamp-2 text-xs font-medium text-white">{post.caption || 'View on Instagram'}</span>
                </span>
                {post.mediaType === 'VIDEO' && <span className="absolute right-3 top-3 rounded-full bg-black/55 p-2 text-white"><Camera className="h-4 w-4" aria-hidden="true"/></span>}
              </a>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-live="polite">
            {[0, 1, 2].map((item) => (
              <div key={item} className="flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-background p-4 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-primary"><Camera className="h-6 w-6" aria-hidden="true"/></span>
                <span className="text-xs font-semibold text-foreground">{feedState === 'loading' ? 'Loading Instagram' : 'Instagram post'}</span>
                {feedState !== 'loading' && <span className="text-[10px] leading-4 text-muted-foreground">Feed connection required</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
function ContactForm({ section }) {
  const [type, setType] = useState('contact');
  const [form, setForm] = useState({ name:'', phone:'', email:'', city:'', message:'' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setStatus('');
    try {
      const response = await fetch('/api/storefront/bulk-enquiry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        name:form.name,phone:form.phone,email:form.email,city:form.city,lead_type:type,
        organisation_type:type==='dealer'?'Dealer / distributor partnership':type==='bulk'?'School / NGO bulk order':'General enquiry',
        source:'Homepage contact form',message:form.message,
      })});
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || 'Your enquiry could not be sent. Please try again.');
      setForm({name:'',phone:'',email:'',city:'',message:''});
      setStatus(data.message || 'Thank you. Our team will contact you shortly.');
    } catch(error) {
      setStatus(error instanceof Error ? error.message : 'Your enquiry could not be sent. Please try again.');
    } finally { setBusy(false); }
  }
  if(section && section.is_active === false) return null;
  return (
    <section id="contact" className="bg-secondary/40 py-16 md:py-24">
      <div className="container mx-auto grid gap-10 px-4 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
        <div>
          <p className="text-xs font-semibold tracking-widest text-primary uppercase">{section?.settings?.eyebrow || 'Let’s connect'}</p>
          <h2 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-4xl">{section?.title || 'Care for every home, shop and community'}</h2>
          <p className="mt-4 max-w-lg text-sm leading-7 text-muted-foreground">{section?.settings?.description || 'Send us a general question, become a retail partner, or ask about bulk supply for a school or NGO.'}</p>
          <div className="mt-7 space-y-3 text-sm text-foreground"><p className="flex items-center gap-3"><Building2 className="text-primary"/>Retail and distributor partnerships</p><p className="flex items-center gap-3"><HeartHandshake className="text-primary"/>School, NGO and institutional orders</p></div>
        </div>
        <form className="grid gap-4 rounded-2xl border border-border bg-card p-6 shadow-soft sm:grid-cols-2" onSubmit={submit}>
          <div className="sm:col-span-2"><label htmlFor="enquiry-type" className="text-sm font-medium">I am interested in</label><select id="enquiry-type" value={type} onChange={event=>setType(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="contact">General enquiry</option><option value="dealer">Dealer / distributor partnership</option><option value="bulk">School / NGO bulk order</option></select></div>
          <div><label htmlFor="lead-name" className="text-sm font-medium">Name</label><input id="lead-name" required minLength={2} value={form.name} onChange={event=>setForm({...form,name:event.target.value})} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></div>
          <div><label htmlFor="lead-phone" className="text-sm font-medium">Phone</label><input id="lead-phone" required inputMode="tel" value={form.phone} onChange={event=>setForm({...form,phone:event.target.value})} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></div>
          <div><label htmlFor="lead-email" className="text-sm font-medium">Email</label><input id="lead-email" type="email" value={form.email} onChange={event=>setForm({...form,email:event.target.value})} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></div>
          <div><label htmlFor="lead-city" className="text-sm font-medium">City</label><input id="lead-city" value={form.city} onChange={event=>setForm({...form,city:event.target.value})} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></div>
          <div className="sm:col-span-2"><label htmlFor="lead-message" className="text-sm font-medium">Message</label><textarea id="lead-message" rows={4} value={form.message} onChange={event=>setForm({...form,message:event.target.value})} className="mt-1 flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"/></div>
          <div className="sm:col-span-2"><button type="submit" disabled={busy} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"><Send className="h-4 w-4"/>{busy?'Sending…':'Send enquiry'}</button>{status && <p role="status" className="mt-3 text-sm text-muted-foreground">{status}</p>}</div>
        </form>
      </div>
    </section>
  );
}
function Newsletter({ section }) {
  const [email,setEmail] = useState('');
  const [phone,setPhone] = useState('');
  const [whatsappOptIn,setWhatsappOptIn] = useState(false);
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setStatus('');
    try {
      const response = await fetch('/api/storefront/newsletter',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,phone:whatsappOptIn?phone:'',whatsapp_opt_in:whatsappOptIn})});
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || 'We could not subscribe you. Please try again.');
      setEmail('');setPhone('');setWhatsappOptIn(false);setStatus(data.message || 'Thanks! You are on the PinkBox list.');
    } catch(error) {
      setStatus(error instanceof Error?error.message:'We could not subscribe you. Please try again.');
    } finally {setBusy(false);}
  }
  if(section && section.is_active === false) return null;
  return (
    <section className="container mx-auto px-4 py-16 md:py-20">
      <div className="rounded-[2rem] bg-gradient-brand px-6 py-14 text-center text-primary-foreground shadow-soft md:px-16">
        <Mail className="mx-auto h-8 w-8 opacity-90"/>
        <h2 className="mt-4 font-display text-3xl font-semibold md:text-4xl">{section?.title || 'Get exclusive offers on your first order'}</h2>
        <p className="mx-auto mt-3 max-w-lg text-sm opacity-90 md:text-base">{section?.settings?.description || 'Join our list for period care tips, new launches and subscriber-only offers. No spam, ever.'}</p>
        <form className="mx-auto mt-8 max-w-md" onSubmit={submit}>
          <div className="flex flex-col gap-3 sm:flex-row"><input type="email" required aria-label="Email address" value={email} onChange={event=>setEmail(event.target.value)} placeholder="Enter your email" className="h-12 flex-1 rounded-full bg-background px-5 text-sm text-foreground outline-none placeholder:text-muted-foreground"/><button type="submit" disabled={busy} className="h-12 rounded-full bg-foreground px-7 text-sm font-semibold text-background hover:bg-foreground/90">{busy?'Joining…':'Subscribe'}</button></div>
          <label className="mt-4 flex cursor-pointer items-start justify-center gap-2 text-xs opacity-90"><input type="checkbox" className="mt-0.5" checked={whatsappOptIn} onChange={event=>{const checked=event.target.checked;setWhatsappOptIn(checked);if(!checked)setPhone('')}}/>Send me occasional WhatsApp offers too</label>
          {whatsappOptIn && <input type="tel" required aria-label="WhatsApp number" value={phone} onChange={event=>setPhone(event.target.value)} placeholder="WhatsApp number with country code" className="mt-3 h-12 w-full rounded-full bg-background px-5 text-sm text-foreground outline-none placeholder:text-muted-foreground"/>}
          {status && <p role="status" className="mt-3 text-xs opacity-90">{status}</p>}
        </form>
      </div>
    </section>
  );
}

export default function PinkBoxHome({ initialData }) {
  const data = initialData || {};
  const banners = (data.banners || []).filter((banner) => banner?.is_active !== false);
  const coupons = data.coupons || [];
  const settings = data.settings || {};
  const homepageSections = [...(data.homepageSections || [])].sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));
  const sectionMap = Object.fromEntries(homepageSections.map((item) => [item.section_type, item]));
  const section = (type) => sectionMap[type] || null;
  const defaultOrder = ['trust','collections','product-finder','about','features','reviews','contact','newsletter'];
  const orderedSections = homepageSections.length ? homepageSections : defaultOrder.map((section_type)=>({section_type}));
  const sectionNodes = {
    trust: <TrustBadges section={section('trust')}/>,
    collections: <ProductsSection categories={data.categories || []} section={section('collections')}/>,
    'product-finder': <ProductFinder section={section('product-finder')}/>,
    about: <AboutStrip section={section('about')} featuredProducts={data.featuredProducts || []}/>,
    features: <Features section={section('features')}/>,
    reviews: <Testimonials section={section('reviews')} reviews={data.reviews || []} sampleReviews={data.sampleReviews || []}/>,
    contact: <ContactForm section={section('contact')}/>,
    newsletter: <Newsletter section={section('newsletter')}/>,
  };
  return (
    <div className="min-h-screen bg-background">
      <ZipReferenceHeader settings={settings}/>
      <main>
        <Hero banner={banners} featuredProducts={data.featuredProducts || []} categories={data.categories || []}/>
        <section aria-label="PinkBox total packets sold" className="container mx-auto px-4 py-4 md:py-6">
          <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/5 via-background to-primary/5 px-5 py-5 shadow-sm sm:flex-row sm:px-8">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <PackageCheck className="h-6 w-6" aria-hidden="true"/>
              </span>
              <div>
                <p className="text-xs font-semibold tracking-widest text-primary uppercase">PinkBox product performance</p>
                <h2 className="mt-1 text-base font-semibold text-foreground sm:text-lg">Total packets sold</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Across the reported PinkBox product range</p>
              </div>
            </div>
            <p className="font-display text-3xl font-bold tracking-tight text-foreground tabular-nums sm:text-4xl">{TOTAL_PACKETS_SOLD}</p>
          </div>
        </section>
        <ProductPacketSalesSection />
        <CouponStrip coupons={coupons}/>
        <FeaturedProducts products={data.featuredProducts || []} hasBestSellers={Boolean(data.hasBestSellers)}/>
        <ProductFinder section={section('product-finder')} />
        {orderedSections.filter((row) => row.section_type !== 'product-finder').map((row,index)=><Fragment key={row.id||row.section_type||index}>{sectionNodes[row.section_type]||null}</Fragment>)}
        <BrandReelSection instagramUrl={settings.instagram_url} />
      </main>
      <ZipReferenceFooter settings={settings}/>
    </div>
  );
}
