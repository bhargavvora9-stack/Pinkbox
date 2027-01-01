import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStorefrontTouch,
  sanitizeStorefrontAttribution,
  captureStorefrontAttribution,
} from '../lib/storefront-attribution.js';

test('classifies Google referrers as organic search', () => {
  const touch = buildStorefrontTouch({
    href: 'https://mypinkbox.vercel.app/shop',
    referrer: 'https://www.google.co.in/search?q=sanitary+pads',
    capturedAt: '2027-01-01T08:00:00.000Z',
  });

  assert.equal(touch.source, 'google');
  assert.equal(touch.medium, 'organic');
  assert.equal(touch.referrer, 'www.google.co.in');
  assert.equal(touch.landing_page, '/shop');
});

test('preserves campaign tags and strips query strings from landing pages', () => {
  const touch = buildStorefrontTouch({
    href: 'https://mypinkbox.vercel.app/products/pads?utm_source=whatsapp&utm_medium=organic_social&utm_campaign=winter&utm_content=story&utm_term=xxl',
    capturedAt: '2027-01-01T08:00:00.000Z',
  });

  assert.equal(touch.source, 'whatsapp');
  assert.equal(touch.medium, 'organic_social');
  assert.equal(touch.campaign, 'winter');
  assert.equal(touch.content, 'story');
  assert.equal(touch.term, 'xxl');
  assert.equal(touch.landing_page, '/products/pads');
});

test('classifies direct visits and ad click IDs without guessing a campaign', () => {
  const direct = buildStorefrontTouch({ href: 'https://mypinkbox.vercel.app/shop' });
  const googleAds = buildStorefrontTouch({ href: 'https://mypinkbox.vercel.app/shop?gclid=test-click' });
  const metaAds = buildStorefrontTouch({ href: 'https://mypinkbox.vercel.app/shop?fbclid=test-click' });

  assert.deepEqual([direct.source, direct.medium], ['direct', '(none)']);
  assert.deepEqual([googleAds.source, googleAds.medium], ['google', 'cpc']);
  assert.deepEqual([metaAds.source, metaAds.medium], ['facebook', 'paid_social']);
});

test('server sanitizer accepts only bounded attribution fields', () => {
  const result = sanitizeStorefrontAttribution({
    first_touch: {
      source: 'GOOGLE',
      medium: 'ORGANIC',
      landing_page: '//evil.example/path',
      referrer: 'google.com?token=secret',
      campaign: '  Winter   Campaign  ',
      customer_email: 'private@example.com',
    },
    last_touch: {
      source: 'direct',
      medium: '(none)',
      landing_page: '/checkout?customer=private',
    },
    unexpected: { personal_data: 'discard' },
  });

  assert.deepEqual(result.first_touch.landing_page, undefined);
  assert.deepEqual(result.first_touch.referrer, undefined);
  assert.deepEqual(result.first_touch.campaign, 'Winter Campaign');
  assert.equal('customer_email' in result.first_touch, false);
  assert.equal('unexpected' in result, false);
  assert.equal(result.last_touch.landing_page, '/checkout');
});

test('first touch stays fixed while a new external campaign refreshes last touch', () => {
  const memory = new Map();
  const session = new Map();
  globalThis.window = {
    location: { href: 'https://mypinkbox.vercel.app/shop?utm_source=direct-mail&utm_medium=offline' },
    localStorage: {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
    },
    sessionStorage: {
      getItem: (key) => session.get(key) ?? null,
      setItem: (key, value) => session.set(key, value),
    },
  };
  globalThis.document = { referrer: '' };

  try {
    const first = captureStorefrontAttribution();
    window.location.href = 'https://mypinkbox.vercel.app/shop?utm_source=whatsapp&utm_medium=referral';
    document.referrer = 'https://mypinkbox.vercel.app/';
    const sameSessionInternalVisit = captureStorefrontAttribution();

    assert.equal(sameSessionInternalVisit.last_touch.source, 'direct-mail');

    document.referrer = 'https://www.google.co.in/';
    const externalVisit = captureStorefrontAttribution();
    assert.equal(externalVisit.first_touch.source, 'direct-mail');
    assert.equal(externalVisit.last_touch.source, 'whatsapp');

    session.clear();
    window.location.href = 'https://mypinkbox.vercel.app/shop';
    document.referrer = '';
    const newDirectSession = captureStorefrontAttribution();
    assert.equal(newDirectSession.first_touch.source, 'direct-mail');
    assert.equal(newDirectSession.last_touch.source, 'direct');
    assert.equal(first.first_touch.source, 'direct-mail');
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});
