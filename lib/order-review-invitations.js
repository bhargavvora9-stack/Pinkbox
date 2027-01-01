import { createHash, randomBytes } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase-admin';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://mypinkbox.vercel.app').replace(/\/$/, '');
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

async function logInvitation(db, companyId, recipient, status, error = null) {
  const { error: logError } = await db.from('website_notification_logs').insert({
    company_id: companyId,
    channel: 'email',
    recipient: recipient || null,
    subject: 'PinkBox product review invitation',
    status,
    error,
    created_at: new Date().toISOString(),
  });
  if (logError) console.error('Review invitation log failed:', logError);
}

export async function sendOrderReviewInvitations({ companyId, order, enabled = true }) {
  if (!companyId || !order?.id || order.order_status !== 'delivered') {
    return { sent: false, reason: 'not_delivered' };
  }

  const db = createAdminClient();
  const { data: currentOrder, error: orderError } = await db
    .from('website_orders')
    .select('id,company_id,order_number,customer_name,customer_email,shipping_address,payment_method,payment_status,order_status,is_test')
    .eq('company_id', companyId)
    .eq('id', order.id)
    .maybeSingle();

  if (orderError) throw orderError;
  if (!currentOrder || currentOrder.is_test || currentOrder.order_status !== 'delivered') {
    return { sent: false, reason: 'not_a_genuine_delivered_order' };
  }

  const isCod = String(currentOrder.payment_method || '').toUpperCase() === 'COD';
  if (!isCod && String(currentOrder.payment_status || '').toLowerCase() !== 'paid') {
    return { sent: false, reason: 'payment_not_confirmed' };
  }

  const recipient = String(
    currentOrder.customer_email || currentOrder.shipping_address?.email || '',
  ).trim();

  if (!enabled) {
    await logInvitation(db, companyId, recipient, 'disabled', 'Shipping update notifications are disabled.');
    return { sent: false, reason: 'notifications_disabled' };
  }
  if (!recipient) {
    await logInvitation(db, companyId, null, 'provider_not_configured', 'Customer email is missing.');
    return { sent: false, reason: 'missing_email' };
  }
  if (!process.env.RESEND_API_KEY) {
    await logInvitation(db, companyId, recipient, 'provider_not_configured', 'RESEND_API_KEY is not configured.');
    return { sent: false, reason: 'email_provider_not_configured' };
  }

  const { data: items, error: itemsError } = await db
    .from('website_order_items')
    .select('product_id')
    .eq('company_id', companyId)
    .eq('order_id', currentOrder.id);

  if (itemsError) throw itemsError;
  const productIds = [...new Set((items || []).map((item) => item.product_id).filter(Boolean))];
  if (!productIds.length) {
    await logInvitation(db, companyId, recipient, 'failed', 'No product items found for this order.');
    return { sent: false, reason: 'no_products' };
  }

  const { data: products, error: productsError } = await db
    .from('website_products')
    .select('id,title,slug')
    .eq('company_id', companyId)
    .in('id', productIds);

  if (productsError) throw productsError;

  const { data: existing, error: existingError } = await db
    .from('website_order_review_requests')
    .select('id,product_id,sent_at,used_at')
    .eq('company_id', companyId)
    .eq('order_id', currentOrder.id)
    .in('product_id', productIds);

  if (existingError) throw existingError;

  const completedIds = new Set(
    (existing || []).filter((row) => row.sent_at || row.used_at).map((row) => row.product_id),
  );
  const staleIds = (existing || [])
    .filter((row) => !row.sent_at && !row.used_at)
    .map((row) => row.id);

  if (staleIds.length) {
    const { error: cleanupError } = await db
      .from('website_order_review_requests')
      .delete()
      .in('id', staleIds);
    if (cleanupError) throw cleanupError;
  }

  const candidates = (products || []).filter((product) => product.slug && !completedIds.has(product.id));
  if (!candidates.length) return { sent: false, reason: 'already_invited' };

  const inviteItems = [];
  const newRequests = [];

  for (const product of candidates) {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    newRequests.push({
      company_id: companyId,
      order_id: currentOrder.id,
      product_id: product.id,
      token_hash: hashToken(token),
      expires_at: expiresAt,
    });

    const link = new URL('/products/' + encodeURIComponent(product.slug), SITE_URL);
    link.searchParams.set('review_token', token);
    link.hash = 'reviews';
    inviteItems.push({ title: product.title || 'PinkBox product', url: link.toString() });
  }

  const { data: inserted, error: insertError } = await db
    .from('website_order_review_requests')
    .upsert(newRequests, {
      onConflict: 'company_id,order_id,product_id',
      ignoreDuplicates: true,
    })
    .select('id,product_id');

  if (insertError) {
    await logInvitation(db, companyId, recipient, 'failed', insertError.message);
    throw insertError;
  }
  if (!inserted?.length) return { sent: false, reason: 'already_invited' };

  const insertedIds = new Set(inserted.map((row) => row.product_id));
  const emailItems = inviteItems.filter((item) =>
    inserted.some((row) => row.product_id === candidates.find((product) => product.title === item.title)?.id),
  );
  const itemLines = emailItems.map((item) => item.title + '\n' + item.url).join('\n\n');
  const text = [
    'Hi ' + (currentOrder.customer_name || 'there') + ',',
    '',
    'Your PinkBox order ' + currentOrder.order_number + ' has been marked as delivered.',
    'Please share your honest experience with the product or products you purchased:',
    '',
    itemLines,
    '',
    'Each private link is valid for 30 days and can be used once for that product and order.',
    'Reviews are checked before appearing publicly. All honest ratings are welcome.',
    '',
    'Thank you,',
    'PinkBox',
  ].join('\n');

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'PinkBox <onboarding@resend.dev>',
        to: [recipient],
        subject: 'How was your PinkBox order? Share your honest review',
        text,
      }),
    });

    const providerBody = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = String(providerBody?.message || 'Email provider request failed').slice(0, 500);
      await db.from('website_order_review_requests').delete().in('id', inserted.map((row) => row.id));
      await logInvitation(db, companyId, recipient, 'failed', message);
      return { sent: false, reason: 'email_send_failed', error: message };
    }

    const sentAt = new Date().toISOString();
    const { error: updateError } = await db
      .from('website_order_review_requests')
      .update({ sent_at: sentAt })
      .in('id', inserted.map((row) => row.id));
    if (updateError) throw updateError;

    await logInvitation(db, companyId, recipient, 'sent', null);
    return { sent: true, count: inserted.length };
  } catch (error) {
    await db.from('website_order_review_requests').delete().in('id', inserted.map((row) => row.id));
    await logInvitation(
      db,
      companyId,
      recipient,
      'failed',
      error instanceof Error ? error.message.slice(0, 500) : 'Email send failed',
    );
    throw error;
  }
}
