import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const escapeLikePattern = (value) => String(value || '').replaceAll('\\\\', '\\\\\\\\').replaceAll('%', '\\\\%').replaceAll('_', '\\\\_');

async function getUser() {
  const jar = await cookies();
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: { getAll() { return jar.getAll(); }, setAll() {} },
  });
  const { data, error } = await auth.auth.getUser();
  if (error || !data.user?.email) return null;
  return data.user;
}

export async function POST(_request, { params }) {
  try {
    const user = await getUser();
    if (!user) return Response.json({ error: 'Please sign in to repeat an order.' }, { status: 401 });

    const { id } = await params;
    if (!UUID_RE.test(String(id || ''))) return Response.json({ error: 'Invalid order reference.' }, { status: 400 });

    const db = createAdminClient();
    const { data: settings, error: settingsError } = await db
      .from('website_settings')
      .select('company_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();
    if (settingsError || !settings?.company_id) return Response.json({ error: 'Store unavailable.' }, { status: 404 });

    const companyId = settings.company_id;
    const { data: order, error: orderError } = await db
      .from('website_orders')
      .select('id,order_number,order_status,is_test')
      .eq('company_id', companyId)
      .eq('id', id)
      .eq('is_test', false)
      .ilike('customer_email', escapeLikePattern(user.email))
      .maybeSingle();
    if (orderError || !order) return Response.json({ error: 'Order not found.' }, { status: 404 });
    if (['cancelled', 'returned', 'refunded'].includes(String(order.order_status || '').toLowerCase())) {
      return Response.json({ error: 'Cancelled or returned orders cannot be repeated.' }, { status: 409 });
    }

    const { data: lineItems, error: itemError } = await db
      .from('website_order_items')
      .select('product_id,variant_id,quantity')
      .eq('company_id', companyId)
      .eq('order_id', order.id);
    if (itemError) return Response.json({ error: 'Unable to load the original order items.' }, { status: 500 });
    if (!lineItems?.length) return Response.json({ error: 'No reusable items were found in this order.' }, { status: 409 });

    const productIds = [...new Set(lineItems.map((item) => item.product_id).filter(Boolean))];
    const variantIds = [...new Set(lineItems.map((item) => item.variant_id).filter(Boolean))];
    if (!productIds.length) return Response.json({ error: 'Products from this order are no longer available.' }, { status: 409 });

    const productSelect = 'id,sku,title,slug,short_description,description,brand,price,compare_at_price,gst_percent,stock_quantity,low_stock_threshold,track_inventory,allow_backorder,featured,is_active,cod_override,online_payment_override,shipping_charge_override,requires_personalization,personalization_label';
    const [productResult, imageResult, variantResult] = await Promise.all([
      db.from('website_products').select(productSelect).eq('company_id', companyId).eq('is_active', true).in('id', productIds),
      db.from('website_product_images').select('product_id,image_url,alt_text,sort_order,is_primary').eq('company_id', companyId).in('product_id', productIds).order('sort_order', { ascending: true }),
      variantIds.length
        ? db.from('website_product_variants').select('id,product_id,sku,title,price,compare_at_price,stock_quantity,image_url,is_active').eq('company_id', companyId).eq('is_active', true).in('id', variantIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    const queryError = productResult.error || imageResult.error || variantResult.error;
    if (queryError) {
      console.error('Repeat order product lookup failed:', queryError.message);
      return Response.json({ error: 'Unable to refresh products for this order.' }, { status: 500 });
    }

    const productMap = new Map((productResult.data || []).map((product) => [product.id, product]));
    const variantMap = new Map((variantResult.data || []).map((variant) => [variant.id, variant]));
    const imageMap = new Map();
    for (const image of imageResult.data || []) {
      const current = imageMap.get(image.product_id) || [];
      current.push(image);
      imageMap.set(image.product_id, current);
    }

    const items = [];
    const skipped = [];
    for (const oldItem of lineItems) {
      const product = productMap.get(oldItem.product_id);
      if (!product) {
        skipped.push('A product is no longer available');
        continue;
      }
      if (product.requires_personalization === true) {
        skipped.push(product.title + ' requires fresh personalization');
        continue;
      }

      const variant = oldItem.variant_id ? variantMap.get(oldItem.variant_id) : null;
      if (oldItem.variant_id && (!variant || variant.product_id !== product.id)) {
        skipped.push(product.title + ' has an unavailable pack option');
        continue;
      }

      const tracksInventory = product.track_inventory !== false;
      const allowBackorder = product.allow_backorder === true;
      const stock = Math.max(0, Math.floor(Number(variant ? variant.stock_quantity : product.stock_quantity) || 0));
      if (tracksInventory && !allowBackorder && stock < 1) {
        skipped.push(product.title + ' is out of stock');
        continue;
      }

      const requestedQuantity = Math.max(1, Math.min(100, Math.floor(Number(oldItem.quantity) || 1)));
      const quantity = tracksInventory && !allowBackorder ? Math.min(requestedQuantity, stock) : requestedQuantity;
      const images = imageMap.get(product.id) || [];
      const primaryImage = images.find((image) => image.is_primary) || images[0] || null;
      const currentPrice = Number(variant?.price) > 0 ? Number(variant.price) : Number(product.price || 0);
      const compareAtPrice = Number(variant?.compare_at_price) > 0
        ? Number(variant.compare_at_price)
        : Number(product.compare_at_price || 0);
      const variantTitle = variant?.title || null;
      const cartId = variant ? product.id + ':' + variant.id : product.id;

      items.push({
        ...product,
        id: cartId,
        product_id: product.id,
        variant_id: variant?.id || null,
        variant_title: variantTitle,
        sku: variant?.sku || product.sku,
        title: variantTitle ? product.title + ' - ' + variantTitle : product.title,
        price: currentPrice,
        compare_at_price: compareAtPrice,
        image_url: variant?.image_url || primaryImage?.image_url || null,
        images,
        quantity,
        personalization: null,
        quantity_limit: tracksInventory && !allowBackorder ? stock : null,
      });
    }

    return Response.json(
      { order_number: order.order_number, items, skipped_count: skipped.length, skipped },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate', Vary: 'Cookie' } }
    );
  } catch (error) {
    console.error('Repeat order POST failed:', error);
    return Response.json({ error: 'Unable to prepare this order for your cart.' }, { status: 500 });
  }
}
