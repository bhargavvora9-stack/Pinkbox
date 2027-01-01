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

function sendMetaEvent(eventName, payload = {}) {
  if (typeof window === 'undefined') return;

  if (typeof window.fbq === 'function') {
    window.fbq('track', eventName, payload);
    return;
  }

  // Store product and conversion events until the asynchronously loaded
  // Pixel has initialized. The storefront drains this queue after fbq('init').
  const queue = Array.isArray(window.__pinkboxMetaEventQueue)
    ? window.__pinkboxMetaEventQueue
    : [];
  if (queue.length < 100) {
    queue.push({ eventName, payload });
  }
  window.__pinkboxMetaEventQueue = queue;
}

export function trackMetaPageView() {
  if (typeof window === 'undefined' || typeof window.fbq !== 'function') return false;
  window.fbq('track', 'PageView');
  return true;
}

export function trackGa4Event(name, params = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('event', name, params);

    const metaMap = {
      view_item: 'ViewContent',
      add_to_cart: 'AddToCart',
      begin_checkout: 'InitiateCheckout',
      purchase: 'Purchase',
    };
    if (metaMap[name]) {
      const value = Number(params.value ?? 0);
      sendMetaEvent(metaMap[name], {
        value: Number.isFinite(value) ? value : 0,
        currency: params.currency || 'INR',
        ...(params.items ? { contents: params.items.map((item) => ({
          id: item.item_id,
          quantity: item.quantity,
          item_price: item.price,
        })) } : {}),
      });
    }
  } catch {}
}

/**
 * Purchase events are only sent when the server explicitly confirms a real order.
 * Preview/local requests and orders already marked as tests are excluded.
 */
export function trackPurchaseEvent(order, params = {}) {
  if (!order || order.is_test !== false) return false;
  trackGa4Event('purchase', {
    transaction_id: String(order.order_number || order.order_id || ''),
    ...params,
  });
  return true;
}
