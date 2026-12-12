import { unstable_cache } from 'next/cache';
import { createAdminClient } from '@/lib/supabase-admin';
import { HISTORICAL_PACKS_SOLD } from '@/lib/website-pack-sales-constants';

const ORDER_PAGE_SIZE = 500;
const TERMINAL_STATUSES = new Set(['cancelled', 'canceled', 'returned', 'refunded']);

async function loadPinkBoxPacksSold() {
  const db = createAdminClient();
  const { data: settings, error: settingsError } = await db
    .from('website_settings')
    .select('company_id')
    .eq('slug', 'pinkbox')
    .eq('status', 'active')
    .maybeSingle();

  if (settingsError) throw new Error(settingsError.message);
  if (!settings?.company_id) return HISTORICAL_PACKS_SOLD;

  let additionalPacks = 0;
  let offset = 0;

  while (true) {
    const { data, error } = await db
      .from('website_orders')
      .select('is_test,payment_method,payment_status,order_status,website_order_items(quantity)')
      .eq('company_id', settings.company_id)
      .order('created_at', { ascending: true })
      .range(offset, offset + ORDER_PAGE_SIZE - 1);

    if (error) throw new Error(error.message);

    const orders = data || [];
    for (const order of orders) {
      if (order.is_test === true) continue;

      const orderStatus = String(order.order_status || '').toLowerCase();
      if (TERMINAL_STATUSES.has(orderStatus)) continue;

      const paymentMethod = String(order.payment_method || '').toUpperCase();
      const paymentStatus = String(order.payment_status || '').toLowerCase();
      const isEligibleCodOrder = paymentMethod === 'COD';
      const isPaidOnlineOrder =
        paymentMethod === 'ONLINE' &&
        ['paid', 'captured', 'success'].includes(paymentStatus);

      if (!isEligibleCodOrder && !isPaidOnlineOrder) continue;

      for (const item of order.website_order_items || []) {
        const quantity = Number(item?.quantity || 0);
        if (Number.isFinite(quantity) && quantity > 0) additionalPacks += quantity;
      }
    }

    if (orders.length < ORDER_PAGE_SIZE) break;
    offset += ORDER_PAGE_SIZE;
  }

  return HISTORICAL_PACKS_SOLD + additionalPacks;
}

const getCachedPinkBoxPacksSold = unstable_cache(
  loadPinkBoxPacksSold,
  ['pinkbox-trust-packs-sold-v1'],
  { revalidate: 30, tags: ['pinkbox-trust-packs-sold'] },
);

export function getPinkBoxPacksSold() {
  return getCachedPinkBoxPacksSold();
}
