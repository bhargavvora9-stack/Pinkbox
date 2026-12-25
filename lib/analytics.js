export function toAnalyticsItems(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => ({
    item_id: String(item.sku || item.id || ''),
    item_name: String(item.title || ''),
    ...(item.brand ? { item_brand: String(item.brand) } : {}),
    ...(item.category_name ? { item_category: String(item.category_name) } : {}),
    price: Number(item.price || 0),
    quantity: Math.max(1, Number(item.quantity || 1)),
  }));
}

const META_EVENT_MAP = {
  view_item: 'ViewContent',
  add_to_cart: 'AddToCart',
  begin_checkout: 'InitiateCheckout',
  purchase: 'Purchase',
};
const PURCHASE_STORAGE_KEY = 'pinkbox_purchase_transactions_v1';
const trackedPurchases = new Set();

function toMetaParams(params = {}) {
  const value = Number(params.value ?? 0);
  const items = Array.isArray(params.items) ? params.items : [];
  const contents = items.map((item) => ({
    id: String(item.item_id || ''),
    quantity: Math.max(1, Number(item.quantity || 1)),
    ...(Number.isFinite(Number(item.price)) ? { item_price: Number(item.price) } : {}),
  })).filter((item) => item.id);

  return {
    value: Number.isFinite(value) ? value : 0,
    currency: params.currency || 'INR',
    ...(contents.length ? {
      content_ids: contents.map((item) => item.id),
      contents,
      content_type: 'product',
    } : {}),
  };
}

export function trackMetaPixelEvent(eventName, params = {}) {
  if (typeof window === 'undefined' || !eventName) return;

  const safeParams = params && typeof params === 'object' ? params : {};
  if (typeof window.fbq === 'function') {
    window.fbq('track', eventName, safeParams);
    return;
  }

  // Storefront settings are fetched asynchronously. Queue events generated
  // before the Pixel script initializes so early product/cart actions are not lost.
  const queue = Array.isArray(window.__pinkboxMetaEventQueue)
    ? window.__pinkboxMetaEventQueue
    : (window.__pinkboxMetaEventQueue = []);
  if (queue.length >= 50) queue.shift();
  queue.push({ eventName, params: safeParams });
}

export function trackGa4Event(name, params = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('event', name, params);

    const metaEventName = META_EVENT_MAP[name];
    if (metaEventName) {
      trackMetaPixelEvent(metaEventName, toMetaParams(params));
    }
  } catch {}
}

export function trackPurchaseOnce(params = {}) {
  if (typeof window === 'undefined') return false;

  const transactionId = String(params.transaction_id || '').trim();
  if (!transactionId || trackedPurchases.has(transactionId)) return false;

  try {
    const existing = JSON.parse(window.localStorage.getItem(PURCHASE_STORAGE_KEY) || '[]');
    const savedIds = Array.isArray(existing) ? existing : [];
    if (savedIds.includes(transactionId)) {
      trackedPurchases.add(transactionId);
      return false;
    }
    window.localStorage.setItem(
      PURCHASE_STORAGE_KEY,
      JSON.stringify([...savedIds, transactionId].slice(-100)),
    );
  } catch {
    // Continue with an in-memory guard when browser storage is unavailable.
  }

  trackedPurchases.add(transactionId);
  trackGa4Event('purchase', params);
  return true;
}
