import { createAdminClient } from '@/lib/supabase-admin';
import { getWebsiteAdminContext, jsonError } from '@/lib/website-admin';

export const dynamic = 'force-dynamic';

const SHIPROCKET_BASE = 'https://apiv2.shiprocket.in/v1/external';
const DEFAULT_PACKAGE = { weight: 0.48, length: 20, breadth: 15, height: 8 };

async function shiprocketRequest(path, token, options = {}) {
  const response = await fetch(`${SHIPROCKET_BASE}${path}`, {
    ...options,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result?.message || result?.error || result?.errors;
    throw new Error(typeof message === 'string' ? message.slice(0, 500) : 'Shiprocket request failed. Check the API user and account settings.');
  }
  return result;
}

async function getShiprocketToken() {
  const email = String(process.env.SHIPROCKET_EMAIL || '').trim();
  const password = String(process.env.SHIPROCKET_PASSWORD || '');
  if (!email || !password) throw new Error('Shiprocket API credentials are missing from Vercel Production environment variables.');

  const response = await fetch(`${SHIPROCKET_BASE}/auth/login`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result?.token) {
    const reason = result?.message || result?.error || 'Shiprocket authentication failed.';
    throw new Error(String(reason).slice(0, 500));
  }
  return result.token;
}

function digits(value) {
  return String(value || '').replace(/\D/g, '');
}

function splitName(value) {
  const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
  return { first: parts.shift() || '', last: parts.join(' ') };
}

function orderDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return new Date().toISOString().slice(0, 16).replace('T', ' ');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date);
  const pick = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}`;
}

export async function POST(request) {
  const context = await getWebsiteAdminContext(request, { resource: 'orders', action: 'update' });
  if (context.error) {
    return jsonError(
      context.error === 'UNAUTHENTICATED' ? 'Please login.' : 'Access denied.',
      context.error === 'UNAUTHENTICATED' ? 401 : 403,
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || body.action !== 'create' || !body.order_id) return jsonError('A valid order id and create action are required.');

  try {
    const db = createAdminClient();
    const { data: order, error: orderError } = await db
      .from('website_orders')
      .select('id,company_id,order_number,customer_name,customer_phone,customer_email,shipping_address,subtotal,discount_amount,shipping_amount,cod_fee,total_amount,payment_method,payment_status,order_status,created_at,is_test,shiprocket_order_id,shiprocket_shipment_id')
      .eq('company_id', context.companyId)
      .eq('id', String(body.order_id))
      .maybeSingle();

    if (orderError || !order) return jsonError('Order not found.', 404);
    if (order.is_test) return jsonError('Test orders cannot be sent to Shiprocket.', 409);
    if (order.shiprocket_order_id) {
      return Response.json({
        ok: true,
        already_created: true,
        shiprocket_order_id: order.shiprocket_order_id,
        shiprocket_shipment_id: order.shiprocket_shipment_id,
      });
    }
    if (['cancelled', 'returned', 'delivered', 'shipped'].includes(String(order.order_status || '').toLowerCase())) {
      return jsonError('This order is already closed or shipped and cannot be newly sent to Shiprocket.', 409);
    }
    const isCod = String(order.payment_method || '').toUpperCase() === 'COD';
    if (!isCod && String(order.payment_status || '').toLowerCase() !== 'paid') {
      return jsonError('Prepaid orders can be sent to Shiprocket only after payment is confirmed.', 409);
    }

    const address = order.shipping_address && typeof order.shipping_address === 'object' ? order.shipping_address : {};
    const customerEmail = String(order.customer_email || address.email || '').trim();
    if (!customerEmail) return jsonError('Customer email is required by Shiprocket. Add the customer email to this order before creating the shipment.', 400);
    const pincode = digits(address.pincode);
    const phone = digits(order.customer_phone || address.phone);
    const { first, last } = splitName(order.customer_name || address.name);
    if (!first || !phone || phone.length < 10 || !/^\d{6}$/.test(pincode) || !address.address || !address.city || !address.state) {
      return jsonError('The order must have a customer name, 10-digit phone, complete address, city, state and 6-digit PIN code.', 400);
    }

    const { data: items, error: itemsError } = await db
      .from('website_order_items')
      .select('product_name,sku,quantity,unit_price,personalization_note')
      .eq('company_id', context.companyId)
      .eq('order_id', order.id)
      .order('id');
    if (itemsError || !items?.length) return jsonError('Order items could not be loaded.', 500);

    const token = await getShiprocketToken();
    const pickupResult = await shiprocketRequest('/settings/company/pickup', token);
    const pickups = Array.isArray(pickupResult?.data?.shipping_address) ? pickupResult.data.shipping_address : [];
    if (!pickups.length) return jsonError('No pickup address is configured in Shiprocket. Add your pickup address in Shiprocket first.', 409);

    const requestedPickup = String(process.env.SHIPROCKET_PICKUP_LOCATION || '').trim();
    const pickup = requestedPickup
      ? pickups.find((item) => String(item.pickup_location || '').toLowerCase() === requestedPickup.toLowerCase())
      : pickups.find((item) => Number(item.is_primary_location) === 1) || pickups[0];
    if (!pickup?.pickup_location) {
      return jsonError(requestedPickup
        ? 'SHIPROCKET_PICKUP_LOCATION does not match a pickup location in your Shiprocket account.'
        : 'Shiprocket did not return a valid primary pickup location.', 409);
    }

    const lineItems = items.map((item) => ({
      name: String(item.product_name || 'PinkBox Product').slice(0, 180) +
        (item.personalization_note ? ` - Name: ${String(item.personalization_note).slice(0, 60)}` : ''),
      sku: String(item.sku || order.order_number).slice(0, 100),
      units: Math.max(1, Math.trunc(Number(item.quantity || 1))),
      selling_price: Number(Number(item.unit_price || 0).toFixed(2)),
    }));
    const packageSettings = {
      weight: Number(process.env.SHIPROCKET_PACKAGE_WEIGHT_KG || DEFAULT_PACKAGE.weight),
      length: Number(process.env.SHIPROCKET_PACKAGE_LENGTH_CM || DEFAULT_PACKAGE.length),
      breadth: Number(process.env.SHIPROCKET_PACKAGE_BREADTH_CM || DEFAULT_PACKAGE.breadth),
      height: Number(process.env.SHIPROCKET_PACKAGE_HEIGHT_CM || DEFAULT_PACKAGE.height),
    };
    if (Object.values(packageSettings).some((value) => !Number.isFinite(value) || value <= 0)) {
      return jsonError('Shiprocket parcel weight and dimensions must all be positive numbers.', 500);
    }

    // Keep the customer-visible order number as the stable source reference.
    // Normalise slashes/spaces because Shiprocket reuses this ID in later APIs.
    const sourceOrderId = String(order.order_number || order.id).replace(/[^A-Za-z0-9-]/g, '-').slice(0, 50);
    const netMerchandise = Number((Number(order.total_amount || 0) -
      Number(order.shipping_amount || 0) - Number(order.cod_fee || 0)).toFixed(2));
    if (!Number.isFinite(netMerchandise) || netMerchandise < 0) return jsonError('Order total is invalid for Shiprocket.', 400);

    const payload = {
      order_id: sourceOrderId,
      order_date: orderDate(order.created_at),
      pickup_location: pickup.pickup_location,
      comment: 'PinkBox website order',
      company_name: 'PinkBox',
      billing_customer_name: first,
      billing_last_name: last,
      billing_address: String(address.address).slice(0, 200),
      billing_city: String(address.city).slice(0, 30),
      billing_pincode: Number(pincode),
      billing_state: String(address.state).slice(0, 100),
      billing_country: 'India',
      billing_email: customerEmail,
      billing_phone: phone.slice(-10),
      shipping_is_billing: true,
      order_items: lineItems,
      payment_method: isCod ? 'COD' : 'Prepaid',
      shipping_charges: Number(Number(order.shipping_amount || 0).toFixed(2)),
      giftwrap_charges: 0,
      transaction_charges: Number(Number(order.cod_fee || 0).toFixed(2)),
      total_discount: Number(Number(order.discount_amount || 0).toFixed(2)),
      sub_total: netMerchandise,
      length: packageSettings.length,
      breadth: packageSettings.breadth,
      height: packageSettings.height,
      weight: packageSettings.weight,
    };

    const created = await shiprocketRequest('/orders/create/adhoc', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!created?.order_id || !created?.shipment_id) {
      return jsonError('Shiprocket did not return an order ID and shipment ID. Check the Shiprocket Orders panel before retrying.', 502);
    }

    const update = {
      shiprocket_order_id: String(created.order_id),
      shiprocket_shipment_id: String(created.shipment_id),
      shiprocket_awb_code: created.awb_code ? String(created.awb_code) : null,
      shiprocket_courier_name: created.courier_name ? String(created.courier_name) : null,
      shiprocket_status: String(created.status || 'NEW'),
      shiprocket_pickup_location: String(pickup.pickup_location),
      shiprocket_synced_at: new Date().toISOString(),
      shiprocket_error: null,
      updated_at: new Date().toISOString(),
    };
    const { error: saveError } = await db
      .from('website_orders')
      .update(update)
      .eq('company_id', context.companyId)
      .eq('id', order.id);
    if (saveError) {
      console.error('Shiprocket order created but PinkBox could not save the reference:', saveError.message);
      return jsonError('Shiprocket created the order, but PinkBox could not save its tracking reference. Do not click Create again; check Shiprocket Orders and contact support.', 500);
    }

    return Response.json({
      ok: true,
      order: {
        ...update,
        order_number: order.order_number,
      },
      package: packageSettings,
      note: 'Order added to Shiprocket. Courier assignment and pickup scheduling are the next steps.',
    });
  } catch (error) {
    console.error('Shiprocket order creation failed:', error);
    return jsonError(error instanceof Error ? error.message : 'Unable to create Shiprocket order.', 502);
  }
}
