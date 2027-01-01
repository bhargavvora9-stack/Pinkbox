'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { trackMetaPageView } from '@/lib/analytics';
import { captureStorefrontAttribution, getStorefrontAttribution } from '@/lib/storefront-attribution';

// Use the canonical production hostname directly. A stale NEXT_PUBLIC_SITE_URL
// value must not silently disable first-party tracking on the live domain.
const PRODUCTION_HOST = 'mypinkbox.vercel.app';


function createTrafficUuid() {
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

function getTrafficIdentity(identityRef) {
  if (identityRef.current) return identityRef.current;
  try {
    const visitorKey = 'pinkbox_visitor_id_v1';
    const sessionKey = 'pinkbox_session_id_v1';
    let visitorId = window.localStorage.getItem(visitorKey);
    let sessionId = window.sessionStorage.getItem(sessionKey);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId || '')) {
      visitorId = createTrafficUuid();
      if (visitorId) window.localStorage.setItem(visitorKey, visitorId);
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId || '')) {
      sessionId = createTrafficUuid();
      if (sessionId) window.sessionStorage.setItem(sessionKey, sessionId);
    }
    if (!visitorId || !sessionId) return null;
    identityRef.current = { visitorId, sessionId };
    return identityRef.current;
  } catch {
    return null;
  }
}

function cleanTrafficText(value, maxLength = 120) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function sendTrafficEvent(identityRef, eventType, pagePath, target = {}) {
  const identity = getTrafficIdentity(identityRef);
  if (!identity || typeof window === 'undefined') return;

  const attribution = captureStorefrontAttribution() || getStorefrontAttribution();
  const lastTouch = attribution?.last_touch;
  let referrerHost = lastTouch?.referrer || '';
  if (!referrerHost) {
    try {
      const candidate = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : '';
      if (candidate && candidate !== window.location.hostname.toLowerCase()) referrerHost = candidate;
    } catch {
      referrerHost = '';
    }
  }

  const params = new URLSearchParams(window.location.search);
  const source = cleanTrafficText(lastTouch?.source || params.get('utm_source') || (referrerHost || 'direct'), 80)
    .toLowerCase().replace(/[^a-z0-9_.-]/g, '') || 'direct';
  const medium = cleanTrafficText(lastTouch?.medium || params.get('utm_medium') || (referrerHost ? 'referral' : '(none)'), 80)
    .toLowerCase().replace(/[^a-z0-9_.()-]/g, '') || '(none)';

  fetch('/api/storefront/traffic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      visitor_id: identity.visitorId,
      session_id: identity.sessionId,
      event_type: eventType,
      page_path: pagePath,
      target_label: target.label || null,
      target_path: target.path || null,
      referrer_host: referrerHost || null,
      source,
      medium,
    }),
  }).then((response) => {
    if (!response.ok) {
      console.warn('PinkBox traffic tracking rejected:', response.status);
    }
  }).catch((error) => {
    console.warn('PinkBox traffic tracking request failed:', error?.message || 'Network error');
  });
}

export default function StorefrontAnalytics() {
  const pathname = usePathname();
  const previousPath = useRef(null);
  const previousMetaPath = useRef(null);
  const previousTrafficPath = useRef(null);
  const trafficIdentity = useRef(null);
  const [ids, setIds] = useState(null);
  const isAdmin = pathname?.startsWith('/admin')
    || pathname?.startsWith('/website')
    || pathname?.startsWith('/login')
    || pathname === '/account'
    || pathname?.startsWith('/account/');
  const isProductionHost = typeof window !== 'undefined'
    && window.location.hostname.toLowerCase() === PRODUCTION_HOST;

  useEffect(() => {
    // Never send local development or Vercel preview activity to production
    // analytics. This also avoids loading store settings solely for tracking.
    if (isAdmin || !isProductionHost) return;

    fetch('/api/storefront/analytics-config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        setIds({ ga4: j?.ga4_measurement_id || '', pixel: j?.meta_pixel_id || '' });
      })
      .catch(() => {});
  }, [isAdmin, isProductionHost]);

  useEffect(() => {
    if (isAdmin || !isProductionHost || !ids?.pixel || !pathname) return;

    if (previousMetaPath.current === null) {
      previousMetaPath.current = pathname;
      return;
    }

    if (previousMetaPath.current !== pathname) {
      trackMetaPageView();
      previousMetaPath.current = pathname;
    }
  }, [isAdmin, isProductionHost, ids?.pixel, pathname]);

  useEffect(() => {
    if (isAdmin || !isProductionHost || !ids?.ga4 || !pathname) return;

    if (previousPath.current === null) {
      previousPath.current = pathname;
      return;
    }

    if (previousPath.current !== pathname) {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'page_view', {
          page_location: window.location.href,
          page_path: pathname,
        });
      }
      previousPath.current = pathname;
    }
  }, [isAdmin, isProductionHost, ids?.ga4, pathname]);


  useEffect(() => {
    if (isAdmin || !isProductionHost || !pathname) {
      previousTrafficPath.current = null;
      return;
    }
    if (previousTrafficPath.current === pathname) return;
    previousTrafficPath.current = pathname;
    sendTrafficEvent(trafficIdentity, 'page_view', pathname);
  }, [isAdmin, isProductionHost, pathname]);

  useEffect(() => {
    if (isAdmin || !isProductionHost) return;

    const handleDocumentClick = (event) => {
      const clicked = event.target instanceof Element
        ? event.target.closest('a[href],button,[role="button"],input[type="submit"],input[type="button"]')
        : null;
      if (!clicked || clicked.disabled || clicked.getAttribute('aria-disabled') === 'true') return;
      if (clicked.closest('[data-traffic-ignore="true"]')) return;

      const isLink = clicked.tagName === 'A' && clicked.getAttribute('role') !== 'button';
      let targetPath = null;
      const href = clicked.getAttribute('href');
      if (href) {
        try {
          const url = new URL(href, window.location.origin);
          if (url.protocol === 'http:' || url.protocol === 'https:') {
            targetPath = url.origin === window.location.origin
              ? url.pathname
              : url.hostname + url.pathname;
          }
        } catch {
          targetPath = null;
        }
      }

      const label = cleanTrafficText(
        clicked.getAttribute('aria-label')
          || clicked.getAttribute('title')
          || clicked.innerText
          || clicked.textContent
          || clicked.getAttribute('name')
          || '',
        120,
      );

      sendTrafficEvent(
        trafficIdentity,
        isLink ? 'link_click' : 'button_click',
        pathname || '/',
        { label, path: targetPath ? cleanTrafficText(targetPath, 500) : null },
      );
    };

    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, [isAdmin, isProductionHost, pathname]);

  if (isAdmin || !isProductionHost || !ids || (!ids.ga4 && !ids.pixel)) return null;

  return (
    <>
      {ids.ga4 && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.ga4)}`}
            strategy="afterInteractive"
          />
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${ids.ga4}');`}
          </Script>
        </>
      )}
      {ids.pixel && (
        <Script id="meta-pixel-init" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${ids.pixel}');fbq('track','PageView');var q=Array.isArray(window.__pinkboxMetaEventQueue)?window.__pinkboxMetaEventQueue:[];window.__pinkboxMetaEventQueue=[];q.forEach(function(e){if(e&&typeof e.eventName==='string')fbq('track',e.eventName,e.payload||{});});`}
        </Script>
      )}
    </>
  );
}
