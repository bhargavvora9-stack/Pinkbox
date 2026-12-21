import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

export async function GET(request) {
  if (process.env.VERCEL_ENV !== 'production') {
    return Response.json({ error: 'Not found.' }, { status: 404 });
  }
  const expected = process.env.CRON_SECRET;
  const authorization = request.headers.get('authorization') || '';
  if (!expected || authorization !== 'Bearer ' + expected) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.RESEND_FROM_EMAIL || '').trim();
  if (!apiKey || !from) {
    return Response.json({ error: 'Email reminder provider is not configured.' }, { status: 503 });
  }

  const db = createAdminClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const { data: due, error } = await db.from('website_customer_restock_reminders')
    .select('id,company_id,customer_email,product_id,quantity,interval_days,next_reminder_at')
    .eq('status', 'active')
    .lte('next_reminder_at', nowIso)
    .order('next_reminder_at', { ascending: true })
    .limit(100);

  if (error) {
    console.error('Restock reminder cron query failed:', error);
    return Response.json({ error: 'Unable to load due restock reminders.' }, { status: 500 });
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const reminder of due || []) {
    try {
      const lockUntil = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString();
      const { data: claimed, error: claimError } = await db.from('website_customer_restock_reminders')
        .update({ next_reminder_at: lockUntil, updated_at: nowIso })
        .eq('id', reminder.id)
        .eq('company_id', reminder.company_id)
        .eq('status', 'active')
        .lte('next_reminder_at', nowIso)
        .select('id')
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claimed?.id) {
        skipped += 1;
        continue;
      }

      const { data: product, error: productError } = await db.from('website_products')
        .select('title,slug,is_active')
        .eq('company_id', reminder.company_id)
        .eq('id', reminder.product_id)
        .maybeSingle();
      if (productError) throw productError;
      if (!product?.is_active || !product.slug) {
        await db.from('website_customer_restock_reminders')
          .update({ status: 'cancelled', last_error: 'Product is no longer available.', updated_at: new Date().toISOString() })
          .eq('id', reminder.id)
          .eq('company_id', reminder.company_id);
        skipped += 1;
        continue;
      }

      const baseUrl = String(process.env.NEXT_PUBLIC_SITE_URL || 'https://mypinkbox.vercel.app').replace(/\/+$/, '');
      const productUrl = baseUrl + '/products/' + encodeURIComponent(product.slug);
      const subject = 'Time to restock ' + product.title + ' · PinkBox';
      const safeTitle = escapeHtml(product.title);
      const safeUrl = escapeHtml(productUrl);
      const textBody = 'You asked PinkBox to remind you to restock ' + product.title + '. You selected a ' + reminder.interval_days + '-day reminder for quantity ' + reminder.quantity + '. View the product: ' + productUrl + '. This is only a reminder; no order or payment has been created. Manage or cancel reminders from your PinkBox account.';
      const html = '<div style="font-family:Arial,sans-serif;line-height:1.6;color:#3f3035;max-width:560px;margin:0 auto;padding:28px">'
        + '<p style="color:#d9295f;font-weight:700;letter-spacing:2px">PINKBOX RESTOCK REMINDER</p>'
        + '<h1 style="font-size:24px">Time to restock?</h1>'
        + '<p>You asked us to remind you about <strong>' + safeTitle + '</strong>.</p>'
        + '<p>Your selected reminder frequency is every ' + Number(reminder.interval_days) + ' days. Quantity reminder: ' + Number(reminder.quantity) + '.</p>'
        + '<p><a href="' + safeUrl + '" style="display:inline-block;background:#d9295f;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:700">View product</a></p>'
        + '<p style="font-size:13px;color:#76656a">This is only a reminder. PinkBox has not created an order or charged you. You can pause or cancel reminders from your <a href="' + escapeHtml(baseUrl + '/account') + '">account</a>.</p>'
        + '</div>';

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [reminder.customer_email], subject, text: textBody, html }),
      });
      const emailResult = await response.json().catch(() => ({}));
      const sentAt = new Date().toISOString();

      if (!response.ok) {
        const message = String(emailResult?.message || emailResult?.error || 'Email provider request failed.').slice(0, 500);
        await db.from('website_customer_restock_reminders')
          .update({ next_reminder_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), last_error: message, updated_at: sentAt })
          .eq('id', reminder.id)
          .eq('company_id', reminder.company_id);
        await db.from('website_notification_logs').insert({
          company_id: reminder.company_id, channel: 'email', recipient: reminder.customer_email,
          subject, status: 'failed', error: message, created_at: sentAt,
        });
        failed += 1;
        continue;
      }

      const nextReminderAt = new Date(Date.now() + Number(reminder.interval_days) * 24 * 60 * 60 * 1000).toISOString();
      await db.from('website_customer_restock_reminders')
        .update({ next_reminder_at: nextReminderAt, last_sent_at: sentAt, last_error: null, updated_at: sentAt })
        .eq('id', reminder.id)
        .eq('company_id', reminder.company_id);
      await db.from('website_notification_logs').insert({
        company_id: reminder.company_id, channel: 'email', recipient: reminder.customer_email,
        subject, status: 'sent', error: null, created_at: sentAt,
      });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error('Restock reminder processing failed:', reminder.id, error);
      await db.from('website_customer_restock_reminders')
        .update({ next_reminder_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), last_error: String(error?.message || 'Reminder processing failed').slice(0, 500), updated_at: new Date().toISOString() })
        .eq('id', reminder.id)
        .eq('company_id', reminder.company_id);
    }
  }

  return Response.json({ ok: true, matched: due?.length || 0, sent, failed, skipped, ran_at: nowIso });
}
