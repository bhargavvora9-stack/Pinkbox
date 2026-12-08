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
  // The dashboard endpoint has already enforced the dashboard.view permission.
  // Use a server-only client for company-scoped summary reads so dashboard-only
  // staff do not need broad SELECT permissions on the underlying modules.
  const dashboardDb = createAdminClient();
  const startOfToday = startOfIndiaDay();
  const testFlagProbe = await dashboardDb.from('website_orders').select('is_test').eq('company_id', companyId).limit(1);
  const testFlagAvailable = !testFlagProbe.error;
  const missingTestFlag = testFlagProbe.error && (
    testFlagProbe.error.code === '42703'
    || testFlagProbe.error.code === 'PGRST204'
    || /is_test.*(does not exist|schema cache)|column .*is_test/i.test(testFlagProbe.error.message || '')
  );
  if (testFlagProbe.error && !missingTestFlag) return jsonError(testFlagProbe.error.message, 500);

  const realOrders = (columns) => {
    let query = dashboardDb.from('website_orders').select(columns).eq('company_id', companyId);
    if (testFlagAvailable) query = query.eq('is_test', false);
    return query;
  };
  const testOrdersQuery = testFlagAvailable
    ? dashboardDb.from('website_orders').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('is_test', true)
    : Promise.resolve({ count: 0, error: null });

  const [ordersRes, productsRes, customersRes, recentRes, lowStockRes, todayRes, settingsRes, b2bRes, subscribersRes, blogPostsRes, bannersRes, discountsRes, testOrdersRes] = await Promise.all([
    realOrders('total_amount,order_status'),
    dashboardDb.from('website_products').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('is_active', true),
    dashboardDb.from('customers').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
    realOrders('id,order_number,total_amount,order_status,payment_status,created_at').order('created_at', { ascending: false }).limit(8),
    dashboardDb.from('website_products').select('id,title,sku,stock_quantity,low_stock_threshold').eq('company_id', companyId).eq('is_active', true).eq('track_inventory', true),
    realOrders('total_amount,payment_method,order_status,created_at').gte('created_at', startOfToday.toISOString()),
    dashboardDb.from('website_settings').select('website_name,whatsapp_number').eq('company_id', companyId).maybeSingle(),
    dashboardDb.from('website_bulk_enquiries').select('id,name,phone,company_name,city,lead_type,organisation_type,status,created_at').eq('company_id', companyId).order('created_at', { ascending: false }).limit(5),
    dashboardDb.from('website_newsletter_subscribers').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
    dashboardDb.from('website_blog_posts').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
    dashboardDb.from('website_banners').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
    dashboardDb.from('website_discounts').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
    testOrdersQuery,
  ]);

  const errs = [ordersRes, productsRes, customersRes, recentRes, lowStockRes, todayRes, b2bRes, subscribersRes, blogPostsRes, bannersRes, discountsRes, testOrdersRes].map(x => x.error).filter(Boolean);
  if (errs.length) return jsonError(errs[0].message, 500);

  const allOrders = ordersRes.data || [];
  const b2bLeads = b2bRes.data || [];
  const b2bQueue = Object.fromEntries(['new', 'contacted', 'qualified', 'converted', 'lost'].map(status => [status, b2bLeads.filter(lead => String(lead.status || 'new').toLowerCase() === status).length]));
  const eligible = allOrders.filter(o => !TERMINAL_INVALID.has(String(o.order_status || '').toLowerCase()));
  const sales = eligible.reduce((s, o) => s + Number(o.total_amount || 0), 0);

  const trackedProducts = lowStockRes.data || [];
  const lowStock = trackedProducts.filter(p => Number(p.stock_quantity || 0) > 0 && Number(p.stock_quantity || 0) <= Number(p.low_stock_threshold || 0));
  const outOfStock = trackedProducts.filter(p => Number(p.stock_quantity || 0) <= 0);

  const todayOrders = (todayRes.data || []).filter(o => !TERMINAL_INVALID.has(String(o.order_status || '').toLowerCase()));
  const today = {
    orders: todayOrders.length,
    sales: todayOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0),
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
      testOrders: testFlagAvailable ? (testOrdersRes.count || 0) : null,
      products: productsRes.count || 0,
      customers: customersRes.count || 0,
      b2bLeads: b2bLeads.length,
      newB2bLeads: b2bQueue.new,
      lowStock: lowStock.length,
      outOfStock: outOfStock.length,
    },
    counts: {
      leads: b2bLeads.length,
      subscribers: subscribersRes.count || 0,
      blog_posts: blogPostsRes.count || 0,
      banners: bannersRes.count || 0,
      coupons: discountsRes.count || 0,
    },
    latestLeads: b2bLeads.slice(0, 5),
    recentOrders: recentRes.data || [],
    lowStock,
    outOfStock,
    orderQueue,
    b2bQueue,
    today,
    websiteName: settingsRes.data?.website_name || 'PinkBox',
    whatsappNumber: settingsRes.data?.whatsapp_number || '',
    testOrderSeparationAvailable: testFlagAvailable,
  });
}
