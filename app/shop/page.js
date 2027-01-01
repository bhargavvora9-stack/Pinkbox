import { createAdminClient } from '@/lib/supabase-admin';
import { filterAvailableProducts } from '@/lib/product-availability';
import { getWebsiteProductOrderCounts, sortProductsByWebsiteOrders } from '@/lib/website-product-sales';
import { absoluteUrl, limitMetaText, safeJsonLd, sanitizePublicProductText } from '@/lib/seo';
import PinkBoxShopListing from '@/components/PinkBoxShopListing';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SHOP_TITLE = 'Sanitary Pads & Baby Diapers Online in India | PinkBox';
const SHOP_DESCRIPTION = 'Shop sanitary pads and baby diapers online at PinkBox. Compare pack sizes, current prices and availability, with delivery across India.';

export const metadata = {
  title: SHOP_TITLE,
  description: limitMetaText(SHOP_DESCRIPTION),
  alternates: { canonical: '/shop' },
  openGraph: { title: SHOP_TITLE, description: limitMetaText(SHOP_DESCRIPTION), url: '/shop', type: 'website' },
  twitter: { card: 'summary_large_image', title: SHOP_TITLE, description: limitMetaText(SHOP_DESCRIPTION) },
};

async function getShopData() {
  const db = createAdminClient();
  const { data: settings, error: settingsError } = await db
    .from('website_settings')
    .select('company_id,website_name,logo_url,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,announcement_text,free_shipping_threshold,default_shipping_charge,cod_enabled,online_payment_enabled')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  if (settingsError || !settings) return { settings: settings || {}, products: [] };

  const [productsResult, variantsResult, orderCounts] = await Promise.all([
    db.from('website_products')
      .select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,track_inventory,allow_backorder,featured,is_active,bulk_enquiry_only')
      .eq('company_id', settings.company_id)
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    db.from('website_product_variants')
      .select('id,product_id,title,sku,price,compare_at_price,stock_quantity,image_url,is_active')
      .eq('company_id', settings.company_id)
      .eq('is_active', true),
    getWebsiteProductOrderCounts(settings.company_id),
  ]);

  if (productsResult.error || variantsResult.error) {
    return { settings, products: [] };
  }

  const candidates = (productsResult.data || []).filter((product) =>
    product.bulk_enquiry_only === true || Number(product.price || 0) > 0
  );
  const retailProducts = candidates.filter((product) => product.bulk_enquiry_only !== true);
  const bulkOnlyProducts = candidates.filter((product) => product.bulk_enquiry_only === true);

  // Only show retail products whose stock state can be determined; bulk-only listings
  // remain available for enquiries and do not participate in retail stock gating.
  const sellableProductIds = new Set(
    filterAvailableProducts(retailProducts, variantsResult.data || []).map((product) => product.id)
  );
  const retailListings = filterAvailableProducts(
    retailProducts,
    variantsResult.data || [],
    { includeOutOfStock: true }
  );
  const visibleProducts = sortProductsByWebsiteOrders(
    [...retailListings, ...bulkOnlyProducts],
    orderCounts || {},
    sellableProductIds,
  );
  if (!visibleProducts.length) return { settings, products: [] };

  const ids = visibleProducts.map((product) => product.id);
  const [imagesResult, reviewsResult] = await Promise.all([
    db.from('website_product_images')
      .select('product_id,image_url,alt_text,sort_order,is_primary')
      .eq('company_id', settings.company_id)
      .in('product_id', ids)
      .order('sort_order'),
    db.from('website_product_reviews')
      .select('product_id,rating')
      .eq('company_id', settings.company_id)
      .eq('is_approved', true)
      .eq('is_verified_purchase', true)
      .not('verified_order_id', 'is', null)
      .in('product_id', ids),
  ]);

  if (imagesResult.error) return { settings, products: [] };

  const reviewStats = new Map();
  if (!reviewsResult.error) {
    for (const review of reviewsResult.data || []) {
      const current = reviewStats.get(review.product_id) || { total: 0, count: 0 };
      current.total += Number(review.rating || 0);
      current.count += 1;
      reviewStats.set(review.product_id, current);
    }
  }

  const imageMap = new Map();
  for (const image of imagesResult.data || []) {
    const current = imageMap.get(image.product_id) || [];
    current.push(image);
    imageMap.set(image.product_id, current);
  }

  const variantsByProductId = new Map();
  for (const variant of variantsResult.data || []) {
    const current = variantsByProductId.get(variant.product_id) || [];
    current.push(variant);
    variantsByProductId.set(variant.product_id, current);
  }

  const products = visibleProducts.map((product) => {
    const productImages = (imageMap.get(product.id) || []).sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(a.sort_order || 0) - Number(b.sort_order || 0)
    );
    const skuFallback = product.sku
      ? { image_url: `/catalog-products/${String(product.sku).toLowerCase()}.webp`, alt_text: product.title, is_primary: true }
      : null;
    const resolvedImages = productImages.length ? productImages : (skuFallback ? [skuFallback] : []);
    const reviewStat = reviewStats.get(product.id);
    return {
      ...product,
      review_average: reviewStat?.count ? Number((reviewStat.total / reviewStat.count).toFixed(1)) : 0,
      review_count: reviewStat?.count || 0,
      website_order_count: Number(orderCounts?.[product.id] || 0),
      short_description: sanitizePublicProductText(product.short_description),
      description: sanitizePublicProductText(product.description),
      variants: variantsByProductId.get(product.id) || [],
      images: resolvedImages,
      image_url: resolvedImages[0]?.image_url || null,
    };
  });

  return { settings, products };
}

export default async function ShopPage({ searchParams }) {
  const params = await searchParams;
  const initialSearch = String(params?.q || '').trim().slice(0, 100);
  const data = await getShopData();
  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: SHOP_TITLE,
    description: limitMetaText(SHOP_DESCRIPTION),
    url: absoluteUrl('/shop'),
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: data.products.length,
      itemListElement: data.products.map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: product.title,
        url: absoluteUrl(`/products/${encodeURIComponent(product.slug)}`),
      })),
    },
  };
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Shop', item: absoluteUrl('/shop') },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(collectionSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbs) }} />
      <PinkBoxShopListing settings={data.settings} products={data.products} initialSearch={initialSearch} />
    </>
  );
}
