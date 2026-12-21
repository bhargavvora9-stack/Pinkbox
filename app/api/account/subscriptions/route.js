import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_INTERVALS = [30, 45, 60, 90];
const escapeLikePattern = (value) => String(value || '').replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');

async function getUser() {
  const jar = await cookies();
  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: { getAll() { return jar.getAll(); }, setAll() {} },
  });
  const { data, error } = await auth.auth.getUser();
  if (error || !data.user?.id || !data.user?.email) return null;
  return data.user;
}

function missingReminderTable(error) {
  return error?.code === '42P01' || error?.code === 'PGRST205'
    || /website_customer_restock_reminders/i.test(error?.message || '');
}

async function getStore(db) {
  const { data, error } = await db.from('website_settings')
    .select('company_id')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();
  if (error || !data?.company_id) return null;
  return data.company_id;
}

async function getPurchasedProductIds(db, companyId, userEmail) {
  const { data: orders, error: orderError } = await db.from('website_orders')
    .select('id')
    .eq('company_id', companyId)
    .eq('is_test', false)
    .ilike('customer_email', escapeLikePattern(userEmail))
    .order('created_at', { ascending: false })
    .limit(5000);
  if (orderError) throw orderError;
  const orderIds = (orders || []).map((order) => order.id);
  if (!orderIds.length) return [];

  const { data: items, error: itemError } = await db.from('website_order_items')
    .select('product_id')
    .eq('company_id', companyId)
    .in('order_id', orderIds)
    .not('product_id', 'is', null);
  if (itemError) throw itemError;
  return [...new Set((items || []).map((item) => item.product_id).filter(Boolean))];
}

async function loadData(db, companyId, user) {
  const purchasedIds = await getPurchasedProductIds(db, companyId, user.email);
  let products = [];
  if (purchasedIds.length) {
    const { data, error } = await db.from('website_products')
      .select('id,title,sku,slug,price')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .in('id', purchasedIds)
      .order('title');
    if (error) throw error;
    products = data || [];
  }

  const { data: reminders, error: reminderError } = await db.from('website_customer_restock_reminders')
    .select('id,product_id,quantity,interval_days,status,next_reminder_at,last_sent_at,created_at')
    .eq('company_id', companyId)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (reminderError) {
    if (missingReminderTable(reminderError)) {
      return { products, reminders: [], available: false, schema_required: true };
    }
    throw reminderError;
  }

  const reminderProductIds = [...new Set((reminders || []).map((item) => item.product_id).filter(Boolean))];
  let allNames = new Map(products.map((product) => [product.id, product.title]));
  if (reminderProductIds.length) {
    const missingIds = reminderProductIds.filter((id) => !allNames.has(id));
    if (missingIds.length) {
      const { data: names, error: nameError } = await db.from('website_products')
        .select('id,title')
        .eq('company_id', companyId)
        .in('id', missingIds);
      if (nameError) throw nameError;
      for (const product of names || []) allNames.set(product.id, product.title);
    }
  }

  return {
    products,
    reminders: (reminders || []).map((item) => ({ ...item, product_name: allNames.get(item.product_id) || 'PinkBox product' })),
    available: true,
    schema_required: false,
  };
}

