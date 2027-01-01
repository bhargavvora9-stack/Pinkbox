import { getWebsiteAdminContext, jsonError } from '@/lib/website-admin';
import { createAdminClient } from '@/lib/supabase-admin';

const TERMINAL_INVALID = new Set(['cancelled', 'returned', 'refunded']);
const ONLINE_REVENUE_ORDER_STATUSES = new Set(['confirmed', 'processing', 'shipped', 'delivered']);
const PAID_PAYMENT_STATUSES = new Set(['paid', 'captured', 'success']);
const INDIA_OFFSET_MS = 330 * 60 * 1000;

function startOfIndiaDay() {
  const indiaNow = new Date(Date.now() + INDIA_OFFSET_MS);
  indiaNow.setUTCHours(0, 0, 0, 0);
  return new Date(indiaNow.getTime() - INDIA_OFFSET_MS);
}

function isRecognisedRevenue(order) {
  if (order.is_test) return false;

  const orderStatus = String(order.order_status || '').toLowerCase();
  const paymentStatus = String(order.payment_status || '').toLowerCase();
  const paymentMethod = String(order.payment_method || '').toUpperCase();

  // Match the store's established packets-sold rule:
  // COD is recognised on delivery; online orders require confirmed payment.
  if (paymentMethod === 'COD') return orderStatus === 'delivered';

  return paymentMethod === 'ONLINE' &&
    ONLINE_REVENUE_ORDER_STATUSES.has(orderStatus) &&
    PAID_PAYMENT_STATUSES.has(paymentStatus);
}

export async function GET(request) {
  const ctx = await getWebsiteAdminContext(request);
  if (ctx.error) return jsonError(ctx.error === 'UNAUTHENTICATED' ? 'Please login.' : 'Access denied.', ctx.error === 'UNAUTHENTICATED' ? 401 : 403);
  const { companyId } = ctx;
  // This endpoint has already passed the caller's dashboard:view check above.
  // Use the server-only client so dashboard summaries do not require broad table SELECT grants.
  const db = createAdminClient();
  const startOfToday = startOfIndiaDay();

  const [ordersRes, productsRes, customersRes, recentRes, lowStockRes, todayRes, settingsRes, b2bRes] = await Promise.all([
    db.from('website_orders').select('total_amount,order_status,payment_status,payment_method,is_test').eq('company_id', companyId).eq('is_test', false),
    db.from('website_products').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('is_active', true),
    db.from('customers').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
    db.from('website_orders').select('id,order_number,total_amount,order_status,payment_status,created_at').eq('company_id', companyId).eq('is_test', false).order('created_at', { ascending: false }).limit(8),
    db.from('website_products').select('id,title,sku,stock_quantity,low_stock_threshold').eq('company_id', companyId).eq('is_active', true).eq('track_inventory', true).eq('bulk_enquiry_only', false),
    db.from('website_orders').select('total_amount,payment_method,payment_status,order_status,created_at,is_test').eq('company_id', companyId).eq('is_test', false).gte('created_at', startOfToday.toISOString()),
    db.from('website_settings').select('website_name,whatsapp_number').eq('company_id', companyId).maybeSingle(),
    db.from('website_bulk_enquiries').select('id,status').eq('company_id', companyId),
  ]);

  const errs = [ordersRes, productsRes, customersRes, recentRes, lowStockRes, todayRes, b2bRes].map(x => x.error).filter(Boolean);
  if (errs.length) return jsonError(errs[0].message, 500);

  // Match the store's existing packets-sold rule for recognised revenue:
  // COD counts only at delivery; online orders require confirmed payment and
  // a non-pending fulfilment status. Test and terminal orders never count.
  const allOrders = ordersRes.data || [];
  const b2bLeads = b2bRes.data || [];
  const b2bQueue = Object.fromEntries(['new', 'contacted', 'qualified', 'converted', 'lost'].map(status => [status, b2bLeads.filter(lead => String(lead.status || 'new').toLowerCase() === status).length]));
  const eligible = allOrders.filter(o => !TERMINAL_INVALID.has(String(o.order_status || '').toLowerCase()));
  const recognisedRevenueOrders = eligible.filter(isRecognisedRevenue);
  const sales = recognisedRevenueOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);

  const trackedProducts = lowStockRes.data || [];
  const lowStock = trackedProducts.filter(p => Number(p.stock_quantity || 0) > 0 && Number(p.stock_quantity || 0) <= Number(p.low_stock_threshold || 0));
  const outOfStock = trackedProducts.filter(p => Number(p.stock_quantity || 0) <= 0);

  const todayOrders = (todayRes.data || []).filter(o => !TERMINAL_INVALID.has(String(o.order_status || '').toLowerCase()));
  const todayRevenueOrders = todayOrders.filter(isRecognisedRevenue);
  const today = {
    orders: todayOrders.length,
    sales: todayRevenueOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0),
    paidOrders: todayRevenueOrders.length,
    cod: todayOrders.filter(o => String(o.payment_method || '').toUpperCase() === 'COD').length,
    online: todayOrders.filter(o => String(o.payment_method || '').toUpperCase() === 'ONLINE').length,
  };

  const queueStatuses = ['pending', 'new', 'confirmed', 'processing', 'packed', 'shipped'];
  const orderQueue = Object.fromEntries(queueStatuses.map(status => [
    status,
    allOrders.filter(o => String(o.order_status || '').toLowerCase() === status).length,
  ]));

  return Response.json({
    stats: {
      sales,
      orders: eligible.length,
      products: productsRes.count || 0,
      customers: customersRes.count || 0,
      b2bLeads: b2bLeads.length,
      newB2bLeads: b2bQueue.new,
      lowStock: lowStock.length,
      outOfStock: outOfStock.length,
    },
    recentOrders: recentRes.data || [],
    lowStock,
    outOfStock,
    orderQueue,
    b2bQueue,
    today,
    websiteName: settingsRes.data?.website_name || 'PinkBox',
    whatsappNumber: settingsRes.data?.whatsapp_number || '',
  });
}
