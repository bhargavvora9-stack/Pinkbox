'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { getOrCreatePinkboxIdentity, getPinkboxAttribution, trackMetaPixelEvent } from '@/lib/analytics';

// Use the canonical production hostname directly. A stale NEXT_PUBLIC_SITE_URL
// value must not silently disable first-party tracking on the live domain.
const PRODUCTION_HOST = 'mypinkbox.vercel.app';


function cleanTrafficText(value, maxLength = 120) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function sendTrafficEvent(eventType, pagePath, target = {}) {
  const identity = getOrCreatePinkboxIdentity();
  if (!identity || typeof window === 'undefined') return;
  const attribution = getPinkboxAttribution();

  const currentTouch = attribution?.current_touch || {};
  const referrerHost = cleanTrafficText(currentTouch.referrer_host || '', 253).toLowerCase();
  const source = cleanTrafficText(currentTouch.source || 'direct', 80)
    .toLowerCase().replace(/[^a-z0-9_.-]/g, '') || 'direct';
  const medium = cleanTrafficText(currentTouch.medium || '(none)', 80)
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
  const previousTrafficPath = useRef(null);
  const [ids, setIds] = useState(null);
  const isAdmin = pathname?.startsWith('/admin')
    || pathname?.startsWith('/website')
    || pathname?.startsWith('/login');
  const isProductionHost = typeof window !== 'undefined'
    && window.location.hostname.toLowerCase() === PRODUCTION_HOST;

  useEffect(() => {
    // Never send local development or Vercel preview activity to production
    // analytics. This also avoids loading store settings solely for tracking.
    if (isAdmin || !isProductionHost) return;

    fetch('/api/storefront', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        const s = j?.settings || {};
        setIds({ ga4: s.ga4_measurement_id || '', pixel: s.meta_pixel_id || '' });
      })
      .catch(() => {});
  }, [isAdmin, isProductionHost]);

  useEffect(() => {
    if (isAdmin || !isProductionHost || !ids || !pathname) return;

    if (previousPath.current === null) {
      previousPath.current = pathname;
      return;
    }

    if (previousPath.current !== pathname) {
      // Keep SPA route views aligned across both analytics platforms.
      if (ids.ga4 && typeof window.gtag === 'function') {
        window.gtag('event', 'page_view', {
          page_location: window.location.href,
          page_path: pathname,
        });
      }
      if (ids.pixel) {
        trackMetaPixelEvent('PageView');
      }
      previousPath.current = pathname;
    }
  }, [isAdmin, isProductionHost, ids, pathname]);


  useEffect(() => {
    if (isAdmin || !isProductionHost || !pathname) {
      previousTrafficPath.current = null;
      return;
    }
    if (previousTrafficPath.current === pathname) return;
    previousTrafficPath.current = pathname;
    sendTrafficEvent('page_view', pathname);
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
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${ids.ga4}');window.__pinkboxGa4Ready=true;(function(){var pending=window.__pinkboxGa4EventQueue;if(Array.isArray(pending)){pending.forEach(function(item){if(item&&typeof item.event==='string')gtag('event',item.event,item.params||{});});window.__pinkboxGa4EventQueue=[];}})();`}
          </Script>
        </>
      )}
      {ids.pixel && (
        <Script id="meta-pixel-init" strategy="afterInteractive">
          {`(function(w,d){
            var pixelId='${ids.pixel}';
            if(typeof w.fbq!=='function'){
              !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(w,d,'script','https://connect.facebook.net/en_US/fbevents.js');
            }
            w.__pinkboxMetaPixelId=pixelId;
            w.__pinkboxMetaPixelReady=false;
            w.__pinkboxMetaPixelInitialized=w.__pinkboxMetaPixelInitialized||{};
            if(!w.__pinkboxMetaPixelInitialized[pixelId]){
              w.fbq('init',pixelId);
              w.__pinkboxMetaPixelInitialized[pixelId]=true;
              w.fbq('track','PageView');
            }
            w.__pinkboxMetaPixelReady=true;
            var pending=w.__pinkboxMetaEventQueue;
            if(Array.isArray(pending)){
              pending.forEach(function(item){
                if(item&&typeof item.event==='string'){
                  w.fbq('track',item.event,item.params||{});
                }
              });
              w.__pinkboxMetaEventQueue=[];
            }
          })(window,document);`}
        </Script>
      )}
    </>
  );
}
