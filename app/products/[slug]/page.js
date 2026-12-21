import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import ProductImageGallery from '@/components/ProductImageGallery';
import { notFound, permanentRedirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase-admin';
import ProductPurchasePanel from '@/components/ProductPurchasePanel';
import ProductEducationCards from '@/components/ProductEducationCards';
import ProductReviewForm from '@/components/ProductReviewForm';
import LegacyBrandTestimonials from '@/components/LegacyBrandTestimonials';
import { Star } from 'lucide-react';
import { cache } from 'react';
import { absoluteUrl, safeJsonLd, buildProductMetaDescription, sanitizePublicProductText } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Preserve old product URLs when a product slug is improved for SEO.
const LEGACY_PRODUCT_SLUGS = {
  e: 'maxi-care-3x-320mm-sanitary-pads',
};

const getProduct = cache(async function getProduct(slug) {
  const db = createAdminClient();
  const { data: settings } = await db
    .from('website_settings')
    .select('company_id,website_name,logo_url,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,announcement_text,free_shipping_threshold,default_shipping_charge,cod_enabled,cod_fee,online_payment_enabled')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();
  if (!settings) return null;

  const productFields = 'id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,track_inventory,allow_backorder,seo_title,seo_description,seo_keywords,is_active,cod_override,online_payment_override,shipping_charge_override,requires_personalization,personalization_label';
  const { data: matchedProduct } = await db
    .from('website_products')
    .select(productFields)
    .eq('company_id', settings.company_id)
    .eq('slug', slug)
    .eq('is_active', true)
    .or('sku.like.MDH-%,sku.like.BAG-%')
    .gt('price', 0)
    .maybeSingle();

  let product = matchedProduct;
  if (!product && LEGACY_PRODUCT_SLUGS[slug]) {
    const { data: replacement } = await db
      .from('website_products')
      .select(productFields)
      .eq('company_id', settings.company_id)
      .eq('slug', LEGACY_PRODUCT_SLUGS[slug])
      .eq('is_active', true)
      .or('sku.like.MDH-%,sku.like.BAG-%')
      .gt('price', 0)
      .maybeSingle();
    product = replacement;
  }
  if (!product) return null;

  const [{ data: images }, { data: variants }, { data: reviews }, { data: productCategoryMappings }] = await Promise.all([
    db.from('website_product_images')
      .select('image_url,alt_text,is_primary,sort_order')
      .eq('company_id', settings.company_id)
      .eq('product_id', product.id)
      .order('sort_order'),
    db.from('website_product_variants')
      .select('id,sku,title,option_values,price,compare_at_price,stock_quantity,image_url,is_active')
      .eq('company_id', settings.company_id)
      .eq('product_id', product.id)
      .eq('is_active', true)
      .order('created_at'),
    db.from('website_product_reviews')
      .select('id,customer_name,rating,title,review_text,created_at,is_verified_purchase')
      .eq('company_id', settings.company_id)
      .eq('product_id', product.id)
      .eq('is_approved', true)
      .order('is_verified_purchase', { ascending: false })
      .order('created_at', { ascending: false }),
    db.from('website_product_categories')
      .select('category_id')
      .eq('company_id', settings.company_id)
      .eq('product_id', product.id),
  ]);

  const categoryIds = [...new Set((productCategoryMappings || []).map((item) => item.category_id).filter(Boolean))];
  const { data: productCategories } = categoryIds.length
    ? await db.from('website_categories')
        .select('slug')
        .eq('company_id', settings.company_id)
        .eq('is_active', true)
        .in('id', categoryIds)
    : { data: [] };

  const orderedImages = [...(images || [])].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) ||
      Number(a.sort_order || 0) - Number(b.sort_order || 0),
  );
  const resolvedImages = orderedImages.length
    ? orderedImages
    : [{
        image_url: '/catalog-products/' + product.sku.toLowerCase() + '.webp',
        alt_text: product.title,
        is_primary: true,
        sort_order: 0,
      }];

  return {
    ...product,
    website_name: settings.website_name,
    logo_url: settings.logo_url,
    phone: settings.phone,
    email: settings.email,
    address: settings.address,
    instagram_url: settings.instagram_url,
    facebook_url: settings.facebook_url,
    youtube_url: settings.youtube_url,
    announcement_text: settings.announcement_text,
    whatsapp_number: settings.whatsapp_number,
    free_shipping_threshold: settings.free_shipping_threshold,
    default_shipping_charge: settings.default_shipping_charge,
    cod_enabled: product.cod_override === true || product.cod_override === false ? product.cod_override : settings.cod_enabled,
    cod_fee: settings.cod_fee,
    online_payment_enabled: product.online_payment_override === false ? false : settings.online_payment_enabled,
    images: resolvedImages,
    variants: variants || [],
    reviews: reviews || [],
    category_slugs: (productCategories || []).map((category) => category.slug).filter(Boolean),
  };
});

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) return { title: 'Product | PinkBox' };
  const url = absoluteUrl('/products/' + encodeURIComponent(p.slug));
  const title = p.seo_title || p.title + ' | ' + (p.website_name || 'PinkBox');
  const description = buildProductMetaDescription(p);
  const images = p.images.filter((image) => image.image_url).map((image) => image.image_url);

  return {
    title,
    description,
    keywords: p.seo_keywords
      ? p.seo_keywords.split(',').map((keyword) => keyword.trim()).filter(Boolean)
      : undefined,
    alternates: { canonical: '/products/' + encodeURIComponent(p.slug) },
    openGraph: { type: 'website', url, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function ProductPage({ params }) {
  const { slug } = await params;
  const fetchedProduct = await getProduct(slug);
  if (!fetchedProduct) notFound();
  if (slug !== fetchedProduct.slug) permanentRedirect('/products/' + encodeURIComponent(fetchedProduct.slug));

  // The raw catalogue record contains internal supplier notes and saved SEO text
  // with stale prices. Do not serialize those fields into the client component payload.
  const publicShortDescription = sanitizePublicProductText(fetchedProduct.short_description);
  const publicDescription = sanitizePublicProductText(fetchedProduct.description);
  const publicProduct = { ...fetchedProduct, short_description: publicShortDescription, description: publicDescription };
  const p = {
    ...publicProduct,
    description: publicDescription || publicShortDescription,
    seo_description: buildProductMetaDescription(publicProduct),
  };
  const verifiedReviews = p.reviews.filter((review) => review.is_verified_purchase === true);
  const qualityProductComparisons = {
    '7-soft-maxi-care-cottony-xxl-40-pcs': {
      compareSlug: '7-soft-ultra-cottony-xxl-40-pcs',
      compareName: '7 Soft Ultra Cottony XXL',
    },
    '7-soft-ultra-cottony-xxl-40-pcs': {
      compareSlug: '7-soft-maxi-care-cottony-xxl-40-pcs',
      compareName: '7 Soft Maxi Care Cottony XXL',
    },
  };
  const qualityProductComparison = qualityProductComparisons[p.slug];
  const productCategorySlugs = Array.isArray(p.category_slugs) ? p.category_slugs : [];
  // This Extra Soft sanitary variant is active in the catalogue but has no category mapping yet.
  const isSanitaryProduct = productCategorySlugs.includes('sanitary-pads') || p.sku === 'MDH-028';
  const isDiaperProduct = productCategorySlugs.includes('baby-diapers');
  const showQualityHighlights = isSanitaryProduct || isDiaperProduct;
  const educationCategorySlugs = isSanitaryProduct && !productCategorySlugs.includes('sanitary-pads')
    ? [...productCategorySlugs, 'sanitary-pads']
    : productCategorySlugs;

  const url = absoluteUrl('/products/' + encodeURIComponent(p.slug));
  const imageUrls = p.images.filter((image) => image.image_url).map((image) => image.image_url);
  const hasAvailableVariant = p.variants.length
    ? p.variants.some((variant) => Number(variant.stock_quantity || 0) > 0)
    : Number(p.stock_quantity || 0) > 0;
  const inStock = p.track_inventory === false || hasAvailableVariant || p.allow_backorder === true;
  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.title,
    description: buildProductMetaDescription(p),
    sku: p.sku || undefined,
    brand: p.brand ? { '@type': 'Brand', name: p.brand } : undefined,
    image: imageUrls.length ? imageUrls : undefined,
    url,
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'INR',
      price: Number(p.price || 0).toFixed(2),
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: {
        '@type': 'Organization',
        '@id': absoluteUrl('/#organization'),
        name: p.website_name || 'PinkBox',
        url: absoluteUrl('/'),
        ...(p.logo_url ? { logo: { '@type': 'ImageObject', url: p.logo_url } } : {}),
      },
    },
  };

  if (verifiedReviews.length) {
    const verifiedAverageRating = verifiedReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / verifiedReviews.length;
    productSchema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(verifiedAverageRating.toFixed(2)),
      reviewCount: verifiedReviews.length,
      bestRating: 5,
      worstRating: 1,
    };
  }

  const crumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Products', item: absoluteUrl('/shop') },
      { '@type': 'ListItem', position: 3, name: p.title, item: url },
    ],
  };
  const averageRating = verifiedReviews.length
    ? verifiedReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / verifiedReviews.length
    : 0;

  return (
    <div className="min-h-screen bg-background">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(productSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(crumbs) }} />
      <ZipReferenceHeader settings={p} />
      <main className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-12">
          <ProductImageGallery images={p.images} title={p.title} />

          <section className="flex flex-col">
            <h1 className="text-3xl font-bold text-foreground">{p.title}</h1>
            {verifiedReviews.length > 0 && (
              <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <span className="flex items-center gap-0.5" aria-label={averageRating.toFixed(1) + ' out of 5 stars'}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <Star
                      key={value}
                      className={'h-4 w-4 ' + (value <= Math.round(averageRating)
                        ? 'fill-primary text-primary'
                        : 'text-muted-foreground/40')}
                    />
                  ))}
                </span>
                <span>{averageRating.toFixed(1)} / 5 · {verifiedReviews.length} {verifiedReviews.length === 1 ? 'verified review' : 'verified reviews'}</span>
              </div>
            )}
            {showQualityHighlights && (
              <section aria-label="PinkBox quality promise" className="mb-6 rounded-2xl border border-border bg-secondary/40 p-5">
                <p className="text-xs font-semibold tracking-widest text-primary uppercase">The PinkBox quality promise</p>
                <h2 className="mt-2 text-xl font-bold text-foreground">Everyday Care. Quality You Can Trust.</h2>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {isDiaperProduct
                    ? 'For baby diapers, we make each variant’s size, pack count and product information easy to review. Use the weight range and fit guidance printed on the exact pack.'
                    : 'For sanitary pads, we make each variant’s size, length where specified, pack count and product information easy to review. Follow the usage directions printed on the exact pack.'}
                </p>
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-xl bg-background px-3 py-3">
                    <p className="text-sm font-semibold text-foreground">Quality systems</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">Supported by ISO certification.</p>
                  </div>
                  <div className="rounded-xl bg-background px-3 py-3">
                    <p className="text-sm font-semibold text-foreground">In-house laboratory</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">Laboratory testing supports quality checks.</p>
                  </div>
                  <div className="rounded-xl bg-background px-3 py-3">
                    <p className="text-sm font-semibold text-foreground">Clear product details</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">Variant-specific information helps you compare before choosing.</p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  Product features and specifications vary by variant. Always check the exact product details and pack before use.
                </p>
              </section>
            )}
            {qualityProductComparison && (
              <section aria-label="7 Soft XXL Cottony comparison" className="mb-6 rounded-2xl border border-border bg-card p-5">
                <p className="text-xs font-semibold tracking-widest text-primary uppercase">XXL Cottony options</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl bg-secondary/50 px-2 py-3">
                    <p className="font-display text-lg font-semibold text-foreground">320 mm</p>
                    <p className="mt-1 text-xs text-muted-foreground">XXL length</p>
                  </div>
                  <div className="rounded-xl bg-secondary/50 px-2 py-3">
                    <p className="font-display text-lg font-semibold text-foreground">40 pads</p>
                    <p className="mt-1 text-xs text-muted-foreground">Per pack</p>
                  </div>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">Compare the two 7 Soft XXL Cottony options before choosing.</p>
                <a href={`/products/${qualityProductComparison.compareSlug}`} className="mt-3 inline-flex text-sm font-semibold text-primary underline underline-offset-4">
                  Compare with {qualityProductComparison.compareName}
                </a>
              </section>
            )}
            <ProductPurchasePanel
              product={{
                ...p,
                images: p.images,
                image_url: p.images[0]?.image_url || null,
                variants: p.variants,
              }}
              description={p.description || p.short_description || ''}
            />
          </section>
        </div>

        <ProductEducationCards categorySlugs={educationCategorySlugs} product={p} />

        <section className="mt-16 border-t border-border pt-10" aria-label="Customer reviews">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-foreground">PinkBox Product Reviews</h2>
              {verifiedReviews.length > 0 ? (
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex gap-0.5" aria-label={averageRating.toFixed(1) + ' out of 5 stars'}>
                    {[1, 2, 3, 4, 5].map((value) => (
                      <Star
                        key={value}
                        className={'h-4 w-4 ' + (value <= Math.round(averageRating)
                          ? 'fill-primary text-primary'
                          : 'text-muted-foreground/40')}
                      />
                    ))}
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {averageRating.toFixed(1)} out of 5 · {verifiedReviews.length} {verifiedReviews.length === 1 ? 'verified review' : 'verified reviews'}
                  </span>
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  No verified purchase ratings yet.
                  {p.reviews.length > 0 && ' Approved customer feedback is shown below with its purchase status.'}
                </p>
              )}
            </div>
            <ProductReviewForm productId={p.id} hasReviews={p.reviews.length > 0} />
          </div>

          {p.reviews.length > 0 && (
            <ul className="mt-8 space-y-6">
              {p.reviews.map((review) => (
                <li key={review.id} className="rounded-lg border border-border bg-card p-6">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex gap-0.5" aria-label={review.rating + ' out of 5 stars'}>
                      {[1, 2, 3, 4, 5].map((value) => (
                        <Star
                          key={value}
                          className={'h-4 w-4 ' + (value <= review.rating
                            ? 'fill-primary text-primary'
                            : 'text-muted-foreground/40')}
                        />
                      ))}
                    </div>
                    {review.title && <h3 className="font-semibold text-foreground">{review.title}</h3>}
                    {review.is_verified_purchase === true
                      ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">Verified purchase</span>
                      : <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">Purchase not verified</span>}
                  </div>
                  <p className="mt-3 leading-relaxed text-muted-foreground">{review.review_text}</p>
                  <p className="mt-3 text-sm text-muted-foreground">
                    — {review.customer_name}, {new Date(review.created_at).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {String(p.brand || '').trim().toLowerCase() === '24 care' && (
          <LegacyBrandTestimonials />
        )}
      </main>
      <ZipReferenceFooter settings={p} />
    </div>
  );
}