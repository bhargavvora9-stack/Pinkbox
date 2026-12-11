import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const COUPON_CODE = 'WELCOME10';
const CLAIM_TIMEOUT_MS = 10 * 60 * 1000;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

export async function POST(request) {
  try {
    const apiKey = String(process.env.RESEND_API_KEY || '').trim();
    const from = String(process.env.RESEND_FROM_EMAIL || '').trim();
    if (!apiKey || !from) {
      return Response.json(
        { error: 'Welcome emails are being configured. Please try again later.' },
        { status: 503 }
      );
    }

    const db = createAdminClient();
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim().slice(0, 180);
    const submittedPhone = String(body.phone || '').trim().slice(0, 40);
    const whatsappOptIn = body.whatsapp_opt_in === true;
    const phoneDigits = submittedPhone.replace(/\D/g, '');
    const source = String(body.source || 'Homepage newsletter').trim().slice(0, 80);

    if (!EMAIL_RE.test(email) || email.length > 254) {
      return Response.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (whatsappOptIn && (phoneDigits.length < 7 || phoneDigits.length > 15)) {
      return Response.json({ error: 'Enter a valid WhatsApp number to opt in.' }, { status: 400 });
    }

    const { data: settings, error: settingsError } = await db
      .from('website_settings')
      .select('company_id,website_name')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();

    if (settingsError || !settings?.company_id) {
      return Response.json({ error: 'Welcome offer is temporarily unavailable.' }, { status: 500 });
    }

    const { data: coupon, error: couponError } = await db
      .from('website_discounts')
      .select('code,discount_type,value,minimum_order_amount,maximum_discount_amount,starts_at,ends_at,usage_limit,usage_count,is_active')
      .eq('company_id', settings.company_id)
      .eq('code', COUPON_CODE)
      .eq('is_active', true)
      .maybeSingle();

    if (couponError) {
      return Response.json({ error: 'Unable to check the welcome offer.' }, { status: 500 });
    }

    const now = Date.now();
    const couponIsAvailable = coupon &&
      coupon.discount_type === 'percentage' &&
      Number(coupon.value) === 10 &&
      (!coupon.starts_at || new Date(coupon.starts_at).getTime() <= now) &&
      (!coupon.ends_at || new Date(coupon.ends_at).getTime() >= now) &&
      (coupon.usage_limit == null || Number(coupon.usage_count || 0) < Number(coupon.usage_limit));

    if (!couponIsAvailable) {
      return Response.json({ error: 'The 10% welcome offer is currently unavailable.' }, { status: 409 });
    }

    const { error: saveError } = await db
      .from('website_newsletter_subscribers')
      .upsert({
        company_id: settings.company_id,
        email,
        name: name || null,
        phone: whatsappOptIn ? submittedPhone : null,
        whatsapp_opt_in: whatsappOptIn,
        source,
        coupon_code: COUPON_CODE,
        is_active: true,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'company_id,email' });

    if (saveError) {
      console.error('Welcome coupon subscriber save failed:', saveError);
      return Response.json({ error: 'Unable to save your email right now.' }, { status: 500 });
    }

    const staleClaimBefore = new Date(Date.now() - CLAIM_TIMEOUT_MS).toISOString();
    const { error: staleResetError } = await db
      .from('website_newsletter_subscribers')
      .update({
        welcome_coupon_email_status: 'failed',
        welcome_coupon_email_claimed_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('company_id', settings.company_id)
      .eq('email', email)
      .eq('welcome_coupon_email_status', 'sending')
      .lt('welcome_coupon_email_claimed_at', staleClaimBefore);

    if (staleResetError) {
      console.error('Welcome coupon stale claim reset failed:', staleResetError);
    }

    const claimedAt = new Date().toISOString();
    const { data: claimed, error: claimError } = await db
      .from('website_newsletter_subscribers')
      .update({
        welcome_coupon_email_status: 'sending',
        welcome_coupon_email_claimed_at: claimedAt,
        updated_at: claimedAt,
      })
      .eq('company_id', settings.company_id)
      .eq('email', email)
      .in('welcome_coupon_email_status', ['pending', 'failed'])
      .select('id')
      .maybeSingle();

    if (claimError) {
      console.error('Welcome coupon send claim failed:', claimError);
      return Response.json({ error: 'Unable to prepare your welcome email. Please try again.' }, { status: 500 });
    }

    if (!claimed?.id) {
      const { data: existing } = await db
        .from('website_newsletter_subscribers')
        .select('welcome_coupon_email_status')
        .eq('company_id', settings.company_id)
        .eq('email', email)
        .maybeSingle();

      if (existing?.welcome_coupon_email_status === 'sent') {
        return Response.json({
          ok: true,
          coupon: COUPON_CODE,
          emailed: true,
          already_sent: true,
          message: 'Your PinkBox 10% OFF welcome coupon was already sent to this email address.',
        });
      }

      return Response.json({
        ok: true,
        coupon: COUPON_CODE,
        emailed: false,
        sending: true,
        message: 'Your welcome email is already being processed. Please check your inbox shortly.',
      });
    }

    const shopUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://mypinkbox.vercel.app';
    const storeName = settings.website_name || 'PinkBox';
    const subject = 'Your PinkBox welcome gift: 10% OFF with WELCOME10';
    const html = [
      '<div style="margin:0;padding:32px 16px;background:#fff8f7;font-family:Arial,sans-serif;color:#674b50">',
      '<div style="max-width:560px;margin:0 auto;padding:36px 28px;border:1px solid #f0dce1;border-radius:20px;background:#ffffff;text-align:center">',
      '<p style="margin:0;color:#bd7188;font-size:12px;font-weight:700;letter-spacing:3px">WELCOME TO ' + escapeHtml(storeName.toUpperCase()) + '</p>',
      '<h1 style="margin:18px 0 8px;font-size:30px;line-height:1.2">Enjoy 10% OFF</h1>',
      '<p style="margin:0 auto 24px;max-width:390px;font-size:15px;line-height:1.6">Thank you for joining PinkBox. Use your welcome coupon on your order.</p>',
      '<div style="display:inline-block;padding:14px 28px;border:1px dashed #d8899d;border-radius:12px;background:#fff5f7;color:#a64f6a;font-size:24px;font-weight:700;letter-spacing:2px">' + COUPON_CODE + '</div>',
      '<p style="margin:22px 0 26px;font-size:13px;color:#806c70">Enter this code in the coupon field at checkout.</p>',
      '<a href="' + escapeHtml(shopUrl) + '" style="display:inline-block;padding:13px 28px;border-radius:999px;background:#d8899d;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700">Shop PinkBox</a>',
      '<p style="margin:28px 0 0;font-size:12px;color:#9a8589">With care,<br/>PinkBox</p>',
      '</div></div>',
    ].join('');

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject,
        html,
        text: 'Welcome to ' + storeName + '!\n\nEnjoy 10% OFF your first order with coupon ' + COUPON_CODE + '.\n\nEnter ' + COUPON_CODE + ' at checkout.\n\nShop now: ' + shopUrl + '\n\nWith care,\nPinkBox',
      }),
    });

    const providerBody = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errorMessage = String(providerBody?.message || providerBody?.error || 'Email provider request failed.').slice(0, 500);
      await db
        .from('website_newsletter_subscribers')
        .update({
          welcome_coupon_email_status: 'failed',
          welcome_coupon_email_claimed_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('company_id', settings.company_id)
        .eq('email', email)
        .eq('welcome_coupon_email_status', 'sending');

      await db.from('website_notification_logs').insert({
        company_id: settings.company_id,
        channel: 'email',
        recipient: email,
        subject,
        status: 'failed',
        error: errorMessage,
        created_at: new Date().toISOString(),
      });

      return Response.json({ error: 'We could not send your welcome coupon. Please try again later.' }, { status: 502 });
    }

    const sentAt = new Date().toISOString();
    const { error: sentUpdateError } = await db
      .from('website_newsletter_subscribers')
      .update({
        welcome_coupon_email_status: 'sent',
        welcome_coupon_email_sent_at: sentAt,
        welcome_coupon_email_claimed_at: null,
        updated_at: sentAt,
      })
      .eq('company_id', settings.company_id)
      .eq('email', email)
      .eq('welcome_coupon_email_status', 'sending');

    if (sentUpdateError) {
      console.error('Welcome coupon sent status update failed:', sentUpdateError);
    }

    await db.from('website_notification_logs').insert({
      company_id: settings.company_id,
      channel: 'email',
      recipient: email,
      subject,
      status: 'sent',
      error: null,
      created_at: sentAt,
    });

    return Response.json({
      ok: true,
      coupon: COUPON_CODE,
      emailed: true,
      message: 'Your PinkBox 10% OFF welcome coupon has been sent to your inbox.',
    });
  } catch (error) {
    console.error('Welcome coupon signup failed:', error);
    return Response.json({ error: 'Unable to send your welcome coupon right now.' }, { status: 500 });
  }
}
