import { createAdminClient } from '@/lib/supabase-admin';
import { getWebsiteAdminContext, jsonError } from '@/lib/website-admin';
import { getShiprocketToken, normaliseShiprocketTracking, shiprocketRequest } from '@/lib/shiprocket';

export const dynamic = 'force-dynamic';

const DEFAULT_PACKAGE = { weight: 0.48, length: 20, breadth: 15, height: 8 };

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

function packageSettings() {
  return {
    weight: Number(process.env.SHIPROCKET_PACKAGE_WEIGHT_KG || DEFAULT_PACKAGE.weight),
    length: Number(process.env.SHIPROCKET_PACKAGE_LENGTH_CM || DEFAULT_PACKAGE.length),
    breadth: Number(process.env.SHIPROCKET_PACKAGE_BREADTH_CM || DEFAULT_PACKAGE.breadth),
    height: Number(process.env.SHIPROCKET_PACKAGE_HEIGHT_CM || DEFAULT_PACKAGE.height),
  };
}

function responseData(result) {
  return result?.response?.data || result?.data || result?.response || result || {};
}

async function saveOrder(db, context, orderId, update) {
  const { data, error } = await db
    .from('website_orders')
    .update({ ...update, shiprocket_synced_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('company_id', context.companyId)
    .eq('id', orderId)
    .select('id,order_number,shiprocket_order_id,shiprocket_shipment_id,shiprocket_awb_code,shiprocket_courier_name,shiprocket_status,shiprocket_pickup_location,shiprocket_pickup_requested_at,shiprocket_tracking_data,shiprocket_synced_at,shiprocket_error')
    .single();
  if (error) throw new Error('Shiprocket updated, but PinkBox could not save the shipment details. Please refresh the order before retrying.');
  return data;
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
  const action = String(body?.action || '');
  if (!['test', 'create', 'couriers', 'assign', 'pickup', 'track'].includes(action) ||
      (action !== 'test' && !body?.order_id)) {
    return jsonError('A valid order id and Shiprocket action are required.');
  }

  try {
    const db = createAdminClient();

    // Read-only connectivity check. It never creates a shipment or books a courier.
    if (action === 'test') {
      const token = await getShiprocketToken();
      const pickupResult = await shiprocketRequest('/settings/company/pickup', token);
      const pickups = Array.isArray(pickupResult?.data?.shipping_address)
        ? pickupResult.data.shipping_address
        : [];
      const pickupLocations = pickups.map((item) => ({
        pickup_location: String(item.pickup_location || ''),
        is_primary_location: Number(item.is_primary_location) === 1,
      })).filter((item) => item.pickup_location);
      return Response.json({
        ok: true,
        connection: 'connected',
        pickup_locations: pickupLocations,
        note: pickupLocations.length
          ? `Shiprocket API connected. ${pickupLocations.length} pickup location(s) found.`
          : 'Shiprocket API connected, but no pickup address is configured yet.',
      });
    }

    const { data: order, error: orderError } = await db
      .from('website_orders')
      .select('id,company_id,order_number,customer_name,customer_phone,customer_email,shipping_address,subtotal,discount_amount,shipping_amount,cod_fee,total_amount,payment_method,payment_status,order_status,created_at,is_test,shiprocket_order_id,shiprocket_shipment_id,shiprocket_awb_code,shiprocket_courier_name,shiprocket_status,shiprocket_pickup_location,shiprocket_pickup_requested_at,shiprocket_tracking_data')
      .eq('company_id', context.companyId)
      .eq('id', String(body.order_id))
      .maybeSingle();

    if (orderError || !order) return jsonError('Order not found.', 404);
    if (order.is_test) return jsonError('Test orders cannot be sent to or updated in Shiprocket.', 409);

    if (action === 'create') {
      if (order.shiprocket_order_id) {
        return Response.json({
          ok: true,
          already_created: true,
          order: {
            shiprocket_order_id: order.shiprocket_order_id,
            shiprocket_shipment_id: order.shiprocket_shipment_id,
            shiprocket_awb_code: order.shiprocket_awb_code,
            shiprocket_courier_name: order.shiprocket_courier_name,
            shiprocket_status: order.shiprocket_status,
            shiprocket_pickup_location: order.shiprocket_pickup_location,
            shiprocket_pickup_requested_at: order.shiprocket_pickup_requested_at,
            shiprocket_tracking_data: order.shiprocket_tracking_data,
          },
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
      const parcel = packageSettings();
      if (Object.values(parcel).some((value) => !Number.isFinite(value) || value <= 0)) {
        return jsonError('Shiprocket parcel weight and dimensions must all be positive numbers.', 500);
      }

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
        length: parcel.length,
        breadth: parcel.breadth,
        height: parcel.height,
        weight: parcel.weight,
      };

      const created = await shiprocketRequest('/orders/create/adhoc', token, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!created?.order_id || !created?.shipment_id) {
        return jsonError('Shiprocket did not return an order ID and shipment ID. Check the Shiprocket Orders panel before retrying.', 502);
      }

      const saved = await saveOrder(db, context, order.id, {
        shiprocket_order_id: String(created.order_id),
        shiprocket_shipment_id: String(created.shipment_id),
        shiprocket_awb_code: created.awb_code ? String(created.awb_code) : null,
        shiprocket_courier_name: created.courier_name ? String(created.courier_name) : null,
        shiprocket_status: String(created.status || 'NEW'),
        shiprocket_pickup_location: String(pickup.pickup_location),
        shiprocket_pickup_requested_at: null,
        shiprocket_tracking_data: null,
        shiprocket_error: null,
      });
      return Response.json({
        ok: true,
        order: saved,
        package: parcel,
        note: 'Order created in Shiprocket. Check serviceable couriers, then assign the courier and request pickup.',
      });
    }

    if (!order.shiprocket_order_id || !order.shiprocket_shipment_id) {
      return jsonError('Create the Shiprocket order first.', 409);
    }

    const token = await getShiprocketToken();

    if (action === 'couriers') {
      const result = await shiprocketRequest(
        `/courier/serviceability/?order_id=${encodeURIComponent(order.shiprocket_order_id)}`,
        token,
      );
      const available = result?.data?.available_courier_companies ||
        result?.available_courier_companies || [];
      const couriers = (Array.isArray(available) ? available : []).map((courier) => ({
        courier_id: Number(courier.courier_company_id || courier.id),
        courier_name: String(courier.courier_name || courier.name || 'Courier'),
        rate: Number(courier.rate ?? courier.freight_charge ?? courier.total_charge ?? 0),
        etd: String(courier.etd || courier.estimated_delivery_days || ''),
        pickup_performance: courier.pickup_performance ?? null,
        delivery_performance: courier.delivery_performance ?? null,
        rating: courier.rating ?? null,
        cod: courier.cod ?? null,
      })).filter((courier) => Number.isFinite(courier.courier_id) && courier.courier_id > 0);
      couriers.sort((a, b) => (a.rate || 0) - (b.rate || 0));
      return Response.json({
        ok: true,
        couriers,
        note: couriers.length ? 'Select a courier to assign the AWB.' : 'No serviceable courier was returned for this order. Check the pickup and delivery PIN codes in Shiprocket.',
      });
    }

    if (action === 'assign') {
      if (order.shiprocket_awb_code) return jsonError('An AWB is already saved for this shipment.', 409);
      const courierId = Number(body.courier_id);
      if (!Number.isInteger(courierId) || courierId <= 0) return jsonError('Select a valid courier.', 400);

      const shipmentId = Number(order.shiprocket_shipment_id);
      if (!Number.isInteger(shipmentId) || shipmentId <= 0) return jsonError('The saved Shiprocket shipment ID is invalid.', 409);

      // Fail closed on a read-only preflight. A previous AWB attempt may have
      // succeeded at Shiprocket even if PinkBox failed to parse/save the result.
      // This prevents a duplicate paid courier assignment.
      const beforeAssign = await shiprocketRequest(`/shipments/${encodeURIComponent(String(shipmentId))}`, token);
      const beforeData = responseData(beforeAssign);
      const existingAwb = String(beforeData.awb || beforeData.awb_code || '').trim();
      if (existingAwb) {
        const saved = await saveOrder(db, context, order.id, {
          shiprocket_awb_code: existingAwb,
          shiprocket_courier_name: String(beforeData.courier || beforeData.courier_name || '').trim() || null,
          shiprocket_status: 'AWB ASSIGNED',
          shiprocket_error: null,
        });
        return Response.json({
          ok: true,
          already_assigned: true,
          order: saved,
          note: 'An AWB was already present in Shiprocket and has now been synced to PinkBox. No new courier assignment was made.',
        });
      }

      const parcel = packageSettings();
      const assigned = await shiprocketRequest('/courier/assign/awb', token, {
        method: 'POST',
        body: JSON.stringify({
          shipment_id: shipmentId,
          courier_id: courierId,
          is_return: 0,
          cod: String(order.payment_method || '').toUpperCase() === 'COD' ? 1 : 0,
          weight: parcel.weight,
          length: parcel.length,
          breadth: parcel.breadth,
          height: parcel.height,
          declared_value: Number(order.total_amount || 0),
        }),
      });

      const assignedData = responseData(assigned);
      let awb = String(assignedData.awb_code || assignedData.awb || assigned.awb_code || '').trim();
      let courierName = String(assignedData.courier_name || assignedData.courier || assigned.courier_name || '').trim();

      // Shiprocket can return HTTP 200 with awb_assign_status=0. If the
      // assignment envelope is incomplete, verify the live shipment before
      // showing an error or allowing the admin to retry.
      if (!awb || Number(assigned.awb_assign_status ?? assignedData.awb_assign_status) === 0) {
        const afterAssign = await shiprocketRequest(`/shipments/${encodeURIComponent(String(shipmentId))}`, token);
        const afterData = responseData(afterAssign);
        const verifiedAwb = String(afterData.awb || afterData.awb_code || '').trim();
        if (verifiedAwb) {
          awb = verifiedAwb;
          courierName = String(afterData.courier || afterData.courier_name || courierName).trim();
        } else {
          const statusCode = Number(assigned.status_code || assignedData.status_code || 0);
          const providerReason = String(
            assignedData.awb_assign_error ||
            assignedData.message ||
            assigned.message ||
            assigned.error ||
            ''
          ).trim();
          const failureReason = statusCode === 350
            ? 'Shiprocket wallet balance is below the minimum required to assign an AWB. Recharge the Shiprocket wallet, then retry.'
            : providerReason
              ? `Shiprocket AWB assignment failed: ${providerReason.slice(0, 350)}`
              : 'Shiprocket did not assign an AWB and the shipment lookup confirms that no AWB is saved.';
          return jsonError(failureReason, 502);
        }
      }

      const saved = await saveOrder(db, context, order.id, {
        shiprocket_awb_code: awb,
        shiprocket_courier_name: courierName || null,
        shiprocket_status: 'AWB ASSIGNED',
        shiprocket_tracking_data: null,
        shiprocket_error: null,
      });
      return Response.json({
        ok: true,
        order: saved,
        note: 'AWB assignment verified against Shiprocket and saved in PinkBox. Request pickup to start the shipment.',
      });
    }

    if (action === 'pickup') {
      if (!order.shiprocket_awb_code) return jsonError('Assign a courier and AWB before requesting pickup.', 409);
      if (order.shiprocket_pickup_requested_at) {
        return Response.json({ ok: true, already_requested: true, order: {
          shiprocket_pickup_requested_at: order.shiprocket_pickup_requested_at,
          shiprocket_status: order.shiprocket_status,
        }});
      }
      const pickup = await shiprocketRequest('/courier/generate/pickup', token, {
        method: 'POST',
        body: JSON.stringify({ shipment_id: [Number(order.shiprocket_shipment_id)] }),
      });

      // Shiprocket expects manifest generation after AWB assignment and pickup booking.
      // Keep pickup success even when manifest generation is temporarily unavailable.
      let manifestUrl = '';
      let manifestStatus = 'not_generated';
      let manifestNote = '';
      try {
        const manifestResult = await shiprocketRequest('/manifests/generate', token, {
          method: 'POST',
          body: JSON.stringify({ shipment_id: [Number(order.shiprocket_shipment_id)] }),
        });
        const manifestData = responseData(manifestResult);
        manifestUrl = String(manifestData.manifest_url || manifestResult?.manifest_url || '').trim();
        manifestStatus = Number(manifestData.status ?? manifestResult?.status) === 1 && manifestUrl
          ? 'generated'
          : 'not_generated';
        if (!manifestUrl) {
          manifestNote = String(manifestData.message || manifestData.error?.[0] || 'Pickup is booked. Shiprocket has not returned the manifest URL yet.');
        }
      } catch (manifestError) {
        manifestStatus = 'error';
        manifestNote = manifestError instanceof Error
          ? manifestError.message.slice(0, 300)
          : 'Pickup is booked, but manifest generation failed. Retry from Shiprocket when the shipment is ready.';
      }

      const previousTrackingData = order.shiprocket_tracking_data && typeof order.shiprocket_tracking_data === 'object'
        ? order.shiprocket_tracking_data
        : {};
      const saved = await saveOrder(db, context, order.id, {
        shiprocket_pickup_requested_at: new Date().toISOString(),
        shiprocket_status: String(pickup?.status || 'PICKUP REQUESTED'),
        shiprocket_tracking_data: {
          ...previousTrackingData,
          manifest_url: manifestUrl || previousTrackingData.manifest_url || null,
          manifest_status: manifestStatus,
          manifest_message: manifestNote || null,
        },
        shiprocket_error: null,
      });
      const note = manifestUrl
        ? 'Pickup request sent and manifest generated.'
        : `Pickup request sent. ${manifestNote || 'Manifest is not available yet.'}`;
      return Response.json({ ok: true, order: saved, pickup, manifest_url: manifestUrl || null, note });
    }

    if (action === 'track') {
      if (!order.shiprocket_awb_code) return jsonError('Tracking becomes available after the courier AWB is assigned.', 409);
      const rawTracking = await shiprocketRequest(
        `/courier/track/shipment/${encodeURIComponent(String(order.shiprocket_shipment_id))}`,
        token,
      );
      const tracking = normaliseShiprocketTracking(rawTracking);
      const saved = await saveOrder(db, context, order.id, {
        shiprocket_awb_code: tracking.awb_code || order.shiprocket_awb_code,
        shiprocket_courier_name: tracking.courier_name || order.shiprocket_courier_name,
        shiprocket_status: tracking.current_status || order.shiprocket_status,
        shiprocket_tracking_data: tracking,
        shiprocket_error: null,
      });
      return Response.json({ ok: true, order: saved, tracking });
    }

    return jsonError('Unsupported Shiprocket action.', 400);
  } catch (error) {
    console.error('Shiprocket workflow failed:', error);
    return jsonError(error instanceof Error ? error.message : 'Unable to complete the Shiprocket action.', 502);
  }
}