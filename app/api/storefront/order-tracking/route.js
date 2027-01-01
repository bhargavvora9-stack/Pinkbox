import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Per-instance throttle is a supplementary guard. The order number + matching
// registered phone are both required, and the response deliberately excludes
// addresses, email, tracking tokens and other customer-identifying details.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const attempts = new Map();

function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return '';
}

function safeTrackingUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function tooManyAttempts(request) {
  const forwarded = request.headers.get('x-vercel-forwarded-for')
    || request.headers.get('x-forwarded-for')
    || 'unknown';
  const key = forwarded.split(',')[0].trim().slice(0, 100) || 'unknown';
  const now = Date.now();
  const current = attempts.get(key);
  if (!current || now - current.startedAt > WINDOW_MS) {
    attempts.set(key, { startedAt: now, count: 1 });
    return false;
  }
  current.count += 1;
  attempts.set(key, current);
  return current.count > MAX_ATTEMPTS;
}

export async function POST(request) {
  try {
    if (tooManyAttempts(request)) {
      return Response.json(
        { error: 'Too many attempts. Please try again in a few minutes.' },
        { status: 429, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    const body = await request.json().catch(() => null);
    const orderNumber = String(body?.order_number || '').trim().toUpperCase();
    const phone = normalizePhone(body?.phone);
    if (!/^[A-Z0-9_-]{3,40}$/.test(orderNumber) || !phone) {
      return Response.json({ error: 'Enter a valid order number and the 10-digit mobile number used at checkout.' }, { status: 400 });
    }

    const db = createAdminClient();
    const { data: settings, error: settingsError } = await db
      .from('website_settings')
      .select('company_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();
    if (settingsError || !settings?.company_id) {
      return Response.json({ error: 'Order tracking is temporarily unavailable.' }, { status: 503 });
    }

    const { data: order, error: orderError } = await db
      .from('website_orders')
      .select('id,order_number,customer_phone,order_status,payment_status,created_at,shiprocket_awb_code,shiprocket_courier_name,shiprocket_status,shiprocket_tracking_data,shiprocket_synced_at')
      .eq('company_id', settings.company_id)
      .eq('order_number', orderNumber)
      .maybeSingle();
    if (orderError) {
      return Response.json({ error: 'Order tracking is temporarily unavailable.' }, { status: 503 });
    }

    // Use the same response for an unknown order and a phone mismatch.
    if (!order || normalizePhone(order.customer_phone) !== phone) {
      return Response.json({ error: 'We could not find an order matching those details. Check the order number and registered mobile number.' }, {
        status: 404,
        headers: { 'Cache-Control': 'private, no-store, max-age=0' },
      });
    }

    const { data: history } = await db
      .from('website_order_status_history')
      .select('status,created_at')
      .eq('company_id', settings.company_id)
      .eq('order_id', order.id)
      .order('created_at', { ascending: true });

    const tracking = order.shiprocket_tracking_data && typeof order.shiprocket_tracking_data === 'object'
      ? order.shiprocket_tracking_data
      : {};
    return Response.json({
      order: {
        order_number: order.order_number,
        order_status: order.order_status || 'pending',
        payment_status: order.payment_status || 'pending',
        created_at: order.created_at,
        courier_name: order.shiprocket_courier_name || tracking.courier_name || null,
        awb_code: order.shiprocket_awb_code || tracking.awb_code || null,
        shipment_status: order.shiprocket_status || tracking.current_status || null,
        estimated_delivery: tracking.etd || null,
        tracking_url: safeTrackingUrl(tracking.track_url),
        updated_at: order.shiprocket_synced_at || null,
        history: (history || []).map((event) => ({
          status: String(event.status || '').slice(0, 40),
          created_at: event.created_at,
        })),
      },
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' },
    });
  } catch (error) {
    console.error('Guest order tracking failed:', error instanceof Error ? error.message : error);
    return Response.json({ error: 'Unable to check this order right now. Please try again.' }, { status: 500 });
  }
}
