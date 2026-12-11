import Link from 'next/link';
import ZipReferenceProductGrid from '@/components/ZipReferenceProductGrid';
import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase-admin';
import { absoluteUrl, safeJsonLd, sanitizePublicProductText } from '@/lib/seo';
import { filterAvailableProducts } from '@/lib/product-availability';
import { getWebsiteProductOrderCounts, sortProductsByWebsiteOrders } from '@/lib/website-product-sales';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function getCollection(slug) {
  const db = createAdminClient();
  const { data: settings } = await db.from('website_settings').select('company_id,website_name,logo_url,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,announcement_text,free_shipping_threshold,default_shipping_charge,cod_enabled,online_payment_enabled').eq('slug','pinkbox').eq('status','active').maybeSingle();
  if (!settings) return null;
  const { data: category } = await db.from('website_categories').select('id,name,slug,description,seo_title,seo_description,seo_keywords,image_url').eq('company_id',settings.company_id).eq('slug',slug).eq('is_active',true).maybeSingle();
  if (!category) return null;
  const { data: mappings } = await db.from('website_product_categories').select('product_id').eq('company_id',settings.company_id).eq('category_id',category.id);
  const ids = (mappings || []).map(x => x.product_id);
  const [productsResult, variantsResult, orderCounts, imagesResult, reviewsResult] = await Promise.all([
    ids.length ? db.from('website_products')
      .select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,track_inventory,allow_backorder,featured,is_active')
      .eq('company_id',settings.company_id).in('id',ids).eq('is_active',true)
      .or('sku.like.MDH-%,sku.like.BAG-%').gt('price',0).order('created_at',{ascending:false}) : Promise.resolve({data:[],error:null}),
    ids.length ? db.from('website_product_variants')
      .select('id,product_id,title,sku,price,compare_at_price,stock_quantity,image_url,is_active')
      .eq('company_id',settings.company_id).in('product_id',ids).eq('is_active',true) : Promise.resolve({data:[],error:null}),
    getWebsiteProductOrderCounts(settings.company_id),
    ids.length ? db.from('website_product_images')
      .select('product_id,image_url,alt_text,is_primary,sort_order')
      .eq('company_id',settings.company_id).in('product_id',ids).order('sort_order') : Promise.resolve({data:[],error:null}),
    ids.length ? db.from('website_product_reviews')
      .select('product_id,rating')
      .eq('company_id',settings.company_id).eq('is_approved',true).in('product_id',ids) : Promise.resolve({data:[],error:null}),
  ]);
  const { data: products, error: productsError } = productsResult;
  const { data: variants, error: variantsError } = variantsResult;
  if (productsError) throw new Error(productsError.message);
  if (variantsError) throw new Error(variantsError.message);
  const sellableProductIds = new Set(filterAvailableProducts(products || [], variants || []).map((product) => product.id));
  const availableProducts = sortProductsByWebsiteOrders(
    filterAvailableProducts(products || [], variants || [], { includeOutOfStock: true }),
    orderCounts,
    sellableProductIds,
  );
  const { data: images, error: imagesError } = imagesResult;
  const { data: reviews, error: reviewsError } = reviewsResult;
  if (imagesError) throw new Error(imagesError.message);

  const reviewStats = new Map();
  if (!reviewsError) {
    (reviews || []).forEach((review) => {
      const current = reviewStats.get(review.product_id) || { total: 0, count: 0 };
      current.total += Number(review.rating || 0);
      current.count += 1;
      reviewStats.set(review.product_id, current);
    });
  }
  const imageMap = {};
  (images || []).forEach((image) => {
    const productImages = imageMap[image.product_id] || [];
    productImages.push(image);
    imageMap[image.product_id] = productImages;
  });
  const variantsByProduct = {};
  (variants || []).forEach((variant) => {
    const productVariants = variantsByProduct[variant.product_id] || [];
    productVariants.push(variant);
    variantsByProduct[variant.product_id] = productVariants;
  });
  const collectionProducts = availableProducts.map((product) => {
    const productImages = (imageMap[product.id] || []).sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(a.sort_order || 0) - Number(b.sort_order || 0),
    );
    const fallback = {
      image_url: `/catalog-products/${product.sku.toLowerCase()}.webp`,
      alt_text: product.title,
      is_primary: true,
      sort_order: 0,
    };
    const resolvedImages = productImages.length ? productImages : [fallback];
    const reviewStat = reviewStats.get(product.id);
    return {
      ...product,
      review_average: reviewStat?.count ? Number((reviewStat.total / reviewStat.count).toFixed(1)) : 0,
      review_count: reviewStat?.count || 0,
      website_order_count: Number(orderCounts[product.id] || 0),
      short_description: sanitizePublicProductText(product.short_description),
      description: sanitizePublicProductText(product.description),
      variants: variantsByProduct[product.id] || [],
      images: resolvedImages,
      image_url: resolvedImages[0]?.image_url || fallback.image_url,
    };
  });
  return {
    settings,
    category,
    products: collectionProducts,
    hasActiveListings: (products || []).length > 0,
    hasSellableProducts: sellableProductIds.size > 0,
  };
}

