import { createAdminClient } from '@/lib/supabase-admin';
import { absoluteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function feedDescription(value) {
  return String(value ?? '')
    .replace(/\\s*\\|\\s*Brochure case badge printed\\s*["“]?\\s*80\\s*Pcs\\s*["”]?\\s*/i, '')
    .trim();
}

function xml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  const db = createAdminClient();
  const { data: settings } = await db
    .from('website_settings')
    .select('company_id,website_name')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  if (!settings) return new Response('Store not configured', { status: 503 });

  const { data: products } = await db
    .from('website_products')
    .select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,allow_backorder,bulk_enquiry_only,is_active')
    .eq('company_id', settings.company_id)
    .eq('is_active', true)
    .eq('bulk_enquiry_only', false)
    .gt('price', 0)
    .order('updated_at', { ascending: false });

  const ids = (products || []).map(p => p.id);
  const [{ data: images }, { data: mappings }, { data: categories }] = await Promise.all([
    ids.length
      ? db.from('website_product_images').select('product_id,image_url,is_primary,sort_order').eq('company_id', settings.company_id).in('product_id', ids).order('sort_order')
      : Promise.resolve({ data: [] }),
    ids.length
      ? db.from('website_product_categories').select('product_id,category_id').eq('company_id', settings.company_id).in('product_id', ids)
      : Promise.resolve({ data: [] }),
    db.from('website_categories').select('id,name').eq('company_id', settings.company_id).eq('is_active', true),
  ]);

  const imageMap = {};
  for (const image of images || []) {
    if (!imageMap[image.product_id] || image.is_primary) imageMap[image.product_id] = image.image_url;
  }

  const categoryMap = new Map((categories || []).map(category => [category.id, category.name]));
  const productTypeMap = new Map();
  for (const mapping of mappings || []) {
    const name = categoryMap.get(mapping.category_id);
    if (name && !productTypeMap.has(mapping.product_id)) productTypeMap.set(mapping.product_id, name);
  }

  const items = (products || []).map(p => {
    const inStock = Number(p.stock_quantity || 0) > 0 || p.allow_backorder === true;
    const rawDescription = p.short_description || p.description || `${p.brand || ''} ${p.title}`.trim();
    const description = feedDescription(rawDescription);
    const id = p.sku || p.id;
    const primaryImage = imageMap[p.id] || '';
    return `  <item>\n    <g:id>${xml(id)}</g:id>\n    <g:title>${xml(p.title)}</g:title>\n    <g:description>${xml(description)}</g:description>\n    <g:link>${xml(absoluteUrl(`/products/${p.slug}`))}</g:link>\n    <g:image_link>${xml(primaryImage)}</g:image_link>\n    <g:availability>${inStock ? 'in_stock' : 'out_of_stock'}</g:availability>\n    <g:condition>new</g:condition>\n    <g:price>${xml(Number(p.price || 0).toFixed(2))} INR</g:price>\n    <g:brand>${xml(p.brand || settings.website_name || 'PinkBox')}</g:brand>\n    ${productTypeMap.get(p.id) ? '<g:product_type>' + xml(productTypeMap.get(p.id)) + '</g:product_type>' : ''}\n    <g:identifier_exists>no</g:identifier_exists>\n  </item>`;
  }).join('\n');

  const feed = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n  <title>${xml(settings.website_name || 'PinkBox')}</title>\n  <link>${xml(absoluteUrl('/'))}</link>\n  <description>PinkBox product feed for Google Merchant Center</description>\n${items}\n</channel>\n</rss>`;

  return new Response(feed, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=600'
    }
  });
}
