import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { createAdminClient } from '@/lib/supabase-admin';
import ProductPurchasePanel from '@/components/ProductPurchasePanel';
import BulkEnquiryForm from '@/components/BulkEnquiryForm';
import ProductReviewForm from '@/components/ProductReviewForm';
import ProductImageGallery from '@/components/ProductImageGallery';
import ProductEducationCards from '@/components/ProductEducationCards';
import { getSampleProductFeedback, getSampleProductRatingSummary } from '@/lib/sample-product-feedback';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import { Star } from 'lucide-react';
import { absoluteUrl, limitMetaText, safeJsonLd } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Preserve old product URLs when a product slug is improved for SEO.
const LEGACY_PRODUCT_SLUGS = {
  e: 'maxi-care-3x-320mm-sanitary-pads',
  'soft-ultra-cottony-care-xxl-320-mm': '7-soft-ultra-cottony-xxl-40-pcs',
};


// Never publish an outdated price copied into product SEO text. The live Offer
// structured data and product UI remain the source of current pricing.
function getProductSeoDescription(product) {
  const description = String(product?.seo_description || product?.short_description || product?.description || '').trim();
  if (/(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?/i.test(description)) {
    return `Shop ${product.title} online at PinkBox. Check pack size, product details and availability. Delivery across India.`;
  }
  return description || `Shop ${product.title} online at PinkBox. Check product details and availability, with delivery across India.`;
}

// Bulk-only products have no retail checkout price, but their stored SEO copy can
// still describe the exact variant and pack. Fall back safely when no custom copy exists.
function getBulkEnquirySeoDescription(product, websiteName = 'PinkBox') {
  const description = String(product?.seo_description || '').trim();
  if (description && !/(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?/i.test(description)) {
    return description;
  }
  return `Wholesale enquiries for ${product.title} at ${websiteName}. Share your required quantity and delivery city to receive a bulk quote.`;
}

function getDiaperPackInfo(slug) {
  const value = String(slug || '');
  const sizeBeforeCount = value.match(/-(s|m|l|xl)-(\d+)-pcs$/i);
  if (sizeBeforeCount) {
    return { size: sizeBeforeCount[1].toUpperCase(), pieces: Number(sizeBeforeCount[2]) };
  }
  const sizeAfterCount = value.match(/-(\d+)-pcs-(s|m|l|xl)$/i);
  if (!sizeAfterCount) return null;
  return { size: sizeAfterCount[2].toUpperCase(), pieces: Number(sizeAfterCount[1]) };
}
function getShippingHighlight(product) {
  const override = product?.shipping_charge_override;
  if (override !== null && override !== undefined && Number.isFinite(Number(override))) {
    return Number(override) === 0
      ? 'Free shipping for this product'
      : `Shipping shown at checkout (from ₹${Number(override).toLocaleString('en-IN')})`;
  }
  const threshold = Number(product?.free_shipping_threshold || 0);
  if (threshold > 0) return `Free shipping above ₹${threshold.toLocaleString('en-IN')}`;
  if (Number(product?.default_shipping_charge || 0) === 0) return 'Free standard shipping on every order';
  return 'Shipping charges shown at checkout';
}

function ReviewStars({ rating }) {
  const safeRating = Math.max(0, Math.min(5, Number(rating) || 0));
  return (
    <span className="flex gap-0.5" aria-label={safeRating + ' out of 5 stars'}>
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

const getProduct = cache(async function getProduct(slug) {
  const db = createAdminClient();
  const { data: settings } = await db.from('website_settings').select('company_id,website_name,logo_url,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,announcement_text,free_shipping_threshold,default_shipping_charge,cod_enabled,online_payment_enabled').eq('slug', 'pinkbox').eq('status', 'active').maybeSingle();
  if (!settings) return null;
  const productFields = 'id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,track_inventory,allow_backorder,seo_title,seo_description,seo_keywords,is_active,cod_override,online_payment_override,shipping_charge_override,requires_personalization,personalization_label,bulk_enquiry_only';
  const { data: matchedProduct } = await db.from('website_products').select(productFields).eq('company_id', settings.company_id).eq('slug', slug).eq('is_active', true).maybeSingle();
  let product = matchedProduct && (matchedProduct.bulk_enquiry_only === true || Number(matchedProduct.price || 0) > 0) ? matchedProduct : null;
  // If an old slug no longer exists, load its mapped destination so the page can issue a permanent redirect.
  if (!product && LEGACY_PRODUCT_SLUGS[slug]) {
    const { data: replacement } = await db.from('website_products').select(productFields).eq('company_id', settings.company_id).eq('slug', LEGACY_PRODUCT_SLUGS[slug]).eq('is_active', true).maybeSingle();
    product = replacement && (replacement.bulk_enquiry_only === true || Number(replacement.price || 0) > 0) ? replacement : null;
  }
  if (!product) return null;
  const [{ data: images }, { data: variants }, { data: categoryMappings }] = await Promise.all([
    db.from('website_product_images').select('image_url,alt_text,is_primary,sort_order').eq('company_id', settings.company_id).eq('product_id', product.id).order('sort_order'),
    db.from('website_product_variants').select('id,sku,title,option_values,price,compare_at_price,stock_quantity,image_url,is_active').eq('company_id', settings.company_id).eq('product_id', product.id).eq('is_active', true).order('created_at'),
    db.from('website_product_categories').select('category_id').eq('company_id', settings.company_id).eq('product_id', product.id),
  ]);
  const categoryIds = [...new Set((categoryMappings || []).map((x) => x.category_id).filter(Boolean))];
  const { data: categories } = categoryIds.length
    ? await db.from('website_categories').select('id,slug').eq('company_id', settings.company_id).in('id', categoryIds).eq('is_active', true)
    : { data: [] };
  const category_slugs = (categories || []).map((category) => category.slug);
  let related_diaper_products = [];
  const diaperCategory = (categories || []).find((category) => category.slug === 'baby-diapers');
  if (diaperCategory) {
    const { data: diaperMappings } = await db
      .from('website_product_categories')
      .select('product_id')
      .eq('company_id', settings.company_id)
      .eq('category_id', diaperCategory.id);
    const diaperProductIds = [...new Set((diaperMappings || []).map((mapping) => mapping.product_id).filter(Boolean))];
    if (diaperProductIds.length) {
      const { data: diaperProducts } = await db
        .from('website_products')
        .select('title,slug,price')
        .eq('company_id', settings.company_id)
        .in('id', diaperProductIds)
        .eq('is_active', true)
        .gt('price', 0)
        .order('title', { ascending: true });
      related_diaper_products = (diaperProducts || []).filter((item) => getDiaperPackInfo(item.slug));
    }
  }
  const orderedImages = [...(images || [])].sort((a, b) => (Number(b.is_primary) - Number(a.is_primary)) || (Number(a.sort_order || 0) - Number(b.sort_order || 0)));
  const resolvedImages = orderedImages.length ? orderedImages : (product.sku ? [{ image_url: `/catalog-products/${String(product.sku).toLowerCase()}.webp`, alt_text: product.title, is_primary: true, sort_order: 0 }] : []);
  const { data: reviews } = await db.from('website_product_reviews').select('id,customer_name,rating,title,review_text,created_at,verified_order_id,is_verified_purchase').eq('company_id', settings.company_id).eq('product_id', product.id).eq('is_approved', true).order('created_at', { ascending: false });
  return { ...product, category_slugs, related_diaper_products, website_name: settings.website_name, logo_url: settings.logo_url, phone: settings.phone, whatsapp_number: settings.whatsapp_number, email: settings.email, address: settings.address, instagram_url: settings.instagram_url, facebook_url: settings.facebook_url, youtube_url: settings.youtube_url, announcement_text: settings.announcement_text, free_shipping_threshold: settings.free_shipping_threshold, default_shipping_charge: settings.default_shipping_charge, cod_enabled: settings.cod_enabled, online_payment_enabled: settings.online_payment_enabled, images: resolvedImages, variants: variants || [], reviews: reviews || [] };
});

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) return { title: 'Product | PinkBox' };
  const url = absoluteUrl(`/products/${encodeURIComponent(p.slug)}`);
  const title = limitMetaText(p.seo_title || (p.title + ' | ' + (p.website_name || 'PinkBox')), 60);
  const description = limitMetaText(
    p.bulk_enquiry_only
      ? getBulkEnquirySeoDescription(p, p.website_name || 'PinkBox')
      : getProductSeoDescription(p),
    160,
  );
  const images = p.images.filter(x => x.image_url).map(x => x.image_url);
  return {
    title,
    description,
    keywords: p.seo_keywords ? p.seo_keywords.split(',').map((keyword) => keyword.trim()).filter(Boolean) : undefined,
    alternates: { canonical: `/products/${encodeURIComponent(p.slug)}` },
    openGraph: { type: 'website', url, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images }
  };
}

export default async function ProductPage({ params }) {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) notFound();
  if (slug !== p.slug) permanentRedirect(`/products/${encodeURIComponent(p.slug)}`);
  const waNumber = String(p.whatsapp_number || '').replace(/[^0-9]/g, '');
  const waHref = waNumber ? `https://wa.me/${waNumber}?text=${encodeURIComponent(`Hi, I have a question about ${p.title}.`)}` : null;
  const url = absoluteUrl(`/products/${encodeURIComponent(p.slug)}`);
  const imageUrls = p.images.filter(x => x.image_url).map(x => x.image_url);
  const hasAvailableVariant = (p.variants || []).length ? p.variants.some(v => Number(v.stock_quantity || 0) > 0) : Number(p.stock_quantity || 0) > 0;
  const inStock = p.track_inventory === false || hasAvailableVariant || p.allow_backorder === true;
  const publishableReviews = (p.reviews || []).filter((review) => {
    const rating = Number(review.rating);
    return review.is_verified_purchase === true
      && Boolean(review.verified_order_id)
      && Number.isFinite(rating)
      && rating >= 1
      && rating <= 5
      && String(review.customer_name || '').trim();
  });
  // Keep older customer feedback distinct from new order-linked verified-purchase reviews.
  const displayReviews = publishableReviews;
  // Each approved, order-verified review replaces one illustrative sample entry.
  const sampleFeedback = getSampleProductFeedback(p.title, publishableReviews.length);
  const sampleRatingSummary = getSampleProductRatingSummary(p.title, publishableReviews.length);
  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.title,
    description: p.bulk_enquiry_only
      ? getBulkEnquirySeoDescription(p, p.website_name || 'PinkBox')
      : getProductSeoDescription(p),
    sku: p.sku || undefined,
    brand: p.brand ? { '@type': 'Brand', name: p.brand } : undefined,
    image: imageUrls.length ? imageUrls : undefined,
    url,
    ...(!p.bulk_enquiry_only ? {
      offers: {
        '@type': 'Offer',
        url,
        priceCurrency: 'INR',
        price: Number(p.price || 0).toFixed(2),
        availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          '@id': absoluteUrl('/pages/refund-policy#return-policy'),
          applicableCountry: 'IN',
          returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: 7,
          merchantReturnLink: absoluteUrl('/pages/refund-policy'),
        },
        shippingDetails: {
          '@type': 'OfferShippingDetails',
          shippingDestination: {
            '@type': 'DefinedRegion',
            addressCountry: 'IN',
          },
          shippingRate: {
            '@type': 'MonetaryAmount',
            value: 0,
            currency: 'INR',
          },
          deliveryTime: {
            '@type': 'ShippingDeliveryTime',
            handlingTime: {
              '@type': 'QuantitativeValue',
              minValue: 1,
              maxValue: 2,
              unitCode: 'DAY',
            },
            transitTime: {
              '@type': 'QuantitativeValue',
              minValue: 3,
              maxValue: 7,
              unitCode: 'DAY',
            },
          },
        },
        seller: {
          '@type': 'Organization',
          '@id': absoluteUrl('/#organization'),
          name: p.website_name || 'PinkBox',
          url: absoluteUrl('/'),
          ...(p.logo_url ? { logo: { '@type': 'ImageObject', url: p.logo_url } } : {}),
        },
      }
    } : {})
  };
  if (publishableReviews.length) {
    const averageRating = publishableReviews.reduce((sum, review) => sum + Number(review.rating), 0) / publishableReviews.length;
    productSchema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(averageRating.toFixed(2)),
      reviewCount: publishableReviews.length,
      bestRating: 5,
      worstRating: 1,
    };
    productSchema.review = publishableReviews.map((review) => {
      const createdAt = review.created_at ? new Date(review.created_at) : null;
      const datePublished = createdAt && Number.isFinite(createdAt.getTime())
        ? createdAt.toISOString().slice(0, 10)
        : undefined;
      return {
        '@type': 'Review',
        author: {
          '@type': 'Person',
          name: String(review.customer_name).trim(),
        },
        ...(datePublished ? { datePublished } : {}),
        ...(String(review.title || '').trim() ? { name: String(review.title).trim() } : {}),
        ...(String(review.review_text || '').trim() ? { reviewBody: String(review.review_text).trim() } : {}),
        reviewRating: {
          '@type': 'Rating',
          ratingValue: Number(review.rating),
          bestRating: 5,
          worstRating: 1,
        },
      };
    });
  }
  const crumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Shop', item: absoluteUrl('/shop') },
      { '@type': 'ListItem', position: 3, name: p.title, item: url }
    ]
  };
  const isBabyDiaper = (p.category_slugs || []).includes('baby-diapers');
  const isSanitaryProduct = (p.category_slugs || []).includes('sanitary-pads');
  const currentDiaperPack = isBabyDiaper ? getDiaperPackInfo(p.slug) : null;
  const sameSizeDiaperPacks = currentDiaperPack
    ? (p.related_diaper_products || []).filter((pack) => getDiaperPackInfo(pack.slug)?.size === currentDiaperPack.size)
    : [];
  const topicLinks = isBabyDiaper
    ? [
        { href: '/pages/baby-diaper-size-guide', label: 'Baby Diaper Size Guide' },
        { href: '/collections/baby-diapers', label: 'Browse Baby Diapers' }
      ]
    : isSanitaryProduct
      ? [
          { href: '/pages/sanitary-pads', label: 'Wholesale sanitary pad supply in Surat' },
          { href: '/pages/320mm-sanitary-pads', label: '320mm Sanitary Pads' },
          { href: '/pages/sanitary-pads-for-heavy-flow', label: 'Sanitary Pads for Heavy Flow' },
          ...(String(p.brand || '').toLowerCase().includes('24 care') ? [{ href: '/pages/24-care-sanitary-pads', label: '24 Care Sanitary Pads' }] : []),
          ...(String(p.brand || '').toLowerCase().includes('7 soft') ? [{ href: '/pages/7-soft-sanitary-pads', label: '7 Soft Sanitary Pads' }] : [])
        ]
      : [];

  const averageRating = publishableReviews.length
    ? publishableReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / publishableReviews.length
    : 0;

  return (
    <div className="min-h-screen bg-background">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(productSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(crumbs) }} />
      <ZipReferenceHeader settings={p} />
      <main className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-12">
          <ProductImageGallery images={p.images || []} title={p.title} />

          <section className="flex min-w-0 flex-col">
            <h1 className="text-3xl font-bold text-foreground">{p.title}</h1>
            {publishableReviews.length > 0 ? (
              <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <ReviewStars rating={averageRating} />
                <span>{averageRating.toFixed(1)} / 5 · {publishableReviews.length} verified {publishableReviews.length === 1 ? 'review' : 'reviews'}</span>
              </div>
            ) : sampleRatingSummary ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <ReviewStars rating={sampleRatingSummary.rating} />
                <span>{sampleRatingSummary.rating.toFixed(2)} / 5</span>
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">Rating</span><span className="text-xs text-muted-foreground">Illustrative workbook preview, not order-verified.</span>
              </div>
            ) : null}
            {p.short_description && (
              <p className="mt-4 leading-7 text-muted-foreground">{p.short_description}</p>
            )}

            {p.bulk_enquiry_only ? (
              <section className="mt-6 rounded-2xl border border-primary/20 bg-card p-5">
                <span className="inline-flex rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-primary">Bulk Enquiry Only</span>
                <h2 className="mt-3 text-2xl font-bold text-foreground">Bulk pricing on request</h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">This pack is available for wholesale / bulk requirements. Share your quantity and delivery city and PinkBox will contact you with a suitable quote.</p>
                <div className="mt-5"><BulkEnquiryForm product={{ title: p.title, sku: p.sku, url }} /></div>
              </section>
            ) : (
              <div className="mt-6">
                <ProductPurchasePanel
                  product={{
                    ...p,
                    images: p.images || [],
                    image_url: p.images?.[0]?.image_url || null,
                    variants: p.variants || [],
                  }}
                />
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-2 text-xs font-semibold">
              {!p.bulk_enquiry_only && Number(p.free_shipping_threshold || 0) > 0 && (
                <span className="rounded-full bg-secondary px-3 py-2 text-secondary-foreground">Free shipping above ₹{Number(p.free_shipping_threshold).toLocaleString('en-IN')}</span>
              )}
              {!p.bulk_enquiry_only && p.cod_enabled && <span className="rounded-full bg-secondary px-3 py-2 text-secondary-foreground">COD available</span>}
              {!p.bulk_enquiry_only && p.online_payment_enabled && <span className="rounded-full bg-secondary px-3 py-2 text-secondary-foreground">UPI / online payment</span>}
            </div>

            {!p.bulk_enquiry_only && (
              <div className="mt-4 rounded-xl border border-border bg-card p-4">
                <b className="text-sm text-foreground">{getShippingHighlight(p)}</b>
                <p className="mt-1 text-xs text-muted-foreground">Your final delivery charge is confirmed in the checkout summary.</p>
              </div>
            )}

            {waHref && (
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex w-fit items-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-xs font-bold text-white">
                Ask a question on WhatsApp
              </a>
            )}
            {p.description && (
              <details open className="mt-8 rounded-xl border border-border bg-card p-5">
                <summary className="cursor-pointer font-semibold text-foreground">Product details</summary>
                <p className="mt-4 whitespace-pre-line leading-7 text-muted-foreground">{p.description}</p>
              </details>
            )}
          </section>
        </div>

        {sameSizeDiaperPacks.length > 1 && (
          <section className="mt-12 rounded-2xl border border-border bg-card p-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">Compare pack options</p>
            <h2 className="mt-2 text-2xl font-bold text-foreground">
              7 Soft Size {currentDiaperPack.size} diaper packs
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">
              Compare the currently listed pack counts and prices for Size {currentDiaperPack.size}. Price per piece is calculated from the current product price and the piece count shown in the pack title; delivery charges, if any, are separate.
            </p>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className="px-3 py-3">Pack</th>
                    <th scope="col" className="px-3 py-3">Pieces</th>
                    <th scope="col" className="px-3 py-3">Current price</th>
                    <th scope="col" className="px-3 py-3">Price per piece</th>
                  </tr>
                </thead>
                <tbody>
                  {sameSizeDiaperPacks.map((pack) => {
                    const packInfo = getDiaperPackInfo(pack.slug);
                    const packPrice = Number(pack.price || 0);
                    const isCurrentPack = pack.slug === p.slug;
                    return (
                      <tr key={pack.slug} className={isCurrentPack ? 'border-b border-border bg-primary/5' : 'border-b border-border'}>
                        <td className="px-3 py-3 font-semibold">
                          <Link href={`/products/${encodeURIComponent(pack.slug)}`} className="text-primary underline-offset-4 hover:underline">
                            {pack.title}
                          </Link>
                          {isCurrentPack && <span className="ml-2 inline-block rounded-full bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary">Current pack</span>}
                        </td>
                        <td className="px-3 py-3 tabular-nums">{packInfo.pieces}</td>
                        <td className="px-3 py-3 tabular-nums">{packPrice.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</td>
                        <td className="px-3 py-3 tabular-nums">₹{(packPrice / packInfo.pieces).toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Choose the diaper size using the guidance printed on the exact pack first. This table compares pack quantities and listed prices only.
            </p>
            <Link href="/pages/baby-diaper-size-guide" className="mt-4 inline-flex font-semibold text-primary underline underline-offset-4">
              Read the 7 Soft diaper size guide by weight
            </Link>
          </section>
        )}

        <ProductEducationCards categorySlugs={p.category_slugs || []} product={p} />

        {topicLinks.length > 0 && (
          <section className="mt-12 rounded-2xl border border-border bg-card p-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">Related guides</p>
            <h2 className="mt-2 text-2xl font-bold text-foreground">{isBabyDiaper ? 'Choose the right diaper size' : 'Choose the right sanitary pads'}</h2>
            <div className="mt-4 flex flex-wrap gap-3">
              {topicLinks.map((link) => (
                <Link key={link.href} href={link.href} className="rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-primary hover:text-primary">
                  {link.label}
                </Link>
              ))}
              {isSanitaryProduct && <Link href="/blog" className="rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-primary hover:text-primary">Sanitary Pad Guides & Journal</Link>}
            </div>
          </section>
        )}

        <section id="reviews" className="mt-16 border-t border-border pt-10" aria-label="Customer feedback">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-foreground">Customer Reviews</h2>
              {publishableReviews.length > 0 ? (
                <div className="mt-2 flex items-center gap-2">
                  <ReviewStars rating={averageRating} />
                  <span className="text-sm text-muted-foreground">{averageRating.toFixed(1)} out of 5 · {publishableReviews.length} verified-purchase {publishableReviews.length === 1 ? 'review' : 'reviews'}</span>
                </div>
              ) : sampleFeedback.length > 0 ? (
                <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                  The cards marked Sample below are illustrative examples from the supplied content, not customer-submitted or verified reviews. They are not included in ratings or review counts.
                </p>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">No verified customer reviews yet. Reviews from eligible orders appear after verification and approval.</p>
              )}
            </div>
            <ProductReviewForm productId={p.id} />
          </div>

          {displayReviews.length > 0 && (
            <ul className="mt-8 space-y-6">
              {displayReviews.map((review) => {
                const reviewDate = review.created_at
                  ? new Date(review.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                  : null;
                return (
                  <li key={review.id} className="rounded-xl border border-border bg-card p-6">
                    <div className="flex flex-wrap items-center gap-3">
                      <ReviewStars rating={review.rating} />
                      {review.title && <h3 className="font-semibold text-foreground">{review.title}</h3>}
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                        Verified Buyer
                      </span>
                    </div>
                    <p className="mt-3 leading-relaxed text-muted-foreground">{review.review_text}</p>
                    <p className="mt-3 text-sm text-muted-foreground">
                      — {review.customer_name}
                      {review.city ? `, ${review.city}` : ''}
                      {reviewDate ? ` · ${reviewDate}` : ''}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}

          {sampleFeedback.length > 0 && (
            <div className="mt-8" aria-label="Illustrative sample product feedback">
              <div className="mb-4 inline-flex rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
                Sample feedback · illustrative only
              </div>
              <ul className="space-y-4">
                {sampleFeedback.map((sample, index) => (
                  <li key={p.slug + '-sample-' + index} className="rounded-xl border border-dashed border-amber-300 bg-card p-6">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <ReviewStars rating={sample.rating} />
                      <span className="text-xs font-semibold text-muted-foreground">{sample.rating.toFixed(1)} / 5</span>
                    </div>
                    <h3 className="font-semibold text-foreground">{sample.title}</h3>
                    <p className="mt-3 leading-relaxed text-muted-foreground">{sample.text}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                The stars and text are sample data from the supplied workbook. They are not verified purchases, are not included in genuine review totals, and are excluded from Product structured data.
              </p>
            </div>
          )}
        </section>
      </main>
      <ZipReferenceFooter settings={p} />
    </div>
  );
}