export async function generateMetadata({params}) {
  const {slug} = await params; const c = await getCollection(slug);
  if (!c) return { title: 'Collection | PinkBox' };
  const isSanitary = c.category.slug === 'sanitary-pads';
  const isBabyDiapers = c.category.slug === 'baby-diapers';
  const isBags = c.category.slug === 'bags';
  const bagsAvailable = Boolean(c.hasSellableProducts);
  const bagsOutOfStock = Boolean(c.hasActiveListings) && !bagsAvailable;
  const title = isBags
    ? bagsAvailable
      ? 'Tote Bags, Handbags & Office Bags Online | PinkBox'
      : bagsOutOfStock ? 'PinkBox Bags | Out of Stock — Available Soon' : 'PinkBox Bags Collection | Temporarily Unavailable'
    : c.category.seo_title || (isSanitary
      ? 'Sanitary Pads & Sanitary Napkins | PinkBox'
      : isBabyDiapers
        ? 'Buy 7 Soft Baby Diaper Pants Online | PinkBox'
        : `${c.category.name} | PinkBox`);
  const description = isBags
    ? bagsAvailable
      ? 'Explore PinkBox tote bags, embroidered and floral designs, mini handbags and office bags. Compare product photos, current prices and availability.'
      : bagsOutOfStock
        ? 'PinkBox Bags are currently out of stock. Check back soon for updates on returning styles. Browse other currently available products at PinkBox.'
        : 'The PinkBox Bags collection is currently unavailable while listings are being refreshed. Check back soon for updates.'
    : c.category.seo_description || c.category.description || (isSanitary
      ? 'Shop sanitary pads and sanitary napkins online at PinkBox. Explore 320mm, heavy-flow, cottony-surface and anti-bacterial sanitary pad options.'
      : isBabyDiapers
        ? 'Shop 7 Soft baby diaper pants online at PinkBox. Compare available S, M, L and XL sizes, pack counts and current prices, with delivery across India.'
        : `Shop ${c.category.name} products at PinkBox. Explore product options, sizes, prices and everyday essentials.`);
  return {
    title,
    description,
    keywords: c.category.seo_keywords ? c.category.seo_keywords.split(',').map((keyword) => keyword.trim()).filter(Boolean) : undefined,
    alternates: { canonical: `/collections/${encodeURIComponent(c.category.slug)}` },
    openGraph: { title, description, url: absoluteUrl(`/collections/${encodeURIComponent(c.category.slug)}`), type: 'website', images: c.category.image_url ? [c.category.image_url] : undefined },
    twitter: { card: 'summary_large_image', title, description, images: c.category.image_url ? [c.category.image_url] : undefined },
  };
}

