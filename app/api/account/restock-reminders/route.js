import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ALLOWED_INTERVALS = [30, 45, 60, 90];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const escapeLikePattern = (value) =>
  String(value || '').replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');

async function getContext() {
  const jar = await cookies();
  const auth = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return jar.getAll(); }, setAll() {} } }
  );

  const { data: { user }, error: authError } = await auth.auth.getUser();
  if (authError || !user?.id || !user?.email) {
    return { response: Response.json({ error: 'Please sign in to manage reminders.' }, { status: 401 }) };
  }

  const db = createAdminClient();
  const { data: settings, error: settingsError } = await db
    .from('website_settings')
    .select('company_id')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  if (settingsError) {
    return { response: Response.json({ error: 'Unable to load store configuration.' }, { status: 500 }) };
  }
  if (!settings?.company_id) {
    return { response: Response.json({ error: 'PinkBox is temporarily unavailable.' }, { status: 404 }) };
  }

  return { user, db, companyId: settings.company_id };
}

export async function GET() {
  try {
    const context = await getContext();
    if (context.response) return context.response;
    const { user, db, companyId } = context;

    const [remindersResult, ordersResult] = await Promise.all([
      db.from('website_customer_restock_reminders')
        .select('id,product_id,quantity,interval_days,status,next_reminder_at,last_sent_at,created_at')
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .in('status', ['active', 'paused'])
        .order('created_at', { ascending: false }),
      db.from('website_orders')
        .select('id,created_at')
        .eq('company_id', companyId)
        .ilike('customer_email', escapeLikePattern(user.email))
        .eq('order_status', 'delivered')
        .eq('is_test', false)
        .in('payment_method', ['COD', 'ONLINE'])
        .or('payment_method.eq.COD,payment_status.eq.paid')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (remindersResult.error || ordersResult.error) {
      console.error('Restock reminder account query failed:', remindersResult.error || ordersResult.error);
      return Response.json({ error: 'Unable to load your reminders.' }, { status: 500 });
    }

    const orders = ordersResult.data || [];
    const orderIds = orders.map((order) => order.id);
    const orderDateById = new Map(orders.map((order) => [order.id, order.created_at]));
    let orderItems = [];

    if (orderIds.length) {
      const { data, error } = await db.from('website_order_items')
        .select('order_id,product_id,product_name,quantity')
        .in('order_id', orderIds)
        .not('product_id', 'is', null);
      if (error) {
        console.error('Restock reminder order items query failed:', error);
        return Response.json({ error: 'Unable to load eligible products.' }, { status: 500 });
      }
      orderItems = data || [];
    }

    const reminders = remindersResult.data || [];
    const productIds = [...new Set([
      ...orderItems.map((item) => item.product_id),
      ...reminders.map((item) => item.product_id),
    ].filter(Boolean))];

    let products = [];
    if (productIds.length) {
      const { data, error } = await db.from('website_products')
        .select('id,title,slug,price,stock_quantity,is_active,bulk_enquiry_only')
        .eq('company_id', companyId)
        .in('id', productIds);
      if (error) {
        console.error('Restock reminder products query failed:', error);
        return Response.json({ error: 'Unable to load product details.' }, { status: 500 });
      }
      products = data || [];
    }

    const productById = new Map(products.map((product) => [product.id, product]));
    const latestItemByProduct = new Map();

    for (const item of orderItems) {
      const current = latestItemByProduct.get(item.product_id);
      const purchaseDate = new Date(orderDateById.get(item.order_id) || 0).getTime();
      if (!current || purchaseDate > current.purchaseDate) {
        latestItemByProduct.set(item.product_id, { ...item, purchaseDate });
      }
    }

    const activeOrPausedProductIds = new Set(reminders.map((item) => item.product_id));
    const eligibleProducts = [...latestItemByProduct.values()]
      .map((item) => {
        const product = productById.get(item.product_id);
        if (!product || !product.is_active || product.bulk_enquiry_only || Number(product.price || 0) <= 0) return null;
        return {
          id: product.id,
          title: product.title || item.product_name || 'PinkBox product',
          slug: product.slug,
          price: Number(product.price || 0),
          stock_quantity: Number(product.stock_quantity || 0),
          last_quantity: Math.max(1, Math.min(100, Math.round(Number(item.quantity) || 1))),
          last_purchased_at: orderDateById.get(item.order_id) || null,
        };
      })
      .filter((product) => product && !activeOrPausedProductIds.has(product.id));

    const reminderList = reminders.map((reminder) => {
      const product = productById.get(reminder.product_id);
      return {
        ...reminder,
        product_title: product?.title || 'PinkBox product',
        product_slug: product?.slug || null,
      };
    });

    return Response.json(
      { reminders: reminderList, eligible_products: eligibleProducts, reminders_enabled: process.env.RESTOCK_REMINDERS_ENABLED === 'true' },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate', Vary: 'Cookie' } }
    );
  } catch (error) {
    console.error('Restock reminder GET failed:', error);
    return Response.json({ error: 'Unable to load your reminders.' }, { status: 500 });
  }
}

export async function POST(request) {
  // Preview deployments use the production database but must remain read-only.
  if (process.env.VERCEL_ENV !== 'production') {
    return Response.json({ error: 'Reminder changes are disabled in Preview. Use the live PinkBox store.' }, { status: 403 });
  }
  if (process.env.RESTOCK_REMINDERS_ENABLED !== 'true') {
    return Response.json({ error: 'PinkBox restock reminder emails are not enabled yet.' }, { status: 503 });
  }

  try {
    const context = await getContext();
    if (context.response) return context.response;
    const { user, db, companyId } = context;
    const body = await request.json().catch(() => ({}));
    const productId = String(body.product_id || '').trim();
    const intervalDays = Number(body.interval_days);
    const quantity = Number(body.quantity);

    if (!UUID_PATTERN.test(productId)) {
      return Response.json({ error: 'Choose a valid product.' }, { status: 400 });
    }
    if (!ALLOWED_INTERVALS.includes(intervalDays)) {
      return Response.json({ error: 'Choose a reminder interval of 30, 45, 60 or 90 days.' }, { status: 400 });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      return Response.json({ error: 'Quantity must be between 1 and 100.' }, { status: 400 });
    }

    const { data: product, error: productError } = await db.from('website_products')
      .select('id')
      .eq('company_id', companyId)
      .eq('id', productId)
      .eq('is_active', true)
      .eq('bulk_enquiry_only', false)
      .gt('price', 0)
      .maybeSingle();

    if (productError) {
      console.error('Restock reminder product validation failed:', productError);
      return Response.json({ error: 'Unable to validate this product.' }, { status: 500 });
    }
    if (!product) return Response.json({ error: 'This product is not currently available for reminders.' }, { status: 404 });

    const { data: orders, error: ordersError } = await db.from('website_orders')
      .select('id')
      .eq('company_id', companyId)
      .ilike('customer_email', escapeLikePattern(user.email))
      .eq('order_status', 'delivered')
      .eq('is_test', false)
      .in('payment_method', ['COD', 'ONLINE'])
      .or('payment_method.eq.COD,payment_status.eq.paid')
      .limit(100);

    if (ordersError) {
      console.error('Restock reminder purchase check failed:', ordersError);
      return Response.json({ error: 'Unable to verify your purchase history.' }, { status: 500 });
    }

    const orderIds = (orders || []).map((order) => order.id);
    if (!orderIds.length) {
      return Response.json({ error: 'A delivered PinkBox order is required to set a restock reminder.' }, { status: 403 });
    }

    const { data: purchasedItem, error: itemError } = await db.from('website_order_items')
      .select('id')
      .eq('product_id', productId)
      .in('order_id', orderIds)
      .limit(1)
      .maybeSingle();

    if (itemError) {
      console.error('Restock reminder item check failed:', itemError);
      return Response.json({ error: 'Unable to verify this product in your order history.' }, { status: 500 });
    }
    if (!purchasedItem) {
      return Response.json({ error: 'Reminders can only be set for products in your delivered orders.' }, { status: 403 });
    }

    const now = new Date();
    const nextReminderAt = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000).toISOString();
    const { data: reminder, error } = await db.from('website_customer_restock_reminders')
      .upsert({
        company_id: companyId,
        user_id: user.id,
        customer_email: user.email,
        product_id: productId,
        quantity,
        interval_days: intervalDays,
        status: 'active',
        next_reminder_at: nextReminderAt,
        last_sent_at: null,
        last_error: null,
        updated_at: now.toISOString(),
      }, { onConflict: 'company_id,user_id,product_id' })
      .select('id,product_id,quantity,interval_days,status,next_reminder_at')
      .single();

    if (error) {
      console.error('Restock reminder save failed:', error);
      return Response.json({ error: 'Unable to save your reminder right now.' }, { status: 500 });
    }

    return Response.json({ ok: true, reminder });
  } catch (error) {
    console.error('Restock reminder POST failed:', error);
    return Response.json({ error: 'Unable to save your reminder.' }, { status: 500 });
  }
}
