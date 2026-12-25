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

export function trackMetaPixelEvent(eventName, params = {}) {
  if (typeof window === 'undefined') return;

  try {
    const name = String(eventName || '').trim();
    const pixelId = String(window.__pinkboxMetaPixelId || '').trim();
    if (!name) return;

    if (
      window.__pinkboxMetaPixelReady
      && pixelId
      && typeof window.fbq === 'function'
    ) {
      window.fbq('track', name, params);
      window.__pinkboxMetaPixelLastEvent = {
        name,
        pixel_id: pixelId,
        delivery: 'sent',
        at: new Date().toISOString(),
      };
      return;
    }

    const pending = Array.isArray(window.__pinkboxMetaEventQueue)
      ? window.__pinkboxMetaEventQueue
      : [];
    if (pending.length < 50) {
      pending.push({ event: name, params });
      window.__pinkboxMetaEventQueue = pending;
      window.__pinkboxMetaPixelLastEvent = {
        name,
        pixel_id: pixelId || null,
        delivery: 'queued',
        at: new Date().toISOString(),
      };
    }
  } catch {}
}

export function trackGa4Event(name, params = {}) {
  if (typeof window === 'undefined') return;

  try {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('event', name, params);
  } catch {}

  const metaMap = {
    view_item: 'ViewContent',
    add_to_cart: 'AddToCart',
    begin_checkout: 'InitiateCheckout',
    purchase: 'Purchase',
  };
  if (!metaMap[name]) return;

  try {
    const value = Number(params.value ?? 0);
    const items = Array.isArray(params.items) ? params.items : [];
    const metaParams = {
      value: Number.isFinite(value) ? value : 0,
      currency: params.currency || 'INR',
      ...(items.length ? {
        content_type: 'product',
        content_ids: items.map((item) => item.item_id).filter(Boolean),
        contents: items.map((item) => ({
          id: item.item_id,
          quantity: item.quantity,
          item_price: item.price,
        })),
      } : {}),
    };
    trackMetaPixelEvent(metaMap[name], metaParams);
  } catch {}
}
