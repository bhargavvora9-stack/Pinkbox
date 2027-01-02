import PinkBoxHome from '../components/PinkBoxHome';
import { cache } from 'react';
import { createAdminClient } from '@/lib/supabase-admin';
import { filterAvailableProducts } from '@/lib/product-availability';
import { getWebsiteProductOrderCounts, sortProductsByWebsiteOrders } from '@/lib/website-product-sales';
import { absoluteUrl, limitMetaText, safeJsonLd, sanitizePublicProductText } from '@/lib/seo';
import { isPublishableVerifiedProductReview } from '@/lib/product-review-validation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function selectAlternatingCategoryProducts(products, categories, mappings, limit = 4) {
  const categoriesByProduct = new Map();

  for (const mapping of mappings) {
    if (!mapping?.product_id || !mapping?.category_id) continue;
    const ids = categoriesByProduct.get(mapping.product_id) || new Set();
    ids.add(mapping.category_id);
    categoriesByProduct.set(mapping.product_id, ids);
  }

  const productsByCategory = new Map(
    categories.map((category) => [
      category.id,
      products.filter((product) => categoriesByProduct.get(product.id)?.has(category.id)),
    ]),
  );
  const offsets = new Map();
  const selected = [];
  const selectedIds = new Set();

  while (selected.length < limit) {
    let addedInRound = false;

    for (const category of categories) {
      const candidates = productsByCategory.get(category.id) || [];
      let offset = offsets.get(category.id) || 0;

      while (offset < candidates.length && selectedIds.has(candidates[offset].id)) {
        offset += 1;
      }

      if (offset >= candidates.length) {
        offsets.set(category.id, offset);
        continue;
      }

      const product = candidates[offset];
      selected.push(product);
      selectedIds.add(product.id);
      offsets.set(category.id, offset + 1);
      addedInRound = true;

      if (selected.length >= limit) break;
    }

    if (!addedInRound) break;
  }

  return selected;
}

