import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase-admin';
import { absoluteUrl, limitMetaText, safeJsonLd, sanitizePublicProductText } from '@/lib/seo';
import { filterAvailableProducts } from '@/lib/product-availability';
import { getWebsiteProductOrderCounts, sortProductsByWebsiteOrders } from '@/lib/website-product-sales';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import ZipReferenceProductGrid from '@/components/ZipReferenceProductGrid';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function getCollection(slug) {
  const db = createAdminClient();
  const { data: settings } = await db
    .from('website_settings')
    .select('company_id,website_name,logo_url,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,announcement_text,free_shipping_threshold,default_shipping_charge,cod_enabled,online_payment_enabled')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();
  if (!settings) return null;

  const { data: category } = await db
    .from('website_categories')
    .select('id,name,slug,description,seo_title,seo_description,seo_keywords,image_url')
    .eq('company_id', settings.company_id)
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();
  if (!category) return null;

  const { data: mappings } = await db
    .from('website_product_categories')
    .select('product_id')
    .eq('company_id', settings.company_id)
    .eq('category_id', category.id);
  const ids = (mappings || []).map((item) => item.product_id).filter(Boolean);
  if (!ids.length) return { settings, category, products: [] };

  const [productsResult, variantsResult, orderCounts] = await Promise.all([
    db.from('website_products')
      .select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,track_inventory,allow_backorder,featured,bulk_enquiry_only,is_active')
      .eq('company_id', settings.company_id)
      .in('id', ids)
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    db.from('website_product_variants')
      .select('id,product_id,title,sku,price,compare_at_price,stock_quantity,image_url,is_active')
      .eq('company_id', settings.company_id)
      .in('product_id', ids)
      .eq('is_active', true),
    getWebsiteProductOrderCounts(settings.company_id),
  ]);
  if (productsResult.error) throw new Error(productsResult.error.message);
  if (variantsResult.error) throw new Error(variantsResult.error.message);

  const candidates = (productsResult.data || []).filter((product) =>
    product.bulk_enquiry_only === true || Number(product.price || 0) > 0
  );
  const retailProducts = candidates.filter((product) => product.bulk_enquiry_only !== true);
  const bulkOnlyProducts = candidates.filter((product) => product.bulk_enquiry_only === true);
  const variants = variantsResult.data || [];
  const sellableProductIds = new Set(filterAvailableProducts(retailProducts, variants).map((product) => product.id));
  const retailListings = filterAvailableProducts(retailProducts, variants, { includeOutOfStock: true });
  const visibleProducts = sortProductsByWebsiteOrders(
    [...retailListings, ...bulkOnlyProducts],
    orderCounts || {},
    sellableProductIds,
  );

  if (!visibleProducts.length) return { settings, category, products: [] };

  const visibleIds = visibleProducts.map((product) => product.id);
  const [imagesResult, reviewsResult] = await Promise.all([
    db.from('website_product_images')
      .select('product_id,image_url,alt_text,is_primary,sort_order')
      .eq('company_id', settings.company_id)
      .in('product_id', visibleIds)
      .order('sort_order'),
    db.from('website_product_reviews')
      .select('product_id,rating')
      .eq('company_id', settings.company_id)
      .eq('is_approved', true)
      .eq('is_verified_purchase', true)
      .not('verified_order_id', 'is', null)
      .in('product_id', visibleIds),
  ]);
  if (imagesResult.error) throw new Error(imagesResult.error.message);

  const imagesByProduct = new Map();
  for (const image of imagesResult.data || []) {
    const items = imagesByProduct.get(image.product_id) || [];
    items.push(image);
    imagesByProduct.set(image.product_id, items);
  }
  const variantsByProduct = new Map();
  for (const variant of variants) {
    const items = variantsByProduct.get(variant.product_id) || [];
    items.push(variant);
    variantsByProduct.set(variant.product_id, items);
  }
  const reviewStats = new Map();
  if (!reviewsResult.error) {
    for (const review of reviewsResult.data || []) {
      const stats = reviewStats.get(review.product_id) || { total: 0, count: 0 };
      stats.total += Number(review.rating || 0);
      stats.count += 1;
      reviewStats.set(review.product_id, stats);
    }
  }

  const products = visibleProducts.map((product) => {
    const images = (imagesByProduct.get(product.id) || []).sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(a.sort_order || 0) - Number(b.sort_order || 0)
    );
    const fallback = product.sku
      ? { image_url: `/catalog-products/${String(product.sku).toLowerCase()}.webp`, alt_text: product.title, is_primary: true }
      : null;
    const resolvedImages = images.length ? images : (fallback ? [fallback] : []);
    const stats = reviewStats.get(product.id);
    return {
      ...product,
      short_description: sanitizePublicProductText(product.short_description),
      description: sanitizePublicProductText(product.description),
      images: resolvedImages,
      image_url: resolvedImages[0]?.image_url || null,
      variants: variantsByProduct.get(product.id) || [],
      review_average: stats?.count ? Number((stats.total / stats.count).toFixed(1)) : 0,
      review_count: stats?.count || 0,
      website_order_count: Number(orderCounts?.[product.id] || 0),
    };
  });
  return { settings, category, products };
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  if (slug === 'bags') {
    return {
      title: 'Shop Sanitary Pads & Baby Diapers Online | PinkBox',
      alternates: { canonical: '/shop' },
      robots: { index: false, follow: true },
    };
  }
  const collection = await getCollection(slug);
  if (!collection) return { title: 'Collection | PinkBox' };
  const isSanitary = collection.category.slug === 'sanitary-pads';
  const isBabyDiapers = collection.category.slug === 'baby-diapers';
  const savedTitle = String(collection.category.seo_title || '').trim();
  const savedDescription = String(collection.category.seo_description || collection.category.description || '').trim();
  const title = isBabyDiapers && (!savedTitle || savedTitle === 'Baby Diapers Online in India | PinkBox')
    ? '7 Soft Baby Diapers Online in India | PinkBox'
    : savedTitle || (isSanitary ? 'Sanitary Pads & Sanitary Napkins | PinkBox' : collection.category.name + ' | PinkBox');
  const description = limitMetaText(
    isBabyDiapers && (!savedDescription || savedDescription === 'Shop baby diapers online at PinkBox. Compare 7 Soft diaper sizes and pack quantities, check current prices and order for delivery across India.')
      ? 'Shop 7 Soft baby diaper pants online at PinkBox. Compare S, M, L and XL sizes and Jumbo, Maha Jumbo and Premium packs. Check current prices and India delivery.'
      : savedDescription || (isSanitary
        ? 'Shop sanitary pads and sanitary napkins online at PinkBox. Explore 320mm, heavy-flow, cottony-surface and anti-bacterial sanitary pad options.'
        : 'Shop ' + collection.category.name + ' products at PinkBox. Explore product options, sizes, prices and everyday essentials.'),
    160,
  );
  const keywords = String(collection.category.seo_keywords || '').split(',').map((keyword) => keyword.trim()).filter(Boolean);
  const canonical = '/collections/' + encodeURIComponent(collection.category.slug);
  const shareImages = collection.category.image_url ? [collection.category.image_url] : undefined;
  const metaTitle = limitMetaText(title, 60);
  return {
    title: metaTitle,
    description,
    keywords: keywords.length ? keywords : undefined,
    alternates: { canonical },
    openGraph: { title: metaTitle, description, url: canonical, type: 'website', images: shareImages },
    twitter: { card: 'summary_large_image', title: metaTitle, description, images: shareImages },
  };
}

