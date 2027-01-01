import { createAdminClient } from '@/lib/supabase-admin';
import { sendOrderReviewInvitations } from '@/lib/order-review-invitations';

const triggerAliases = {
  pending: 'order_created',
  new: 'order_created',
  confirmed: 'order_confirmed',
  processing: 'order_confirmed',
  packed: 'order_confirmed',
  shipped: 'order_shipped',
  delivered: 'order_delivered',
};

const renderTemplate = (value, order = {}) => String(value ?? '')
  .replace(/{{\s*order_number\s*}}/gi, order.order_number || '')
  .replace(/{{\s*customer_name\s*}}/gi, order.customer_name || '')
  .replace(/{{\s*customer_phone\s*}}/gi, order.customer_phone || '')
  .replace(/{{\s*customer_email\s*}}/gi, order.customer_email || '')
  .replace(/{{\s*order_status\s*}}/gi, order.order_status || '')
  .replace(/{{\s*tracking_url\s*}}/gi, order.tracking_token ? `/orders/${order.id}?token=${encodeURIComponent(order.tracking_token)}` : '')
  .replace(/{{\s*product_title\s*}}/gi, order.product_title || '')
  .replace(/{{\s*product_sku\s*}}/gi, order.product_sku || '')
  .replace(/{{\s*stock_quantity\s*}}/gi, order.stock_quantity ?? '')
  .replace(/{{\s*low_stock_threshold\s*}}/gi, order.low_stock_threshold ?? '');

export async function runWebsiteAutomations({ companyId, trigger, order = null }) {
  if (!companyId || !trigger) return { matched: 0, executed: 0, errors: 0 };
  const db = createAdminClient();
  const normalizedTrigger = triggerAliases[trigger] || trigger;
  const [{ data: automations, error }, { data: notificationSettings }, { data: websiteSettings }] = await Promise.all([
    db.from('website_automations')
      .select('*')
      .eq('company_id', companyId)
      .eq('trigger_type', normalizedTrigger)
      .eq('is_active', true)
      .order('created_at'),
    db.from('website_notification_settings')
      .select('order_confirmation,shipping_updates,abandoned_cart_reminder')
      .eq('company_id', companyId)
      .maybeSingle(),
    db.from('website_settings')
      .select('email,phone')
      .eq('company_id', companyId)
      .eq('slug', 'pinkbox')
      .maybeSingle(),
  ]);
  if (error) throw error;

  const settings = {
    order_confirmation: notificationSettings?.order_confirmation !== false,
    shipping_updates: notificationSettings?.shipping_updates !== false,
    abandoned_cart_reminder: notificationSettings?.abandoned_cart_reminder !== false,
  };
  if (normalizedTrigger === 'order_delivered' && order?.id) {
    try {
      await sendOrderReviewInvitations({
        companyId,
        order,
        enabled: notificationSettings?.shipping_updates !== false,
      });
    } catch (reviewError) {
      console.error('Verified review invitation failed:', reviewError);
    }
  }

  const settingKey = normalizedTrigger === 'abandoned_cart'
    ? 'abandoned_cart_reminder'
    : normalizedTrigger === 'order_shipped' || normalizedTrigger === 'order_delivered'
      ? 'shipping_updates'
      : normalizedTrigger === 'low_stock'
        ? null
        : 'order_confirmation';

  let executed = 0;
  let errors = 0;
  for (const automation of automations || []) {
    const config = automation.config && typeof automation.config === 'object' ? automation.config : {};
    try {
      if (automation.action_type === 'create_notification') {
        const channel = String(config.channel || 'in_app').toLowerCase();
        const recipient = normalizedTrigger === 'low_stock'
          ? (channel === 'email' ? (websiteSettings?.email || null) : (websiteSettings?.email || websiteSettings?.phone || null))
          : channel === 'email' ? (order?.customer_email || null) : (order?.customer_email || order?.customer_phone || null);
        const subjectDefault = normalizedTrigger === 'low_stock'
          ? String(automation.name) + (order?.product_title ? ' · ' + order.product_title : '')
          : String(automation.name) + (order?.order_number ? ' · ' + order.order_number : '');
        const messageDefault = normalizedTrigger === 'low_stock'
          ? 'Low stock: ' + (order?.product_title || '') + ' (' + (order?.product_sku || '') + ') has ' + (order?.stock_quantity ?? 'unknown') + ' left; alert threshold ' + (order?.low_stock_threshold ?? 'not set') + '.'
          : 'Your order ' + (order?.order_number || '') + ' was updated to ' + (order?.order_status || normalizedTrigger) + '.';
        const subject = renderTemplate(String(config.subject || subjectDefault), order).slice(0, 250);
        const template = renderTemplate(String(config.message || config.body || messageDefault), order).slice(0, 5000);
        if (settingKey && settings[settingKey] === false) {
          await db.from('website_notification_logs').insert({ company_id: companyId, channel, recipient, subject, status: 'disabled', error: `Notification type ${settingKey} is disabled.`, created_at: new Date().toISOString() });
          executed += 1;
          continue;
        }
        const providerReady = channel === 'in_app' || (channel === 'email' && !!process.env.RESEND_API_KEY);

        if (channel === 'email' && providerReady && recipient) {
          const from = process.env.RESEND_FROM_EMAIL || 'PinkBox <onboarding@resend.dev>';
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from, to: [recipient], subject, text: template }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            await db.from('website_notification_logs').insert({ company_id: companyId, channel, recipient, subject, status: 'failed', error: body?.message || 'Email provider request failed', created_at: new Date().toISOString() });
            errors += 1;
            continue;
          }
          await db.from('website_notification_logs').insert({ company_id: companyId, channel, recipient, subject, status: 'sent', error: null, created_at: new Date().toISOString() });
          executed += 1;
          continue;
        }

        const status = providerReady && recipient ? 'queued' : 'provider_not_configured';
        const errorText = providerReady ? (recipient ? null : 'Recipient is missing.') : `No active provider configured for ${channel}.`;
        await db.from('website_notification_logs').insert({ company_id: companyId, channel, recipient, subject, status, error: errorText, created_at: new Date().toISOString() });
        executed += 1;
      } else if (automation.action_type === 'update_order') {
        if (!['order_created','order_confirmed','order_shipped','order_delivered'].includes(normalizedTrigger)) throw new Error('Update order is only available for order-related triggers.');
        if (!order?.id) throw new Error('Order context is required for update_order.');
        const nextStatus = String(config.order_status || config.status || '').trim().toLowerCase();
        const allowed = ['pending','confirmed','processing','packed','shipped','delivered','cancelled','returned'];
        if (!allowed.includes(nextStatus)) throw new Error('Automation update_order status is invalid.');
        const { error: updateError } = await db.rpc('update_website_order_status', {
          p_company_id: companyId,
          p_order_id: order.id,
          p_status: nextStatus,
          p_note: `Automation: ${automation.name}`,
        });
        if (updateError) throw updateError;
        executed += 1;
      }
    } catch (err) {
      errors += 1;
      await db.from('website_notification_logs').insert({ company_id: companyId, channel: 'automation', recipient: order?.customer_email || order?.customer_phone || null, subject: automation.name, status: 'failed', error: err instanceof Error ? err.message : 'Automation failed', created_at: new Date().toISOString() });
    }
  }
  return { matched: (automations || []).length, executed, errors };
}