const getStoreData = cache(async function getStoreData() {
  const db = createAdminClient();
  const { data: settings } = await db
    .from('website_settings')
    .select('company_id,website_name,meta_title,meta_description,logo_url,phone,email,address,instagram_url,facebook_url,youtube_url,announcement_text,free_shipping_threshold')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  if (!settings) return null;

  const companyId = settings.company_id;
  const now = new Date().toISOString();

  // The homepage only renders collection tiles, hero banners and coupon offers.
  // Fetch only the IDs needed to decide which collections have products; avoid
  // loading full product descriptions, variants, image rows, blog bodies and reviews.
  const [products, featuredProductRows, homepageReviews, categories, banners, mappings, discounts, homepageSections, orderCounts] = await Promise.all([
    db.from('website_products')
      .select('id')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .gt('price', 0),
    db.from('website_products')
      .select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,track_inventory,allow_backorder,bulk_enquiry_only,featured,is_active')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .gt('price', 0)
      .order('featured', { ascending: false })
      .order('created_at', { ascending: false }),
    db.from('website_product_reviews')
      .select('id,product_id,customer_name,rating,title,review_text,created_at,is_approved,is_verified_purchase,verified_order_id')
      .eq('company_id', companyId)
      .eq('is_approved', true)
      .eq('is_verified_purchase', true)
      .not('verified_order_id', 'is', null)
      .order('created_at', { ascending: false }),
    db.from('website_categories')
      .select('id,name,slug,image_url,sort_order')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .order('sort_order'),
    db.from('website_banners')
      .select('id,title,subtitle,image_url,mobile_image_url,button_text,button_url,sort_order,starts_at,ends_at,is_active')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .order('sort_order'),
    db.from('website_product_categories')
      .select('product_id,category_id')
      .eq('company_id', companyId),
    db.from('website_discounts')
      .select('id,name,code,discount_type,value,minimum_order_amount,starts_at,ends_at,usage_limit,usage_count,is_active')
      .eq('company_id', companyId)
      .eq('is_active', true),
    db.from('website_homepage_sections')
      .select('id,section_type,title,settings,sort_order,is_active')
      .eq('company_id', companyId)
      .order('sort_order'),
    getWebsiteProductOrderCounts(companyId),
  ]);

  const results = { products, featuredProductRows, homepageReviews, categories, banners, mappings, discounts, homepageSections };
  const failed = Object.values(results).find((result) => result?.error);
  if (failed) throw new Error(failed.error.message);

  const activeBanners = (banners.data || []).filter(
    (banner) => (!banner.starts_at || banner.starts_at <= now) && (!banner.ends_at || banner.ends_at >= now)
  );

  const availableProductIds = new Set((products.data || []).map((product) => product.id));
  const categoryProductCounts = {};
  for (const mapping of mappings.data || []) {
    if (!availableProductIds.has(mapping.product_id)) continue;
    categoryProductCounts[mapping.category_id] = (categoryProductCounts[mapping.category_id] || 0) + 1;
  }

  const availableCategories = (categories.data || []).filter(
    (category) => Number(categoryProductCounts[category.id] || 0) > 0
  );
  const visibleCategories = (categories.data || []).filter(
    (category) => Number(categoryProductCounts[category.id] || 0) > 0
  );

  const featuredIds = (featuredProductRows.data || []).map((product) => product.id);
  const [featuredVariantsResult, featuredImagesResult] = featuredIds.length
    ? await Promise.all([
        db.from('website_product_variants').select('id,product_id,title,sku,price,compare_at_price,stock_quantity,image_url,is_active').eq('company_id', companyId).in('product_id', featuredIds).eq('is_active', true).order('created_at', { ascending: true }),
        db.from('website_product_images').select('product_id,image_url,alt_text,is_primary,sort_order').eq('company_id', companyId).in('product_id', featuredIds).order('sort_order'),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (featuredVariantsResult.error || featuredImagesResult.error) throw new Error(featuredVariantsResult.error?.message || featuredImagesResult.error?.message);
  const sellableProductIds = new Set(filterAvailableProducts(featuredProductRows.data || [], featuredVariantsResult.data || [], { includeBulkEnquiryOnly: false }).map((product) => product.id));
  const rankedFeaturedRows = sortProductsByWebsiteOrders(featuredProductRows.data || [], orderCounts, sellableProductIds);
  const selectedFeaturedRows = selectAlternatingCategoryProducts(
    rankedFeaturedRows,
    visibleCategories,
    mappings.data || [],
    4,
  );
  const hasBestSellers = selectedFeaturedRows.some((product) => product.is_best_seller);
  const variantsByProduct = new Map();
  for (const variant of featuredVariantsResult.data || []) {
    const rows = variantsByProduct.get(variant.product_id) || [];
    rows.push(variant);
    variantsByProduct.set(variant.product_id, rows);
  }
  const imagesByProduct = new Map();
  for (const image of featuredImagesResult.data || []) {
    const rows = imagesByProduct.get(image.product_id) || [];
    rows.push(image);
    imagesByProduct.set(image.product_id, rows);
  }
  const homepageFeaturedProducts = selectedFeaturedRows.map((product) => {
    const productImages = (imagesByProduct.get(product.id) || []).sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(a.sort_order || 0) - Number(b.sort_order || 0));
    const fallback = `/catalog-products/${String(product.sku || '').toLowerCase()}.webp`;
    return { ...product, website_order_count: Number(orderCounts[product.id] || 0), short_description: sanitizePublicProductText(product.short_description), description: sanitizePublicProductText(product.description), variants: variantsByProduct.get(product.id) || [], images: productImages.length ? productImages : [{ image_url: fallback, alt_text: product.title }], image_url: productImages[0]?.image_url || fallback };
  });
  const verifiedHomepageReviews = (homepageReviews.data || []).filter(isPublishableVerifiedProductReview);
  const renderHomepageSections = (homepageSections.data || []).map((section) => (
    section.section_type === 'reviews'
      ? {
          ...section,
          is_active: true,
          settings: {
            ...section.settings,
            eyebrow: 'Verified customer feedback',
            description: 'Only approved reviews from verified purchases are shown here.',
          },
        }
      : section
  ));
  if (renderHomepageSections.length && !renderHomepageSections.some((section) => section.section_type === 'reviews')) {
    const nextSortOrder = Math.max(0, ...renderHomepageSections.map((section) => Number(section.sort_order) || 0)) + 1;
    renderHomepageSections.push({
      id: 'pinkbox-verified-reviews',
      section_type: 'reviews',
      title: 'Customer Reviews',
      settings: {
        eyebrow: 'Verified customer feedback',
        description: 'Only approved reviews from verified purchases are shown here.',
      },
      sort_order: nextSortOrder,
      is_active: true,
    });
  }

  return {
    settings,
    categories: visibleCategories,
    availableCategories,
    featuredProducts: homepageFeaturedProducts,
    hasBestSellers,
    reviews: verifiedHomepageReviews.slice(0, 6),
    banners: activeBanners,
    homepageSections: renderHomepageSections,
    coupons: (discounts.data || [])
      .filter((coupon) =>
        (!coupon.starts_at || coupon.starts_at <= now) &&
        (!coupon.ends_at || coupon.ends_at >= now) &&
        (coupon.usage_limit == null || Number(coupon.usage_count || 0) < Number(coupon.usage_limit))
      )
      .map((coupon) => ({
        id: coupon.id,
        code: coupon.code,
        description: coupon.name || null,
        discount_type: coupon.discount_type,
        discount_value: coupon.value,
        min_order_amount: coupon.minimum_order_amount || 0,
      })),
  };
});
export async function generateMetadata() {
  const data = await getStoreData();
  const s = data?.settings || null;
  const legacyTitle = 'Sanitary Pads, Baby Diapers & Bags | PinkBox';
  const legacyDescription = 'Shop sanitary pads, baby diapers and bags at PinkBox. Explore tote bags, handbags and office bag designs together in one collection.';
  const storedTitle = String(s?.meta_title || '').trim();
  const storedDescription = String(s?.meta_description || '').trim();
  const mentionsRemovedCategory = /\b(bags?|tote|handbags?|office bags?)\b/i;
  const title = limitMetaText(
    !storedTitle
      || storedTitle === legacyTitle
      || mentionsRemovedCategory.test(storedTitle)
      || !String(storedTitle).toLowerCase().includes('sanitary napkin')
      ? 'Sanitary Napkins & 320mm Pads Online | PinkBox'
      : storedTitle,
    60,
  );
  const description = limitMetaText(
    !storedDescription
      || storedDescription === legacyDescription
      || mentionsRemovedCategory.test(storedDescription)
      || !String(storedDescription).toLowerCase().includes('sanitary napkin')
      ? 'Shop sanitary napkins, sanitary pads and 7 Soft baby diapers online at PinkBox. Compare pack sizes, prices and availability. Delivery across India.'
      : storedDescription,
    160,
  );
  return {
    title,
    description,
    openGraph: { title, description, url: absoluteUrl('/'), images: s?.logo_url ? [s.logo_url] : undefined, type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
    alternates: { canonical: absoluteUrl('/') },
  };
}

export default async function HomePage(){
  const data = await getStoreData();
  const s = data?.settings || null;
  const publicSettings = { ...(data?.settings || {}) };
  delete publicSettings.meta_title;
  delete publicSettings.meta_description;
  const publicData = data ? { ...data, settings: publicSettings } : data;
  const name = s?.website_name || 'PinkBox';
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://mypinkbox.vercel.app';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': absoluteUrl('/#organization'),
    name,
    description: data?.availableCategories?.length ? `Explore ${data.availableCategories.map((category) => category.name).join(', ')} currently available at ${name}.` : undefined,
    logo: s?.logo_url || undefined,
    url: siteUrl,
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      '@id': absoluteUrl('/pages/refund-policy#return-policy'),
      name: 'PinkBox return policy for eligible unopened, sealed products',
      description: 'Eligible unopened, sealed products may be returned within 7 days of delivery. Opened personal-hygiene products are not accepted for change-of-mind returns. Damaged, defective or incorrect items are handled under the published refund policy.',
      applicableCountry: 'IN',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 7,
      merchantReturnLink: absoluteUrl('/pages/refund-policy'),
    },
    hasShippingService: {
      '@type': 'ShippingService',
      '@id': absoluteUrl('/pages/shipping-policy#standard-shipping'),
      name: 'PinkBox standard shipping',
      description: 'Free standard shipping across India, subject to delivery pincode availability. Orders are typically processed within 1–2 business days after confirmation and delivered within 3–7 business days after dispatch.',
      fulfillmentType: 'https://schema.org/FulfillmentTypeDelivery',
      shippingConditions: [{
        '@type': 'ShippingConditions',
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'IN',
        },
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: 0,
          currency: 'INR',
        },
      }],
    }
  };
  const websiteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name,
    url: process.env.NEXT_PUBLIC_SITE_URL || 'https://mypinkbox.vercel.app',
    description: data?.availableCategories?.length ? `Explore ${data.availableCategories.map((category) => category.name).join(', ')} currently available at ${name}.` : undefined,
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(websiteJsonLd) }} />
      <PinkBoxHome initialData={publicData} />
    </>
  );
}