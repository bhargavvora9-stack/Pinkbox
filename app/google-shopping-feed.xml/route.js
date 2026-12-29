import { createAdminClient } from '@/lib/supabase-admin';
import { absoluteUrl, sanitizePublicProductText } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Only send a barcode as GTIN when it has a valid GS1 length and check digit.
// Internal SKUs are deliberately not treated as manufacturer identifiers.
function getValidGtin(value) {
  const digits = String(value ?? '').replace(/\s+/g, '');
  if (!/^\d+$/.test(digits) || ![8, 12, 13, 14].includes(digits.length)) return null;

  let sum = 0;
  let weight = 3;
  for (let index = digits.length - 2; index >= 0; index -= 1) {
    sum += Number(digits[index]) * weight;
    weight = weight === 3 ? 1 : 3;
  }

  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === Number(digits[digits.length - 1]) ? digits : null;
}

function getFeedDescription(product) {
  const raw = product.short_description || product.description || product.title;
  return sanitizePublicProductText(raw) || product.title;
}

function getAvailability(product, variantsByProduct) {
  if (product.track_inventory === false || product.allow_backorder === true) return 'in_stock';

  const variants = variantsByProduct.get(product.id) || [];
  if (variants.length) {
    return variants.some((variant) => Number(variant.stock_quantity || 0) > 0)
      ? 'in_stock'
      : 'out_of_stock';
  }

  return Number(product.stock_quantity || 0) > 0 ? 'in_stock' : 'out_of_stock';
}

function getAbsoluteImageUrl(value) {
  const image = String(value || '').trim();
  if (!image) return '';
  if (/^https?:\/\//i.test(image)) return image;
  return absoluteUrl(image.startsWith('/') ? image : '/' + image);
}

export async function GET() {
  const db = createAdminClient();

  const { data: settings, error: settingsError } = await db
    .from('website_settings')
    .select('company_id')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  if (settingsError || !settings) {
    return new Response('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"></rss>', {
      status: 503,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const { data: products, error } = await db
    .from('website_products')
    .select('id,sku,title,slug,short_description,description,brand,barcode,price,stock_quantity,track_inventory,allow_backorder,bulk_enquiry_only,is_active')
    .eq('company_id', settings.company_id)
    .eq('is_active', true)
    .eq('bulk_enquiry_only', false)
    .gt('price', 0)
    .order('created_at', { ascending: false });

  if (error) {
    return new Response('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"></rss>', {
      status: 500,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const productIds = (products || []).map((product) => product.id);
  const [
    { data: images, error: imagesError },
    { data: mappings, error: mappingsError },
    { data: categories, error: categoriesError },
    { data: variants, error: variantsError },
  ] = await Promise.all([
    productIds.length
      ? db.from('website_product_images').select('product_id,image_url,is_primary,sort_order').eq('company_id', settings.company_id).in('product_id', productIds).order('sort_order')
      : Promise.resolve({ data: [], error: null }),
    productIds.length
      ? db.from('website_product_categories').select('product_id,category_id').eq('company_id', settings.company_id).in('product_id', productIds)
      : Promise.resolve({ data: [], error: null }),
    db.from('website_categories').select('id,name').eq('company_id', settings.company_id).eq('is_active', true),
    productIds.length
      ? db.from('website_product_variants').select('product_id,stock_quantity').eq('company_id', settings.company_id).in('product_id', productIds).eq('is_active', true)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (imagesError || mappingsError || categoriesError || variantsError) {
    return new Response('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"></rss>', {
      status: 500,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const imageMap = new Map();
  for (const image of images || []) {
    if (!image.image_url) continue;
    const current = imageMap.get(image.product_id);
    if (!current || Number(image.is_primary) > Number(current.is_primary) || Number(image.sort_order || 0) < Number(current.sort_order || 0)) {
      imageMap.set(image.product_id, image);
    }
  }

  const categoryMap = new Map((categories || []).map((category) => [category.id, category.name]));
  const productCategoryMap = new Map();
  for (const mapping of mappings || []) {
    const name = categoryMap.get(mapping.category_id);
    if (name && !productCategoryMap.has(mapping.product_id)) {
      productCategoryMap.set(mapping.product_id, name);
    }
  }

  const variantsByProduct = new Map();
  for (const variant of variants || []) {
    const rows = variantsByProduct.get(variant.product_id) || [];
    rows.push(variant);
    variantsByProduct.set(variant.product_id, rows);
  }

  const base = absoluteUrl('/');
  const items = (products || []).map((product) => {
    const image = getAbsoluteImageUrl(imageMap.get(product.id)?.image_url);
    if (!image) return '';

    const gtin = getValidGtin(product.barcode);
    const link = absoluteUrl('/products/' + encodeURIComponent(product.slug));

    return [
      '<item>',
      '<g:id>', esc(product.sku || product.id), '</g:id>',
      '<g:title>', esc(product.title), '</g:title>',
      '<g:description>', esc(getFeedDescription(product)), '</g:description>',
      '<g:link>', esc(link), '</g:link>',
      '<g:image_link>', esc(image), '</g:image_link>',
      '<g:availability>', getAvailability(product, variantsByProduct), '</g:availability>',
      '<g:condition>new</g:condition>',
      '<g:price>', esc(Number(product.price).toFixed(2)), ' INR</g:price>',
      product.brand ? '<g:brand>' + esc(product.brand) + '</g:brand>' : '',
      gtin ? '<g:gtin>' + esc(gtin) + '</g:gtin>' : '',
      productCategoryMap.get(product.id) ? '<g:product_type>' + esc(productCategoryMap.get(product.id)) + '</g:product_type>' : '',
      '<g:shipping><g:country>IN</g:country><g:service>Free Standard Shipping</g:service><g:price>0.00 INR</g:price><g:min_handling_time>1</g:min_handling_time><g:max_handling_time>2</g:max_handling_time><g:min_transit_time>3</g:min_transit_time><g:max_transit_time>7</g:max_transit_time></g:shipping>',
      '</item>',
    ].join('');
  }).filter(Boolean).join('');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '<channel>',
    '<title>PinkBox Products</title>',
    '<link>', esc(base), '</link>',
    '<description>PinkBox product feed for Google Merchant Center free listings.</description>',
    items,
    '</channel>',
    '</rss>',
  ].join('');

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
