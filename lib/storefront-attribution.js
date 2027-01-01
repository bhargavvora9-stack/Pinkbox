const STORAGE_KEY = 'pinkbox_attribution_v1';
const SESSION_CAPTURE_KEY = 'pinkbox_attribution_session_v1';

function cleanText(value, maxLength = 120) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function cleanLabel(value, fallback = '', maxLength = 120) {
  return cleanText(value || fallback, maxLength)
    .toLowerCase()
    .replace(/[^a-z0-9_.()-]/g, '')
    .slice(0, maxLength) || fallback;
}

function cleanPath(value) {
  const path = cleanText(value, 500).split(/[?#]/, 1)[0];
  return path.startsWith('/') && !path.startsWith('//') ? path : '';
}

function cleanHost(value) {
  const host = cleanText(value, 253).toLowerCase();
  return /^[a-z0-9.-]+$/.test(host) ? host : null;
}

function sanitizeTouch(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const source = cleanLabel(value.source, '', 80);
  const medium = cleanLabel(value.medium, '', 80);
  if (!source || !medium) return null;

  const touch = { source, medium };
  for (const key of ['campaign', 'content', 'term']) {
    const item = cleanText(value[key], 120);
    if (item) touch[key] = item;
  }

  const landingPage = cleanPath(value.landing_page);
  if (landingPage) touch.landing_page = landingPage;

  const referrer = cleanHost(value.referrer);
  if (referrer) touch.referrer = referrer;

  const capturedAt = cleanText(value.captured_at, 40);
  if (capturedAt && Number.isFinite(Date.parse(capturedAt))) {
    touch.captured_at = new Date(capturedAt).toISOString();
  }

  return touch;
}

/**
 * Accept only the small, non-personal marketing fields used for order attribution.
 * This function is shared by the browser and the server-side order API.
 */
export function sanitizeStorefrontAttribution(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const firstTouch = sanitizeTouch(value.first_touch);
  const lastTouch = sanitizeTouch(value.last_touch);
  if (!firstTouch && !lastTouch) return null;

  return {
    version: 1,
    model: 'first_and_last_touch',
    ...(firstTouch ? { first_touch: firstTouch } : {}),
    ...(lastTouch ? { last_touch: lastTouch } : {}),
  };
}

/**
 * Build one acquisition touch from the landing URL and the external referrer.
 * Search engines are classified as organic. Other external sites are referrals.
 */
export function buildStorefrontTouch({ href, referrer, capturedAt } = {}) {
  let pageUrl;
  let referrerUrl = null;
  try {
    pageUrl = new URL(href || 'https://mypinkbox.vercel.app/');
    if (referrer) referrerUrl = new URL(referrer);
  } catch {
    return null;
  }

  const params = pageUrl.searchParams;
  const host = referrerUrl?.hostname?.toLowerCase() || '';
  const externalReferrer = Boolean(host && host !== pageUrl.hostname.toLowerCase());
  const utmSource = cleanLabel(params.get('utm_source'), '', 80);
  const utmMedium = cleanLabel(params.get('utm_medium'), '', 80);

  let source = utmSource;
  let medium = utmSource ? (utmMedium || '(none)') : '';

  if (!source && params.has('gclid')) {
    source = 'google';
    medium = 'cpc';
  } else if (!source && params.has('fbclid')) {
    source = 'facebook';
    medium = 'paid_social';
  } else if (!source && externalReferrer) {
    if (/(^|\.)google\./i.test(host)) {
      source = 'google';
      medium = 'organic';
    } else if (/(^|\.)(bing\.com|duckduckgo\.com|search\.yahoo\.com|yahoo\.com|ecosia\.org|yandex\.com)$/i.test(host)) {
      source = host.replace(/^www\./, '').split('.')[0];
      medium = 'organic';
    } else if (/(^|\.)(facebook\.com|instagram\.com|youtube\.com|youtu\.be|tiktok\.com|linkedin\.com|pinterest\.com|x\.com|t\.co)$/i.test(host)) {
      source = host.replace(/^www\./, '');
      medium = 'organic_social';
    } else {
      source = host;
      medium = 'referral';
    }
  } else if (!source) {
    source = 'direct';
    medium = '(none)';
  }

  const path = cleanPath(pageUrl.pathname) || '/';
  const timestamp = capturedAt || new Date().toISOString();
  return sanitizeTouch({
    source,
    medium,
    campaign: params.get('utm_campaign'),
    content: params.get('utm_content'),
    term: params.get('utm_term'),
    landing_page: path,
    referrer: externalReferrer ? host : null,
    captured_at: timestamp,
  });
}

export function getStorefrontAttribution() {
  if (typeof window === 'undefined') return null;
  try {
    return sanitizeStorefrontAttribution(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null'),
    );
  } catch {
    return null;
  }
}

function isSameAcquisition(left, right) {
  if (!left || !right) return false;
  return ['source', 'medium', 'campaign', 'content', 'term', 'referrer']
    .every((key) => (left[key] || '') === (right[key] || ''));
}

/**
 * Capture once per browser tab session so client-side route changes do not
 * overwrite the landing page. A new external or tagged visit can refresh
 * last-touch without replacing the visitor's original first-touch.
 */
export function captureStorefrontAttribution() {
  if (typeof window === 'undefined') return null;

  const existing = getStorefrontAttribution();
  const touch = buildStorefrontTouch({
    href: window.location.href,
    referrer: document.referrer,
  });
  if (!touch) return existing;

  let capturedThisSession = false;
  try {
    capturedThisSession = window.sessionStorage.getItem(SESSION_CAPTURE_KEY) === '1';
  } catch {
    // Continue with a fresh touch when session storage is unavailable.
  }

  if (capturedThisSession && existing) {
    const hasNewAcquisitionSignal = Boolean(
      touch.referrer
      || new URL(window.location.href).searchParams.has('utm_source')
      || new URL(window.location.href).searchParams.has('gclid')
      || new URL(window.location.href).searchParams.has('fbclid')
    );
    if (!hasNewAcquisitionSignal || isSameAcquisition(existing.last_touch, touch)) {
      return existing;
    }
  }

  const attribution = sanitizeStorefrontAttribution({
    first_touch: existing?.first_touch || touch,
    last_touch: touch,
  });
  if (!attribution) return existing;

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(attribution));
    window.sessionStorage.setItem(SESSION_CAPTURE_KEY, '1');
  } catch {
    // Return the in-memory value so checkout can still send it with this order.
  }

  return attribution;
}