export async function GET() {
  try {
    const user = await getUser();
    if (!user) return Response.json({ error: 'Unauthorized.' }, { status: 401 });
    const db = createAdminClient();
    const companyId = await getStore(db);
    if (!companyId) return Response.json({ error: 'Store unavailable.' }, { status: 404 });
    const data = await loadData(db, companyId, user);
    return Response.json(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate', Vary: 'Cookie' } });
  } catch (error) {
    console.error('Account restock reminders GET failed:', error);
    return Response.json({ error: 'Unable to load restock reminders.' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = await getUser();
    if (!user) return Response.json({ error: 'Please sign in first.' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const productId = String(body.product_id || '');
    const intervalDays = Number(body.interval_days);
    const quantity = Number(body.quantity || 1);
    if (!UUID_RE.test(productId)) return Response.json({ error: 'Select a valid product.' }, { status: 400 });
    if (!ALLOWED_INTERVALS.includes(intervalDays)) return Response.json({ error: 'Choose a supported reminder frequency.' }, { status: 400 });
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) return Response.json({ error: 'Quantity must be between 1 and 100.' }, { status: 400 });
    if (body.consent !== true) return Response.json({ error: 'Please confirm email reminder consent.' }, { status: 400 });

    const db = createAdminClient();
    const companyId = await getStore(db);
    if (!companyId) return Response.json({ error: 'Store unavailable.' }, { status: 404 });

    const purchasedIds = await getPurchasedProductIds(db, companyId, user.email);
    if (!purchasedIds.includes(productId)) return Response.json({ error: 'A reminder can only be set for a product in your purchase history.' }, { status: 403 });

    const { data: product, error: productError } = await db.from('website_products')
      .select('id,title')
      .eq('company_id', companyId)
      .eq('id', productId)
      .eq('is_active', true)
      .maybeSingle();
    if (productError || !product) return Response.json({ error: 'This product is no longer available for reminders.' }, { status: 404 });

    const now = new Date();
    const nextReminder = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000).toISOString();
    const { data: reminder, error: saveError } = await db.from('website_customer_restock_reminders')
      .upsert({
        company_id: companyId,
        user_id: user.id,
        customer_email: user.email.trim().toLowerCase(),
        product_id: productId,
        quantity,
        interval_days: intervalDays,
        status: 'active',
        next_reminder_at: nextReminder,
        last_error: null,
        updated_at: now.toISOString(),
      }, { onConflict: 'company_id,user_id,product_id' })
      .select('id,product_id,quantity,interval_days,status,next_reminder_at,last_sent_at,created_at')
      .single();

    if (saveError) {
      if (missingReminderTable(saveError)) return Response.json({ error: 'Restock reminders are waiting for the P3 database migration.' }, { status: 503 });
      console.error('Restock reminder save failed:', saveError);
      return Response.json({ error: 'Unable to save the reminder.' }, { status: 500 });
    }
    return Response.json({ reminder: { ...reminder, product_name: product.title }, message: 'Your restock reminder is active. We will email you on the selected schedule.' }, { status: 201 });
  } catch (error) {
    console.error('Account restock reminder POST failed:', error);
    return Response.json({ error: 'Unable to save this restock reminder.' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const user = await getUser();
    if (!user) return Response.json({ error: 'Please sign in first.' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || '');
    const status = String(body.status || '');
    if (!UUID_RE.test(id) || !['active', 'paused', 'cancelled'].includes(status)) {
      return Response.json({ error: 'Invalid reminder update.' }, { status: 400 });
    }

    const db = createAdminClient();
    const companyId = await getStore(db);
    if (!companyId) return Response.json({ error: 'Store unavailable.' }, { status: 404 });
    const update = { status, updated_at: new Date().toISOString() };
    if (status === 'active') {
      const { data: current, error: currentError } = await db.from('website_customer_restock_reminders')
        .select('interval_days')
        .eq('id', id)
        .eq('company_id', companyId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (currentError) {
        if (missingReminderTable(currentError)) return Response.json({ error: 'Restock reminders are waiting for the P3 database migration.' }, { status: 503 });
        return Response.json({ error: 'Unable to load the reminder.' }, { status: 500 });
      }
      if (!current) return Response.json({ error: 'Reminder not found.' }, { status: 404 });
      update.next_reminder_at = new Date(Date.now() + Number(current.interval_days) * 24 * 60 * 60 * 1000).toISOString();
      update.last_error = null;
    }

    const { data, error } = await db.from('website_customer_restock_reminders')
      .update(update)
      .eq('id', id)
      .eq('company_id', companyId)
      .eq('user_id', user.id)
      .select('id,status,next_reminder_at')
      .maybeSingle();
    if (error) {
      if (missingReminderTable(error)) return Response.json({ error: 'Restock reminders are waiting for the P3 database migration.' }, { status: 503 });
      return Response.json({ error: 'Unable to update the reminder.' }, { status: 500 });
    }
    if (!data) return Response.json({ error: 'Reminder not found.' }, { status: 404 });
    return Response.json({ reminder: data, message: status === 'cancelled' ? 'Restock reminder cancelled.' : status === 'paused' ? 'Restock reminder paused.' : 'Restock reminder resumed.' });
  } catch (error) {
    console.error('Account restock reminder PATCH failed:', error);
    return Response.json({ error: 'Unable to update this restock reminder.' }, { status: 500 });
  }
}