export default async function CollectionPage({ params }) {
  const { slug } = await params;
  if (slug === 'bags') permanentRedirect('/shop');
  const collection = await getCollection(slug);
  if (!collection || !collection.products?.length) notFound();

  const { category, products, settings } = collection;
  const isSanitary = category.slug === 'sanitary-pads';
  const isBabyDiapers = category.slug === 'baby-diapers';
  const guideLinks = isSanitary
    ? [
        ['/pages/320mm-sanitary-pads', '320mm Sanitary Pads'],
        ['/pages/sanitary-pads-for-heavy-flow', 'Sanitary Pads for Heavy Flow'],
        ['/pages/anti-bacterial-sanitary-pads', 'Anti-Bacterial Sanitary Pads'],
        ['/pages/24-care-sanitary-pads', '24 Care Sanitary Pads'],
        ['/pages/7-soft-sanitary-pads', '7 Soft Sanitary Pads'],
      ]
    : isBabyDiapers
      ? [
          ['/pages/shipping-policy', 'Shipping & Delivery'],
          ['/pages/refund-policy', 'Returns & Refunds'],
          ['/pages/contact-us', 'Customer Support'],
        ]
      : [];

  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: isSanitary ? 'Sanitary Pads & Sanitary Napkins' : category.name,
    url: absoluteUrl(`/collections/${encodeURIComponent(category.slug)}`),
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: products.map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: absoluteUrl(`/products/${encodeURIComponent(product.slug)}`),
        name: product.title,
      })),
    },
  };
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: isSanitary ? 'Sanitary Pads & Sanitary Napkins' : category.name, item: absoluteUrl(`/collections/${encodeURIComponent(category.slug)}`) },
    ],
  };

  return (
    <div className="min-h-screen bg-background">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(collectionSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbs) }} />
      <ZipReferenceHeader settings={settings} />
      <main className="container mx-auto px-4 py-12 md:py-16">
        <p className="text-xs font-semibold tracking-widest text-primary uppercase">{isSanitary ? 'Sanitary Care' : isBabyDiapers ? 'Baby Care' : 'Collection'}</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-5xl">
          {isSanitary ? 'Sanitary Pads & Sanitary Napkins' : isBabyDiapers ? '7 Soft Baby Diapers' : category.name}
        </h1>
        <p className="mt-4 max-w-3xl text-sm leading-7 text-muted-foreground">
          {isSanitary
            ? 'Shop sanitary pads and sanitary napkins online from PinkBox. Compare 320mm sanitary pads, heavy-flow protection, cottony surfaces and anti-bacterial options for everyday menstrual care.'
            : isBabyDiapers
              ? 'Shop 7 Soft baby diapers online at PinkBox. Compare available sizes and pack counts, then check product details and current prices before choosing a pack.'
              : category.description || `Explore the PinkBox ${category.name} collection with product details, current prices and availability.`}
        </p>
        {isSanitary && (
          <section
            aria-label="Wholesale sanitary pad supply in Surat"
            className="mt-5 flex flex-col gap-3 rounded-xl border border-primary/20 bg-card px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                For Surat retailers, resellers and distributors
              </p>
              <h2 className="mt-1 text-lg font-semibold text-foreground">Wholesale sanitary pad supply</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
                Explore bulk pack options and request a product-wise quote for your required quantity.
              </p>
            </div>
            <Link
              href="/pages/sanitary-pads"
              className="inline-flex w-fit shrink-0 items-center rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Wholesale enquiry for Surat
            </Link>
          </section>
        )}
        {isBabyDiapers && (
          <div className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-card px-4 py-3 text-sm">
            <span className="text-muted-foreground">Not sure which size to choose?</span>
            <Link
              href="/pages/baby-diaper-size-guide"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              Read the 7 Soft baby diaper size guide by weight
            </Link>
          </div>
        )}
        <div className="mt-8">
          <ZipReferenceProductGrid
            products={products}
            collectionSlug={category.slug}
            showPadLengthFilter={isSanitary}
          />
        </div>

        {guideLinks.length > 0 && (
          <section className="mt-14 rounded-2xl border border-border bg-card p-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">{isSanitary ? 'Explore sanitary care' : 'Baby care'}</p>
            <h2 className="mt-2 text-2xl font-semibold text-foreground">
              {isSanitary ? 'Sanitary pads for everyday, night and heavy flow' : 'Delivery and order support'}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">
              {isSanitary
                ? 'Explore guides covering sanitary pads, sanitary napkins, 320mm pads, heavy-flow protection, cottony surfaces and anti-bacterial options.'
                : 'Review PinkBox delivery, returns and customer-support information before placing your baby diaper order.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {guideLinks.map(([href, label]) => (
                <a key={href} href={href} className="rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-primary hover:text-primary">{label}</a>
              ))}
              {isSanitary && <Link href="/blog" className="rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-primary hover:text-primary">Sanitary Pad Journal</Link>}
            </div>
          </section>
        )}
      </main>
      <ZipReferenceFooter settings={settings} />
    </div>
  );
}
