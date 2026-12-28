
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VISITOR_STORAGE_KEY = 'pinkbox_visitor_id_v1';
const SESSION_STORAGE_KEY = 'pinkbox_session_id_v1';
const LEGACY_SESSION_STORAGE_KEY = 'pinkbox_session_id';
const ATTRIBUTION_STORAGE_KEY = 'pinkbox_attribution_v1';
const SESSION_TOUCH_STORAGE_KEY = 'pinkbox_session_touch_v1';

function createPinkboxUuid() {
  if (typeof window === 'undefined' || !window.crypto) return null;
  if (typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

function safeStoredJson(key) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || 'null');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function cleanTouchValue(value, maxLength = 180) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * One canonical visitor/session identity shared by storefront analytics,
 * abandoned-cart capture and checkout/order attribution.
 */
export function getOrCreatePinkboxIdentity() {
  if (typeof window === 'undefined') return null;
  try {
    let visitorId = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (!UUID_PATTERN.test(visitorId || '')) {
      visitorId = createPinkboxUuid();
      if (visitorId) window.localStorage.setItem(VISITOR_STORAGE_KEY, visitorId);
    }

    let sessionId = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!UUID_PATTERN.test(sessionId || '')) {
      const legacySessionId = window.sessionStorage.getItem(LEGACY_SESSION_STORAGE_KEY);
      sessionId = UUID_PATTERN.test(legacySessionId || '') ? legacySessionId : createPinkboxUuid();
      if (sessionId) window.sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
    }

    if (!visitorId || !sessionId) return null;
    return { visitorId, sessionId };
  } catch {
    return null;
  }
}

function readCurrentTouchpoint() {
  const params = new URLSearchParams(window.location.search);
  let referrerHost = '';
  try {
    if (document.referrer) referrerHost = new URL(document.referrer).hostname.toLowerCase();
  } catch {
    referrerHost = '';
  }

  const externalReferrer = referrerHost && referrerHost !== window.location.hostname.toLowerCase();
  const gclid = cleanTouchValue(params.get('gclid'), 240);
  const fbclid = cleanTouchValue(params.get('fbclid'), 240);
  const wbraid = cleanTouchValue(params.get('wbraid'), 240);
  const gbraid = cleanTouchValue(params.get('gbraid'), 240);
  const msclkid = cleanTouchValue(params.get('msclkid'), 240);
  const hasTaggedSource = Boolean(
    params.get('utm_source') || params.get('utm_medium') || params.get('utm_campaign')
    || gclid || fbclid || wbraid || gbraid || msclkid || externalReferrer
  );

  let source = params.get('utm_source') || '';
  let medium = params.get('utm_medium') || '';
  if (!source) {
    if (gclid || wbraid || gbraid) source = 'google';
    else if (fbclid) source = 'facebook';
    else if (msclkid) source = 'bing';
    else if (externalReferrer) source = referrerHost;
    else source = 'direct';
  }
  if (!medium) {
    if (gclid || wbraid || gbraid) medium = 'cpc';
    else if (fbclid) medium = 'paid_social';
    else if (msclkid) medium = 'cpc';
    else if (externalReferrer) medium = 'referral';
    else medium = '(none)';
  }

  return {
    source: cleanTouchValue(source, 100).toLowerCase() || 'direct',
    medium: cleanTouchValue(medium, 100).toLowerCase() || '(none)',
    campaign: cleanTouchValue(params.get('utm_campaign'), 180),
    content: cleanTouchValue(params.get('utm_content'), 180),
    term: cleanTouchValue(params.get('utm_term'), 180),
    referrer_host: cleanTouchValue(referrerHost, 253).toLowerCase(),
    landing_page: cleanTouchValue(window.location.pathname, 500),
    click_ids: {
      gclid,
      fbclid,
      wbraid,
      gbraid,
      msclkid,
    },
    captured_at: new Date().toISOString(),
    has_tagged_source: hasTaggedSource,
  };
}

/**
 * Saves first touch once and updates last touch only for a tagged or referred
 * visit. Direct/internal navigation therefore does not erase a paid campaign.
 */
export function getPinkboxAttribution() {
  if (typeof window === 'undefined') return null;
  try {
    const identity = getOrCreatePinkboxIdentity();
    if (!identity) return null;

    const incoming = readCurrentTouchpoint();
    let stored = safeStoredJson(ATTRIBUTION_STORAGE_KEY) || {};
    let sessionTouch = null;
    try {
      sessionTouch = JSON.parse(window.sessionStorage.getItem(SESSION_TOUCH_STORAGE_KEY) || 'null');
    } catch {
      sessionTouch = null;
    }

    const currentTouch = incoming.has_tagged_source || !sessionTouch
      ? incoming
      : sessionTouch;

    if (!sessionTouch || incoming.has_tagged_source) {
      window.sessionStorage.setItem(SESSION_TOUCH_STORAGE_KEY, JSON.stringify(currentTouch));
    }

    const firstTouch = stored.first_touch || currentTouch;
    const lastTouch = currentTouch.has_tagged_source
      ? currentTouch
      : (stored.last_touch || currentTouch);

    stored = { first_touch: firstTouch, last_touch: lastTouch };
    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(stored));

    return {
      visitor_id: identity.visitorId,
      session_id: identity.sessionId,
      first_touch: firstTouch,
      last_touch: lastTouch,
      current_touch: currentTouch,
    };
  } catch {
    return null;
  }
}


/**
 * Records a completed cart addition in PinkBox's first-party traffic log.
 * Uses the existing button_click type and a distinct success label, so no
 * database schema change is needed. Preview/local activity is never recorded.
 */
export function trackFirstPartyCartAdd(item = {}) {
  if (
    typeof window === 'undefined'
    || window.location.hostname.toLowerCase() !== 'mypinkbox.vercel.app'
  ) return;

  try {
    const identity = getOrCreatePinkboxIdentity();
    if (!identity) return;

    const attribution = getPinkboxAttribution();
    const touch = attribution?.current_touch || {};
    const source = cleanTouchValue(touch.source || 'direct', 80)
      .toLowerCase().replace(/[^a-z0-9_.-]/g, '') || 'direct';
    const medium = cleanTouchValue(touch.medium || '(none)', 80)
      .toLowerCase().replace(/[^a-z0-9_.()-]/g, '') || '(none)';
    const productName = cleanTouchValue(item.title || item.sku || 'Product', 96);
    const targetPath = item.slug
      ? `/products/${encodeURIComponent(String(item.slug))}`
      : null;

    fetch('/api/storefront/traffic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        visitor_id: identity.visitorId,
        session_id: identity.sessionId,
        event_type: 'button_click',
        page_path: window.location.pathname,
        target_label: `Cart Added: ${productName}`.slice(0, 120),
        target_path: targetPath,
        referrer_host: cleanTouchValue(touch.referrer_host || '', 253).toLowerCase() || null,
        source,
        medium,
      }),
    }).catch(() => {});
  } catch {}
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
    if (window.__pinkboxGa4Ready && typeof window.gtag === 'function') {
      window.gtag('event', name, params);
    } else {
      // Hold ecommerce events until the GA4 config command has been queued.
      const pendingGa4 = Array.isArray(window.__pinkboxGa4EventQueue)
        ? window.__pinkboxGa4EventQueue
        : [];
      if (pendingGa4.length < 50) {
        pendingGa4.push({ event: name, params });
        window.__pinkboxGa4EventQueue = pendingGa4;
      }
    }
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