export default async function CollectionPage({params}) {
  const {slug} = await params; const c = await getCollection(slug); if (!c || (!c.products?.length && c.category.slug !== 'bags')) notFound();
  const isSanitary = c.category.slug === 'sanitary-pads';
  const isBabyDiapers = c.category.slug === 'baby-diapers';
  const isBags = c.category.slug === 'bags';
  const isHandBags = c.category.slug === 'hand-bags';
  const bagStyleGroups = isBags ? [
    {
      title: 'Floral & motif tote bags',
      description: 'Browse tote bag designs featuring floral, daisy, sunflower, butterfly, lotus and other decorative motifs.',
      products: c.products.filter((product) => /tote bag/i.test(product.title) && /(daisy|sunflower|butterfly|evil eye|lotus|panda|hummingbird|wildflower|pichwai|cherry|floral)/i.test(product.title)).slice(0, 3),
    },
    {
      title: 'Embroidered & personalised tote bags',
      description: 'Explore named embroidered and personalised tote bag designs from the PinkBox catalogue. Check each product page for its exact design details.',
      products: c.products.filter((product) => /tote bag/i.test(product.title) && /(embroider|personalised|personalized)/i.test(product.title)).slice(0, 3),
    },
    {
      title: 'Mini handbags & office bags',
      description: 'Compare compact mini handbag styles and office bag options for different everyday preferences.',
      products: c.products.filter((product) => /(mini hand ?bag|handbag|office bag)/i.test(product.title)).slice(0, 3),
    },
  ] : [];
  const guideLinks = isSanitary
    ? [
        ['/pages/sanitary-pads', 'Sanitary Pads Guide'],
        ['/pages/320mm-sanitary-pads', '320mm Sanitary Pads'],
        ['/pages/sanitary-pads-for-heavy-flow', 'Sanitary Pads for Heavy Flow'],
        ['/pages/anti-bacterial-sanitary-pads', 'Anti-Bacterial Sanitary Pads'],
        ['/pages/24-care-sanitary-pads', '24 Care Sanitary Pads'],
        ['/pages/7-soft-sanitary-pads', '7 Soft Sanitary Pads']
      ]
    : isBabyDiapers
      ? [
          ['/pages/baby-diaper-size-guide', 'Baby Diaper Size Guide'],
          ['/pages/shipping-policy', 'Shipping & Delivery'],
          ['/pages/refund-policy', 'Returns & Refunds'],
          ['/pages/contact-us', 'Customer Support']
        ]
      : [];
  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: isSanitary ? 'Sanitary Pads & Sanitary Napkins' : isBabyDiapers ? '7 Soft Baby Diaper Pants' : isBags ? 'Tote Bags, Handbags & Office Bags' : c.category.name,
    description: isBags
      ? c.hasSellableProducts
        ? 'Explore PinkBox tote bags, embroidered and floral designs, mini handbags and office bags.'
        : c.hasActiveListings
          ? 'PinkBox Bags are currently out of stock. Check back soon for updates on returning styles.'
          : 'The PinkBox Bags collection is currently unavailable while listings are being refreshed. Check back soon for updates.'
      : undefined,
    url: absoluteUrl(`/collections/${encodeURIComponent(c.category.slug)}`),
    mainEntity: { '@type': 'ItemList', itemListElement: c.products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: absoluteUrl(`/products/${encodeURIComponent(p.slug)}`), name: p.title })) }
  };
  const crumbs = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: isHandBags ? 'EcoCarry Hand Bags' : isSanitary ? 'Sanitary Pads & Sanitary Napkins' : isBabyDiapers ? '7 Soft Baby Diaper Pants' : isBags ? 'Personalized Cotton Tote Bags' : c.category.name, item: absoluteUrl(`/collections/${encodeURIComponent(c.category.slug)}`) }
    ]
  };
  return <>
  <ZipReferenceHeader settings={c.settings} />
  <main className="min-h-screen bg-white text-[#171717]">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(collectionSchema) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(crumbs) }} />
    
    <section className="mx-auto max-w-6xl px-5 pt-8 pb-3">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-black uppercase tracking-[.25em] text-[#d9295f]">{isSanitary ? 'Sanitary Care' : isBabyDiapers ? 'Baby Care' : isBags ? 'Bags' : 'Collection'}</p>
        <Link href="/shop" className="text-sm font-semibold text-[#c51f55] underline underline-offset-4">All products</Link>
      </div>
      <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{isSanitary ? 'Sanitary Pads & Sanitary Napkins' : isBabyDiapers ? '7 Soft Baby Diaper Pants' : isBags ? 'Tote Bags, Handbags & Office Bags' : c.category.name}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">{isSanitary ? 'Compare available sanitary pads by product type, pack size and current price.' : isBabyDiapers ? 'Compare 7 Soft diaper pants by size, pack count and current price.' : isBags ? (c.hasSellableProducts ? 'Browse available tote bags, handbags and office bag styles, with current prices and product details.' : 'Check back for bag availability updates, or browse other PinkBox products.') : `Browse the PinkBox ${c.category.name} collection and compare current product details and prices.`}</p>
      {isSanitary && <div className="mt-4 rounded-2xl border border-[#d9295f]/15 bg-[#fff9fb] px-5 py-4 sm:flex sm:items-center sm:justify-between sm:gap-5">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#d9295f]">PinkBox buying guide</p>
          <h2 className="mt-1 text-base font-bold text-gray-900">How to choose sanitary pads</h2>
          <p className="mt-1 text-sm leading-6 text-gray-600">Compare absorbency, length, fit, wings and pack details before choosing.</p>
        </div>
        <Link href="/pages/sanitary-pads" className="mt-3 inline-flex shrink-0 items-center rounded-full border border-[#d9295f]/25 bg-white px-4 py-2 text-sm font-semibold text-[#c51f55] hover:border-[#d9295f] sm:mt-0">Read the guide →</Link>
      </div>}
<div className="mt-6">
  {isBags && !c.hasSellableProducts ? (
    <div className="rounded-3xl border border-dashed border-[#d9295f]/25 bg-[#fff8fa] px-6 py-12 text-center sm:px-10">
      <p className="inline-flex rounded-full border border-[#d9295f]/20 bg-white px-4 py-2 text-xs font-black uppercase tracking-[.22em] text-[#d9295f]">{c.hasActiveListings ? 'Out of stock' : 'Currently unavailable'}</p>
      <h2 className="mt-4 text-2xl font-black tracking-tight text-gray-900">{c.hasActiveListings ? 'PinkBox Bags — Available Soon' : 'PinkBox Bags — Check Back Soon'}</h2>
      <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 text-gray-600">{c.hasActiveListings ? 'Our listed bag styles are currently out of stock. Please check back soon for availability updates.' : 'Our bag collection is temporarily unavailable while listings are being refreshed. Please check back soon for updates.'}</p>
      <Link href="/shop" className="mt-6 inline-flex rounded-full bg-[#d9295f] px-5 py-3 text-sm font-semibold text-white">Explore available products</Link>
    </div>
  ) : <ZipReferenceProductGrid products={c.products} />}
</div>
      {isBags && c.hasSellableProducts && <section className="mt-14 rounded-3xl border border-[#d9295f]/15 bg-gradient-to-br from-[#fff7fa] via-white to-[#faf7ff] p-6 sm:p-8"><p className="text-xs font-black uppercase tracking-[.22em] text-[#d9295f]">Find your style</p><h2 className="mt-2 text-2xl font-black tracking-tight">Explore tote bags and handbags by style</h2><p className="mt-2 max-w-3xl text-sm leading-7 text-gray-600">PinkBox brings several bag styles together in one collection. Use these groups to discover floral and motif tote bags, embroidered and personalised designs, compact handbags and office bags.</p><div className="mt-6 grid gap-4 md:grid-cols-3">{bagStyleGroups.map((group) => <article key={group.title} className="rounded-2xl border border-[#d9295f]/10 bg-white p-5 shadow-sm"><h3 className="text-base font-extrabold text-gray-900">{group.title}</h3><p className="mt-2 text-sm leading-6 text-gray-600">{group.description}</p><div className="mt-4 space-y-2 border-t border-[#d9295f]/10 pt-4">{group.products.map((product) => <Link key={product.id} href={`/products/${encodeURIComponent(product.slug)}`} className="block text-sm font-semibold text-[#c51f55] underline decoration-[#d9295f]/30 underline-offset-4 hover:decoration-[#d9295f]">{product.title}</Link>)}</div></article>)}</div></section>}
      {isSanitary && <div className="mt-14 rounded-3xl border bg-[#fff9fb] p-6"><p className="text-xs font-black uppercase tracking-[.25em] text-[#d9295f]">Explore sanitary care</p><h2 className="mt-2 text-2xl font-black">Sanitary pads for everyday, night and heavy flow</h2><p className="mt-2 max-w-3xl text-sm leading-7 text-gray-600">PinkBox covers common sanitary pad searches including sanitary pads, sanitary napkins, 320mm sanitary pads, heavy-flow sanitary pads, cottony-surface pads and anti-bacterial sanitary pads. Use the guides below to compare the right type for your needs.</p><div className="mt-4 flex flex-wrap gap-3">{guideLinks.map(([href,label])=><Link key={href} href={href} className="rounded-full border bg-white px-4 py-2 text-sm font-semibold hover:border-[#d9295f] hover:text-[#d9295f]">{label}</Link>)}<Link href="/blog" className="rounded-full border bg-white px-4 py-2 text-sm font-semibold hover:border-[#d9295f] hover:text-[#d9295f]">Sanitary Pad Journal</Link></div></div>}
      {isBabyDiapers && <div className="mt-14 rounded-3xl border bg-[#fff9fb] p-6"><p className="text-xs font-black uppercase tracking-[.25em] text-[#d9295f]">Baby care</p><h2 className="mt-2 text-2xl font-black">Compare 7 Soft Baby Diaper Pants by Size and Pack</h2><p className="mt-2 max-w-3xl text-sm leading-7 text-gray-600">Browse 7 Soft baby diaper pants in sizes S, M, L and XL. Compare Jumbo, Maha Jumbo and Premium packs by the listed size, piece count and current price before ordering.</p><div className="mt-4 flex flex-wrap gap-3">{guideLinks.map(([href,label])=><Link key={href} href={href} className="rounded-full border bg-white px-4 py-2 text-sm font-semibold hover:border-[#d9295f] hover:text-[#d9295f]">{label}</Link>)}</div></div>}
      {!isSanitary && !isBabyDiapers && <div className="mt-14 rounded-3xl border bg-[#fff9fb] p-6"><p className="text-xs font-black uppercase tracking-[.25em] text-[#d9295f]">Related guide</p><h2 className="mt-2 text-2xl font-black">Explore PinkBox guides</h2><div className="mt-4 flex flex-wrap gap-3">{guideLinks.map(([href,label])=><Link key={href} href={href} className="rounded-full border bg-white px-4 py-2 text-sm font-semibold hover:border-[#d9295f] hover:text-[#d9295f]">{label}</Link>)}<Link href="/blog" className="rounded-full border bg-white px-4 py-2 text-sm font-semibold hover:border-[#d9295f] hover:text-[#d9295f]">View all articles</Link></div></div>}
    </section>
  </main>
  <ZipReferenceFooter />
  </>;
}
