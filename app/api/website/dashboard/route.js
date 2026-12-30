import { getWebsiteAdminContext, jsonError } from '@/lib/website-admin';
import { createAdminClient } from '@/lib/supabase-admin';

const TERMINAL_INVALID = new Set(['cancelled', 'returned', 'refunded']);
const INDIA_OFFSET_MS = 330 * 60 * 1000;

function startOfIndiaDay() {
  const indiaNow = new Date(Date.now() + INDIA_OFFSET_MS);
  indiaNow.setUTCHours(0, 0, 0, 0);
  return new Date(indiaNow.getTime() - INDIA_OFFSET_MS);
}

export async function GET(request) {
  const ctx = await getWebsiteAdminContext(request);
  if (ctx.error) return jsonError(ctx.error === 'UNAUTHENTICATED' ? 'Please login.' : 'Access denied.', ctx.error === 'UNAUTHENTICATED' ? 401 : 403);
  const { companyId } = ctx;
  // This endpoint has already passed the caller's dashboard:view check above.
  // Use the server-only client so dashboard summaries do not require broad table SELECT grants.
  const db = createAdminClient();
  const startOfToday = startOfIndiaDay();

  const [ordersRes, productsRes, customersRes, recentRes, lowStockRes, todayRes, collectionEventsRes, settingsRes, b2bRes] = await Promise.all([
    db.from('website_orders').select('total_amount,order_status,payment_method,payment_status,is_test').eq('company_id', companyId),
    db.from('website_products').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('is_active', true),
    db.from('customers').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
    db.from('website_orders').select('id,order_number,total_amount,order_status,payment_method,payment_status,is_test,created_at').eq('company_id', companyId).or('is_test.eq.false,is_test.is.null').order('created_at', { ascending: false }).limit(8),
    db.from('website_products').select('id,title,sku,stock_quantity,low_stock_threshold').eq('company_id', companyId).eq('is_active', true).eq('track_inventory', true),
    db.from('website_orders').select('total_amount,payment_method,payment_status,order_status,is_test,created_at').eq('company_id', companyId).gte('created_at', startOfToday.toISOString()),
    // Cash collection is audited at the time staff confirm receipt, even for older orders.
    db.from('website_audit_logs').select('entity_id').eq('company_id', companyId).eq('entity_type', 'website_order').eq('action', 'order.payment_collected').gte('created_at', startOfToday.toISOString()),
    db.from('website_settings').select('website_name,whatsapp_number').eq('company_id', companyId).maybeSingle(),
    db.from('website_bulk_enquiries').select('id,status').eq('company_id', companyId),
  ]);

  const errs = [ordersRes, productsRes, customersRes, recentRes, lowStockRes, todayRes, collectionEventsRes, b2bRes].map(x => x.error).filter(Boolean);
  if (errs.length) return jsonError(errs[0].message, 500);

  const allOrders = ordersRes.data || [];
  const realOrders = allOrders.filter(order => order.is_test !== true);
  const b2bLeads = b2bRes.data || [];
  const b2bQueue = Object.fromEntries(['new', 'contacted', 'qualified', 'converted', 'lost'].map(status => [status, b2bLeads.filter(lead => String(lead.status || 'new').toLowerCase() === status).length]));
  const eligible = realOrders.filter(o => !TERMINAL_INVALID.has(String(o.order_status || '').toLowerCase()));
  const collectedOrders = eligible.filter(order => String(order.payment_status || '').toLowerCase() === 'paid');
  const pendingCollectionOrders = eligible.filter(order => String(order.payment_status || '').toLowerCase() !== 'paid');
  const grossOrderValue = eligible.reduce((s, o) => s + Number(o.total_amount || 0), 0);
  const sales = collectedOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
  const outstandingSales = pendingCollectionOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);

  const trackedProducts = lowStockRes.data || [];
  const lowStock = trackedProducts.filter(p => Number(p.stock_quantity || 0) > 0 && Number(p.stock_quantity || 0) <= Number(p.low_stock_threshold || 0));
  const outOfStock = trackedProducts.filter(p => Number(p.stock_quantity || 0) <= 0);

  const todayOrders = (todayRes.data || []).filter(o => o.is_test !== true && !TERMINAL_INVALID.has(String(o.order_status || '').toLowerCase()));
  const todayCollectedOrders = todayOrders.filter(order => String(order.payment_status || '').toLowerCase() === 'paid');

  const collectionOrderIds = [...new Set((collectionEventsRes.data || []).map(event => event.entity_id).filter(Boolean))];
  let olderCodCollectedOrders = [];
  if (collectionOrderIds.length) {
    const { data: collectionOrders, error: collectionOrdersError } = await db
      .from('website_orders')
      .select('id,total_amount,payment_method,payment_status,order_status,is_test,created_at')
      .eq('company_id', companyId)
      .in('id', collectionOrderIds);
    if (collectionOrdersError) return jsonError(collectionOrdersError.message, 500);
    olderCodCollectedOrders = (collectionOrders || []).filter(order =>
      order.is_test !== true &&
      String(order.payment_method || '').toUpperCase() === 'COD' &&
      String(order.payment_status || '').toLowerCase() === 'paid' &&
      new Date(order.created_at).getTime() < startOfToday.getTime() &&
      !TERMINAL_INVALID.has(String(order.order_status || '').toLowerCase())
    );
  }
  const todayPendingCollectionOrders = todayOrders.filter(order => String(order.payment_status || '').toLowerCase() !== 'paid');
  const today = {
    orders: todayOrders.length,
    sales: [...todayCollectedOrders, ...olderCodCollectedOrders].reduce((s, o) => s + Number(o.total_amount || 0), 0),
    grossOrderValue: todayOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0),
    outstandingSales: todayPendingCollectionOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0),
    pendingPaymentOrders: todayPendingCollectionOrders.length,
    cod: todayOrders.filter(o => String(o.payment_method || '').toUpperCase() === 'COD').length,
    online: todayOrders.filter(o => String(o.payment_method || '').toUpperCase() === 'ONLINE').length,
  };

  const queueStatuses = ['pending', 'new', 'confirmed', 'processing', 'packed', 'shipped'];
  const orderQueue = Object.fromEntries(queueStatuses.map(status => [
    status,
    eligible.filter(o => String(o.order_status || '').toLowerCase() === status).length,
  ]));

  return Response.json({
    stats: {
      sales,
      grossOrderValue,
      outstandingSales,
      pendingPaymentOrders: pendingCollectionOrders.length,
      testOrdersExcluded: allOrders.filter(order => order.is_test === true).length,
      orders: eligible.length,
      products: productsRes.count || 0,
      customers: customersRes.count || 0,
      b2bLeads: b2bLeads.length,
      newB2bLeads: b2bQueue.new,
      lowStock: lowStock.length,
      outOfStock: outOfStock.length,
    },
    recentOrders: (recentRes.data || []).filter(order => order.is_test !== true),
    lowStock,
    outOfStock,
    orderQueue,
    b2bQueue,
    today,
    websiteName: settingsRes.data?.website_name || 'PinkBox',
    whatsappNumber: settingsRes.data?.whatsapp_number || '',
  });
}
