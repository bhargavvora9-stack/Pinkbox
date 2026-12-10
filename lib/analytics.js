const ATTRIBUTION_STORAGE_KEY = 'pinkbox_attribution_v1';

function safeText(value, maxLength = 160) {
  if (typeof value !== 'string') return null;
  const text = value.trim().slice(0, maxLength);
  return text || null;
}

function currentTrafficTouch() {
  try {
    const currentUrl = new URL(window.location.href);
    const params = currentUrl.searchParams;
    const referrerUrl = document.referrer ? new URL(document.referrer) : null;
    const referrerHost = referrerUrl?.hostname?.toLowerCase() || '';
    const ownHost = window.location.hostname.toLowerCase();
    const isExternalReferrer = Boolean(referrerHost && referrerHost !== ownHost);

    let source = safeText(params.get('utm_source'), 120);
    let medium = safeText(params.get('utm_medium'), 120);

    if (!source && params.get('gclid')) source = 'google';
    if (!source && params.get('fbclid')) source = 'facebook';
    if (!medium && params.get('gclid')) medium = 'cpc';
    if (!medium && params.get('fbclid')) medium = 'paid_social';

    if (!source && isExternalReferrer) {
      if (/(^|\\.)google\\./i.test(referrerHost)) {
        source = 'google';
        medium = medium || 'organic';
      } else if (/(^|\\.)bing\\./i.test(referrerHost)) {
        source = 'bing';
        medium = medium || 'organic';
      } else if (/(^|\\.)(facebook|instagram)\\.com$/i.test(referrerHost)) {
        source = referrerHost.includes('instagram') ? 'instagram' : 'facebook';
        medium = medium || 'social';
      } else if (/(^|\\.)chatgpt\\.com$/i.test(referrerHost)) {
        source = 'chatgpt.com';
        medium = medium || 'ai-assistant';
      } else {
        source = referrerHost;
        medium = medium || 'referral';
      }
    }

    if (!source && !isExternalReferrer) source = 'direct';
    if (!medium && !isExternalReferrer) medium = '(none)';

    const touch = {
      source,
      medium,
      campaign: safeText(params.get('utm_campaign'), 160),
      content: safeText(params.get('utm_content'), 160),
      term: safeText(params.get('utm_term'), 160),
      referrer: isExternalReferrer ? referrerHost : null,
      landing_page: safeText(currentUrl.pathname, 300),
      captured_at: new Date().toISOString(),
    };

    return Object.values(touch).some(Boolean) ? touch : null;
  } catch {
    return null;
  }
}

export function captureStorefrontAttribution() {
  if (typeof window === 'undefined') return;
  try {
    const touch = currentTrafficTouch();
    if (!touch) return;

    let existing = {};
    try {
      existing = JSON.parse(window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY) || '{}') || {};
    } catch {}

    const attribution = {
      first_touch: existing.first_touch || touch,
      last_touch: touch,
    };
    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution));
  } catch {}
}

export function getStorefrontAttribution() {
  if (typeof window === 'undefined') return {};
  try {
    const stored = JSON.parse(window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY) || '{}');
    if (!stored || typeof stored !== 'object') return {};
    return {
      first_touch: stored.first_touch && typeof stored.first_touch === 'object' ? stored.first_touch : null,
      last_touch: stored.last_touch && typeof stored.last_touch === 'object' ? stored.last_touch : null,
    };
  } catch {
    return {};
  }
}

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
    const metaEvent = metaMap[name];
    if (!metaEvent) return;

    const value = Number(params.value ?? 0);
    const metaParams = {
      value: Number.isFinite(value) ? value : 0,
      currency: params.currency || 'INR',
      ...(params.items ? { contents: params.items.map((item) => ({
        id: item.item_id,
        quantity: item.quantity,
        item_price: item.price,
      })) } : {}),
    };

    if (typeof window.fbq === 'function') {
      window.fbq('track', metaEvent, metaParams);
    } else {
      // Keep conversion events until the Pixel script is ready instead of losing
      // events fired during first-load checkout hydration.
      window.__pinkboxMetaEventQueue = window.__pinkboxMetaEventQueue || [];
      window.__pinkboxMetaEventQueue.push([metaEvent, metaParams]);
    }
  } catch {}
}
