import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase-admin';
import { getShiprocketTracking } from '@/lib/shiprocket';
import { notFound, redirect } from 'next/navigation';
import { CheckCircle, Clock, Package, Truck, FileText, ExternalLink } from 'lucide-react';
import RetryOnlinePayment from '@/components/RetryOnlinePayment';
import ReorderOrderButton from '@/components/ReorderOrderButton';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const escapeLikePattern = (value) => String(value || '').replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
const steps = [
  ['pending', 'Order placed', Clock],
  ['confirmed', 'Confirmed', CheckCircle],
  ['processing', 'Processing', Package],
  ['packed', 'Packed', Package],
  ['shipped', 'Shipped', Truck],
  ['delivered', 'Delivered', CheckCircle],
];

function safeTrackingUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function dateLabel(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
}

export default async function OrderPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  const token = typeof query?.token === 'string' ? query.token.trim() : '';
  const jar = await cookies();
  const auth = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll() { return jar.getAll(); }, setAll() {} } },
  );
  const { data: { user } } = await auth.auth.getUser();
  const db = createAdminClient();
  const { data: settings } = await db
    .from('website_settings')
    .select('company_id,website_name,whatsapp_number')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  if (!settings) return notFound();

  const orderSelect = 'id,order_number,total_amount,subtotal,discount_amount,shipping_amount,tax_amount,order_status,payment_status,payment_method,tracking_token,created_at,shipping_address,shiprocket_shipment_id,shiprocket_awb_code,shiprocket_courier_name,shiprocket_status,shiprocket_tracking_data,shiprocket_synced_at,is_test';
  let order = null;

  if (user?.email) {
    const result = await db
      .from('website_orders')
      .select(orderSelect)
      .eq('id', id)
      .ilike('customer_email', escapeLikePattern(user.email))
      .eq('company_id', settings.company_id)
      .maybeSingle();
    order = result.data || null;
  }

  if (!order && token) {
    const result = await db
      .from('website_orders')
      .select(orderSelect)
      .eq('id', id)
      .eq('tracking_token', token)
      .eq('company_id', settings.company_id)
      .maybeSingle();
    order = result.data || null;
  }

  if (!order) {
    if (!user?.email) redirect(`/account/login?next=/orders/${id}`);
    return notFound();
  }

  // Refresh Shiprocket data only when a tracking reference exists and the saved
  // snapshot is older than five minutes. A failed API call never hides saved data.
  if (order.shiprocket_shipment_id && order.shiprocket_awb_code) {
    const lastSynced = order.shiprocket_synced_at ? new Date(order.shiprocket_synced_at).getTime() : 0;
    // This force-dynamic server page checks a real-time upstream tracking cache on each request.
    const stale = !Number.isFinite(lastSynced) || Date.now() - lastSynced > 5 * 60 * 1000; // eslint-disable-line react-hooks/purity -- request-time cache expiry requires the wall clock
    if (stale) {
      try {
        const tracking = await getShiprocketTracking(order.shiprocket_shipment_id);
        const update = {
          shiprocket_tracking_data: tracking,
          shiprocket_status: tracking.current_status || order.shiprocket_status,
          shiprocket_awb_code: tracking.awb_code || order.shiprocket_awb_code,
          shiprocket_courier_name: tracking.courier_name || order.shiprocket_courier_name,
          shiprocket_synced_at: new Date().toISOString(),
          shiprocket_error: null,
          updated_at: new Date().toISOString(),
        };
        const { error } = await db
          .from('website_orders')
          .update(update)
          .eq('company_id', settings.company_id)
          .eq('id', order.id);
        if (!error) order = { ...order, ...update };
      } catch (error) {
        console.error('Customer order tracking refresh failed:', error instanceof Error ? error.message : error);
      }
    }
  }

  const historyResult = await db
    .from('website_order_status_history')
    .select('status,note,created_at')
    .eq('company_id', settings.company_id)
    .eq('order_id', order.id)
    .order('created_at', { ascending: true });
  const history = historyResult.data || [];
  const active = String(order.order_status || 'pending').toLowerCase();
  const terminal = active === 'cancelled' || active === 'returned';
  const activeIndex = terminal ? -1 : Math.max(0, steps.findIndex(([value]) => value === active));
  const waNumber = String(settings.whatsapp_number || '').replace(/[^0-9]/g, '');
  const waHref = waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(`Hi, I have a question about my order ${order.order_number}.`)}`
    : null;
  const tracking = order.shiprocket_tracking_data && typeof order.shiprocket_tracking_data === 'object'
    ? order.shiprocket_tracking_data
    : null;
  const activities = Array.isArray(tracking?.activities) ? tracking.activities : [];
  const trackingUrl = safeTrackingUrl(tracking?.track_url);

  return (
    <main className="min-h-screen bg-[#fff7fa] px-5 py-10">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={user?.email ? '/account' : '/'} className="font-semibold text-[#d9295f]">
            ← {user?.email ? 'My account' : 'PinkBox'}
          </Link>
          <div className="flex flex-wrap gap-2">
            {waHref && <a href={waHref} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[#25D366] px-4 py-2 text-sm font-bold text-white">Chat on WhatsApp</a>}
            <Link href={`/orders/${order.id}/invoice${token ? `?token=${encodeURIComponent(token)}` : ''}`} className="inline-flex items-center gap-2 rounded-full bg-[#d9295f] px-4 py-2 text-sm font-bold text-white">
              <FileText size={15}/> Invoice / PDF
            </Link>
            {user?.email && order.is_test === false && active === "delivered" && <ReorderOrderButton orderId={order.id} />}
            <Link href="/" className="rounded-full border px-4 py-2 text-sm font-bold">Continue shopping</Link>
          </div>
        </div>

        <div className="mt-6 rounded-3xl bg-white p-7 shadow-sm">
          <div className="flex flex-wrap justify-between gap-5">
            <div>
              <p className="text-sm font-bold uppercase tracking-wider text-gray-400">Order</p>
              <h1 className="mt-1 text-3xl font-black">{order.order_number}</h1>
              <p className="mt-1 text-sm text-gray-500">Placed {dateLabel(order.created_at)}</p>
            </div>
            <div className="text-right">
              <span className={`rounded-full px-3 py-1 text-sm font-bold capitalize ${terminal ? 'bg-red-50 text-red-700' : 'bg-[#fff0f5] text-[#d9295f]'}`}>
                {active.replaceAll('_', ' ')}
              </span>
              <p className="mt-3 text-sm text-gray-600">Payment: <b>{String(order.payment_status || '').replaceAll('_', ' ')}</b></p>
            </div>
          </div>

          {order.payment_method === 'ONLINE' && order.payment_status !== 'paid' && active === 'pending' && order.tracking_token && (
            <RetryOnlinePayment orderId={order.id} orderNumber={order.order_number} totalAmount={order.total_amount} trackingToken={order.tracking_token} />
          )}

          <div className="mt-8 grid gap-3 md:grid-cols-6">
            {steps.map(([value, label, Icon], index) => {
              const event = history.find((item) => item.status === value);
              return (
                <div key={value} className={`rounded-2xl p-4 ${index <= activeIndex ? 'bg-[#fff0f5] text-[#d9295f]' : 'bg-gray-50 text-gray-400'}`}>
                  <Icon size={20}/>
                  <b className="mt-2 block text-sm">{label}</b>
                  {event && <small className="mt-1 block text-xs">{new Date(event.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</small>}
                </div>
              );
            })}
          </div>

          {order.shiprocket_shipment_id && (
            <section className="mt-6 rounded-2xl border border-pink-100 bg-[#fffafd] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#d9295f]">Shiprocket shipment tracking</p>
                  <h2 className="mt-1 text-xl font-black">Track your delivery</h2>
                </div>
                <span className="rounded-full bg-white px-3 py-1.5 text-sm font-bold capitalize text-[#d9295f]">
                  {tracking?.current_status || order.shiprocket_status || (order.shiprocket_awb_code ? 'AWB assigned' : 'Order received')}
                </span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border bg-white p-3">
                  <p className="text-xs text-gray-500">Courier partner</p>
                  <p className="mt-1 font-bold">{tracking?.courier_name || order.shiprocket_courier_name || 'Being assigned'}</p>
                </div>
                <div className="rounded-xl border bg-white p-3">
                  <p className="text-xs text-gray-500">Tracking / AWB number</p>
                  <p className="mt-1 break-all font-bold">{tracking?.awb_code || order.shiprocket_awb_code || 'Will appear after courier assignment'}</p>
                </div>
                {tracking?.etd && (
                  <div className="rounded-xl border bg-white p-3 sm:col-span-2">
                    <p className="text-xs text-gray-500">Estimated delivery</p>
                    <p className="mt-1 font-bold">{dateLabel(tracking.etd)}</p>
                  </div>
                )}
              </div>
              {trackingUrl && (
                <a href={trackingUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#d9295f] px-4 py-2.5 text-sm font-bold text-white">
                  Track with courier <ExternalLink size={15}/>
                </a>
              )}
              <div className="mt-5">
                <h3 className="font-bold">Shipment updates</h3>
                {activities.length ? (
                  <div className="mt-3 space-y-4">
                    {activities.slice(0, 10).map((item, index) => (
                      <div key={`${item.date || 'update'}-${index}`} className="flex gap-3">
                        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#d9295f]"/>
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-800">{item.status || item.activity || 'Shipment update'}</p>
                          {item.location && <p className="text-sm text-gray-500">{item.location}</p>}
                          {item.date && <p className="mt-0.5 text-xs text-gray-400">{dateLabel(item.date)}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-gray-500">
                    {order.shiprocket_awb_code
                      ? 'Courier scans the parcel after pickup; the latest tracking updates will appear here.'
                      : 'Your order has reached our shipping system. Courier and tracking number will appear here once assigned.'}
                  </p>
                )}
              </div>
              {order.shiprocket_synced_at && (
                <p className="mt-4 text-[11px] text-gray-400">Last updated: {dateLabel(order.shiprocket_synced_at)}</p>
              )}
            </section>
          )}

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border p-5">
              <h2 className="font-black">Delivery address</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-6 text-gray-600">
                {order.shipping_address?.name}{'\n'}
                {order.shipping_address?.phone}{'\n'}
                {order.shipping_address?.address}{'\n'}
                {order.shipping_address?.city} {order.shipping_address?.pincode}{'\n'}
                {order.shipping_address?.state}
              </p>
            </div>
            <div className="rounded-2xl border p-5">
              <h2 className="font-black">Payment summary</h2>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><b>{money(order.subtotal)}</b></div>
                <div className="flex justify-between"><span>Discount</span><b>- {money(order.discount_amount)}</b></div>
                <div className="flex justify-between"><span>Shipping</span><b>{Number(order.shipping_amount || 0) ? money(order.shipping_amount) : 'FREE'}</b></div>
                <div className="flex justify-between"><span>Tax</span><b>{money(order.tax_amount)}</b></div>
                <div className="flex justify-between border-t pt-3 text-base"><span>Total</span><b>{money(order.total_amount)}</b></div>
              </div>
            </div>
          </div>

          {history.length > 0 && (
            <div className="mt-6 rounded-2xl border p-5">
              <h2 className="font-black">Order updates</h2>
              <div className="mt-4 space-y-4">
                {history.map((item, index) => (
                  <div key={`${item.created_at}-${index}`} className="flex gap-3">
                    <div className="mt-1 h-2.5 w-2.5 rounded-full bg-[#d9295f]"/>
                    <div>
                      <b className="capitalize">{String(item.status || '').replaceAll('_', ' ')}</b>
                      {item.note && <p className="text-sm text-gray-500">{item.note}</p>}
                      <p className="text-xs text-gray-400">{dateLabel(item.created_at)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
