import { createAdminClient } from '@/lib/supabase-admin';

const DAY_MS = 24 * 60 * 60 * 1000;
const LEASE_MS = 30 * 60 * 1000;
const RETRY_MS = DAY_MS;

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

async function updateReminder(db, reminder, values) {
  const { error } = await db.from('website_customer_restock_reminders')
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq('id', reminder.id)
    .eq('company_id', reminder.company_id)
    .eq('status', 'active');
  if (error) throw error;
}

export async function processDueRestockReminders() {
  // Never send emails or process live reminders from Preview/local deployments.
  if (process.env.VERCEL_ENV !== 'production') {
    return { matched: 0, sent: 0, paused: 0, errors: 0, skipped: 'non-production deployment' };
  }
  if (process.env.RESTOCK_REMINDERS_ENABLED !== 'true') {
    return { matched: 0, sent: 0, paused: 0, errors: 0, skipped: 'RESTOCK_REMINDERS_ENABLED is not true' };
  }
  if (!process.env.RESEND_API_KEY) {
    return { matched: 0, sent: 0, paused: 0, errors: 0, skipped: 'RESEND_API_KEY is not configured' };
  }

  const db = createAdminClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const { data: dueReminders, error } = await db.from('website_customer_restock_reminders')
    .select('id,company_id,user_id,customer_email,product_id,quantity,interval_days,next_reminder_at')
    .eq('status', 'active')
    .lte('next_reminder_at', nowIso)
    .order('next_reminder_at', { ascending: true })
    .limit(100);

  if (error) throw error;

  let sent = 0;
  let paused = 0;
  let errors = 0;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://mypinkbox.vercel.app').replace(/\/$/, '');
  const from = process.env.RESEND_FROM_EMAIL || 'PinkBox <onboarding@resend.dev>';

  for (const reminder of dueReminders || []) {
    // Claim with a compare-and-swap lease using next_reminder_at; the existing
    // schema deliberately has no unsupported "sending" status.
    const leaseUntil = new Date(Date.now() + LEASE_MS).toISOString();
    const { data: claim, error: claimError } = await db.from('website_customer_restock_reminders')
      .update({ next_reminder_at: leaseUntil, updated_at: nowIso })
      .eq('id', reminder.id)
      .eq('company_id', reminder.company_id)
      .eq('status', 'active')
      .eq('next_reminder_at', reminder.next_reminder_at)
      .select('id')
      .maybeSingle();

    if (claimError) {
      errors += 1;
      console.error('Restock reminder claim failed:', claimError);
      continue;
    }
    if (!claim) continue;

    try {
      const { data: product, error: productError } = await db.from('website_products')
        .select('id,title,slug,is_active,bulk_enquiry_only')
        .eq('id', reminder.product_id)
        .eq('company_id', reminder.company_id)
        .maybeSingle();

      if (productError) throw productError;
      if (!product || !product.is_active || product.bulk_enquiry_only) {
        await updateReminder(db, reminder, {
          status: 'paused',
          next_reminder_at: leaseUntil,
          last_error: 'Product is no longer available for reminder emails.',
        });
        paused += 1;
        continue;
      }

      const productTitle = product.title || 'your PinkBox product';
      const productUrl = product.slug
        ? `${siteUrl}/products/${encodeURIComponent(product.slug)}`
        : `${siteUrl}/products`;
      const manageUrl = `${siteUrl}/account/restock-reminders`;
      const safeTitle = escapeHtml(productTitle);
      const safeProductUrl = escapeHtml(productUrl);
      const safeManageUrl = escapeHtml(manageUrl);
      const intervalDays = [30, 45, 60, 90].includes(Number(reminder.interval_days))
        ? Number(reminder.interval_days)
        : 30;

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [reminder.customer_email],
          subject: `A gentle PinkBox restock reminder: ${productTitle}`,
          text: [
            'Hello,',
            '',
            `This is your PinkBox reminder for ${productTitle}.`,
            `You asked us to remind you every ${intervalDays} days.`,
            `When you are ready, you can view the product here: ${productUrl}`,
            '',
            'This is a reminder only. No order will be placed and no payment will be charged automatically.',
            `Manage or cancel this reminder: ${manageUrl}`,
            '',
            'Thank you,',
            'PinkBox',
          ].join('\n'),
          html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#333"><p>Hello,</p><p>This is your PinkBox reminder for <strong>${safeTitle}</strong>.</p><p>You asked us to remind you every ${intervalDays} days.</p><p><a href="${safeProductUrl}">View product</a></p><p>This is a reminder only. No order will be placed and no payment will be charged automatically.</p><p><a href="${safeManageUrl}">Manage or cancel this reminder</a></p><p>Thank you,<br/>PinkBox</p></div>`,
        }),
      });

      if (!response.ok) throw new Error(`Resend returned HTTP ${response.status}`);

      await updateReminder(db, reminder, {
        status: 'active',
        last_sent_at: nowIso,
        next_reminder_at: new Date(now.getTime() + intervalDays * DAY_MS).toISOString(),
        last_error: null,
      });
      sent += 1;
    } catch (sendError) {
      errors += 1;
      const retryAt = new Date(Date.now() + RETRY_MS).toISOString();
      try {
        await updateReminder(db, reminder, {
          status: 'active',
          next_reminder_at: retryAt,
          last_error: 'Reminder email delivery failed; it will be retried.',
        });
      } catch (updateError) {
        console.error('Restock reminder retry state update failed:', updateError);
      }
      console.error('Restock reminder delivery failed:', {
        reminderId: reminder.id,
        message: sendError instanceof Error ? sendError.message : 'Unknown error',
      });
    }
  }

  return { matched: dueReminders?.length || 0, sent, paused, errors };
}
