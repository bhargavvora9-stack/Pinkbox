import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const escapeLikePattern = (value) =>
  String(value || '').replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');

async function authClient() {
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() { return jar.getAll(); },
        setAll() {},
      },
    },
  );
}

function response(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store, max-age=0, must-revalidate',
      Vary: 'Cookie',
    },
  });
}

export async function POST(_request, { params }) {
  try {
    const { id } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(id || ''))) {
      return response({ error: 'Invalid order.' }, 400);
    }

    const auth = await authClient();
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user?.email) return response({ error: 'Please sign in to reorder.' }, 401);

    const db = createAdminClient();
    const { data: settings, error: settingsError } = await db
      .from('website_settings')
      .select('company_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();
    if (settingsError) return response({ error: 'Unable to load PinkBox store settings.' }, 500);
    if (!settings?.company_id) return response({ error: 'PinkBox store is unavailable.' }, 404);

    const { data: order, error: orderError } = await db
      .from('website_orders')
      .select('id,order_status,payment_method,payment_status,is_test')
      .eq('id', id)
      .eq('company_id', settings.company_id)
      .ilike('customer_email', escapeLikePattern(user.email))
      .maybeSingle();

    if (orderError) return response({ error: 'Unable to verify this order.' }, 500);
    if (!order || order.is_test !== false) return response({ error: 'This order is not available for repeat ordering.' }, 404);

    const status = String(order.order_status || '').trim().toLowerCase();
    const paymentMethod = String(order.payment_method || '').trim().toUpperCase();
    const paymentStatus = String(order.payment_status || '').trim().toLowerCase();
    if (status !== 'delivered') {
      return response({ error: 'You can reorder after this order has been delivered.' }, 409);
    }
    if (paymentMethod === 'ONLINE' && paymentStatus !== 'paid') {
      return response({ error: 'Only successfully paid orders can be reordered.' }, 409);
    }
    if (!['COD', 'ONLINE'].includes(paymentMethod)) {
      return response({ error: 'This order cannot be repeated from the website.' }, 409);
    }

    const { data: orderItems, error: itemsError } = await db
      .from('website_order_items')
      .select('product_id,variant_id,quantity,personalization_note')
      .eq('company_id', settings.company_id)
      .eq('order_id', order.id);
    if (itemsError) return response({ error: 'Unable to load the items from this order.' }, 500);
    if (!orderItems?.length) return response({ error: 'No reorderable items were found in this order.' }, 409);

    const productIds = [...new Set(orderItems.map((item) => item.product_id).filter(Boolean))];
    if (!productIds.length) return response({ error: 'No online product items were found in this order.' }, 409);
    const [productsResult, variantsResult, imagesResult] = await Promise.all([
      db.from('website_products')
        .select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,stock_quantity,low_stock_threshold,track_inventory,allow_backorder,is_active,bulk_enquiry_only,cod_override,online_payment_override,shipping_charge_override,requires_personalization,personalization_label')
        .eq('company_id', settings.company_id)
        .in('id', productIds),
      productIds.length
        ? db.from('website_product_variants')
            .select('id,product_id,sku,title,price,compare_at_price,stock_quantity,image_url,is_active')
            .eq('company_id', settings.company_id)
            .eq('is_active', true)
            .in('product_id', productIds)
        : Promise.resolve({ data: [], error: null }),
      db.from('website_product_images')
        .select('product_id,image_url,alt_text,is_primary,sort_order')
        .eq('company_id', settings.company_id)
        .in('product_id', productIds)
        .order('sort_order'),
    ]);

    const catalogError = productsResult.error || variantsResult.error || imagesResult.error;
    if (catalogError) {
      console.error('Reorder catalogue validation failed:', catalogError.message);
      return response({ error: 'Unable to validate current product availability.' }, 500);
    }

    const productMap = new Map((productsResult.data || []).map((product) => [product.id, product]));
    const variantMap = new Map((variantsResult.data || []).map((variant) => [variant.id, variant]));
    const imagesByProduct = new Map();
    for (const image of imagesResult.data || []) {
      const rows = imagesByProduct.get(image.product_id) || [];
      rows.push(image);
      imagesByProduct.set(image.product_id, rows);
    }

    const items = [];
    const warnings = [];
    for (const line of orderItems) {
      const product = productMap.get(line.product_id);
      if (
        !product ||
        product.is_active !== true ||
        product.bulk_enquiry_only === true ||
        !/^(MDH-|BAG-)/i.test(String(product.sku || '')) ||
        !(Number(product.price) > 0)
      ) {
        warnings.push('A product from the original order is no longer available for online purchase.');
        continue;
      }

      let variant = null;
      if (line.variant_id) {
        variant = variantMap.get(line.variant_id) || null;
        if (!variant || variant.is_active !== true || variant.product_id !== product.id) {
          warnings.push(product.title + ': the original pack option is no longer available.');
          continue;
        }
      } else if ((variantsResult.data || []).some((candidate) => candidate.product_id === product.id && candidate.is_active === true)) {
        warnings.push(product.title + ': please choose a current pack option from the product page.');
        continue;
      }

      const personalization = String(line.personalization_note || '').trim().slice(0, 60);
      if (product.requires_personalization === true && !personalization) {
        warnings.push(product.title + ': add the required personalization again from the product page.');
        continue;
      }

      const trackInventory = product.track_inventory !== false;
      const allowBackorder = product.allow_backorder === true;
      const stock = variant ? Number(variant.stock_quantity || 0) : Number(product.stock_quantity || 0);
      if (trackInventory && !allowBackorder && stock <= 0) {
        warnings.push(product.title + ': currently out of stock.');
        continue;
      }

      const requestedQuantity = Math.max(1, Math.min(100, Math.floor(Number(line.quantity) || 1)));
      const quantity = trackInventory && !allowBackorder
        ? Math.min(requestedQuantity, stock)
        : requestedQuantity;
      if (quantity < requestedQuantity) warnings.push(product.title + ': quantity was adjusted to current available stock.');

      const orderedImages = (imagesByProduct.get(product.id) || []).sort(
        (a, b) => Number(b.is_primary) - Number(a.is_primary) || Number(a.sort_order || 0) - Number(b.sort_order || 0),
      );
      const fallbackImage = String(product.sku || '').toUpperCase().startsWith('MDH-')
        ? '/catalog-products/' + String(product.sku).toLowerCase() + '.webp'
        : null;
      const imageUrl = variant?.image_url || orderedImages[0]?.image_url || fallbackImage;
      const price = Number(variant?.price) > 0 ? Number(variant.price) : Number(product.price);
      const cartId = variant ? product.id + ':' + variant.id : product.id;

      items.push({
        ...product,
        id: cartId,
        product_id: product.id,
        variant_id: variant?.id || null,
        variant_title: variant?.title || null,
        sku: variant?.sku || product.sku,
        title: variant ? product.title + ' - ' + variant.title : product.title,
        price,
        compare_at_price: Number(variant?.compare_at_price) > 0 ? Number(variant.compare_at_price) : product.compare_at_price,
        image_url: imageUrl,
        images: orderedImages,
        quantity,
        personalization: product.requires_personalization ? personalization : null,
        quantity_limit: trackInventory && !allowBackorder ? stock : null,
        allow_backorder: allowBackorder,
      });
    }

    if (!items.length) {
      return response({
        error: warnings[0] || 'None of the original products are currently available to reorder.',
        warnings,
      }, 409);
    }

    return response({ items, warnings, restored_count: items.length });
  } catch (error) {
    console.error('Account reorder POST failed:', error);
    return response({ error: 'Unable to prepare this order for repeat purchase.' }, 500);
  }
}
