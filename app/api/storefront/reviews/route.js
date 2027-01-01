import { createAdminClient } from '@/lib/supabase-admin';

function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '');
}

function contactMatches(order, suppliedContact) {
  const contact = String(suppliedContact || '').trim();
  if (!contact) return false;

  if (contact.includes('@')) {
    return String(order.customer_email || '').trim().toLowerCase() === contact.toLowerCase();
  }

  const suppliedPhone = normalizePhone(contact);
  const orderPhone = normalizePhone(order.customer_phone);
  if (suppliedPhone.length < 10 || orderPhone.length < 10) return false;
  return suppliedPhone.slice(-10) === orderPhone.slice(-10);
}

function isEligibleDeliveredOrder(order) {
  if (!order || order.is_test === true) return false;
  if (String(order.order_status || '').trim().toLowerCase() !== 'delivered') return false;

  const paymentMethod = String(order.payment_method || '').trim().toUpperCase();
  const paymentStatus = String(order.payment_status || '').trim().toLowerCase();
  return paymentMethod === 'COD' || (paymentMethod === 'ONLINE' && paymentStatus === 'paid');
}

export async function POST(request) {
  try {
    const db = createAdminClient();
    const { data: settings } = await db
      .from('website_settings')
      .select('company_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();

    if (!settings) return Response.json({ error: 'PinkBox store is not configured.' }, { status: 404 });

    const body = await request.json().catch(() => null);
    if (!body) return Response.json({ error: 'Invalid request.' }, { status: 400 });

    const companyId = settings.company_id;
    const productId = String(body.product_id || '').trim();
    const rating = Number(body.rating);
    const customerName = String(body.customer_name || '').trim().slice(0, 180);
    const orderNumber = String(body.order_number || '').trim().slice(0, 60);
    const customerContact = String(body.customer_contact || '').trim().slice(0, 180);
    const title = String(body.title || '').trim().slice(0, 200);
    const reviewText = String(body.review_text || '').trim().slice(0, 3000);

    if (!productId) return Response.json({ error: 'Product is required.' }, { status: 400 });
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) return Response.json({ error: 'Rating must be between 1 and 5.' }, { status: 400 });
    if (!customerName) return Response.json({ error: 'Your name is required.' }, { status: 400 });
    if (!orderNumber || !customerContact) {
      return Response.json({ error: 'Enter the PinkBox order number and the phone number or email used at checkout.' }, { status: 400 });
    }
    if (!reviewText || reviewText.length < 10) return Response.json({ error: 'Please write at least 10 characters about your experience.' }, { status: 400 });

    const { data: product, error: productError } = await db
      .from('website_products')
      .select('id')
      .eq('company_id', companyId)
      .eq('id', productId)
      .eq('is_active', true)
      .maybeSingle();

    if (productError) return Response.json({ error: 'Unable to verify this product right now.' }, { status: 500 });
    if (!product) return Response.json({ error: 'Product not found.' }, { status: 404 });

    const { data: order, error: orderError } = await db
      .from('website_orders')
      .select('id,customer_email,customer_phone,order_status,payment_status,payment_method,is_test')
      .eq('company_id', companyId)
      .eq('order_number', orderNumber)
      .maybeSingle();

    if (orderError) return Response.json({ error: 'Unable to verify this order right now.' }, { status: 500 });
    if (!isEligibleDeliveredOrder(order) || !contactMatches(order, customerContact)) {
      return Response.json({
        error: 'We could not verify a delivered order with those details. Check the order number and checkout contact, and submit the review after delivery.',
      }, { status: 403 });
    }

    const { data: purchasedItem, error: itemError } = await db
      .from('website_order_items')
      .select('id')
      .eq('company_id', companyId)
      .eq('order_id', order.id)
      .eq('product_id', productId)
      .limit(1)
      .maybeSingle();

    if (itemError) return Response.json({ error: 'Unable to verify the purchased product right now.' }, { status: 500 });
    if (!purchasedItem) {
      return Response.json({ error: 'This product is not listed in that PinkBox order.' }, { status: 403 });
    }

    const { error: insertError } = await db.from('website_product_reviews').insert({
      company_id: companyId,
      product_id: productId,
      verified_order_id: order.id,
      is_verified_purchase: true,
      customer_name: customerName,
      rating: Math.round(rating),
      title: title || null,
      review_text: reviewText,
      is_approved: false,
      is_featured: false,
    });

    if (insertError?.code === '23505') {
      return Response.json({ error: 'A review for this product has already been submitted for that order.' }, { status: 409 });
    }
    if (insertError) return Response.json({ error: 'Unable to submit your review right now.' }, { status: 500 });

    return Response.json({ ok: true, message: 'Verified purchase confirmed. Your review will appear after PinkBox approval.' });
  } catch (error) {
    console.error('PinkBox review submission failed:', error);
    return Response.json({ error: 'Unable to submit review.' }, { status: 500 });
  }
}
