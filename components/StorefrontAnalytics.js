'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { captureStorefrontAttribution } from '@/lib/analytics';

const PRODUCTION_HOST = (() => {
  try {
    return new URL(
      process.env.NEXT_PUBLIC_SITE_URL || 'https://mypinkbox.vercel.app'
    ).hostname.toLowerCase();
  } catch {
    return 'mypinkbox.vercel.app';
  }
})();


const TRAFFIC_VISITOR_KEY='pinkbox_traffic_visitor_v1';
const TRAFFIC_SESSION_KEY='pinkbox_traffic_session_v1';
const TRAFFIC_SOURCE_KEY='pinkbox_traffic_source_v1';
const TRAFFIC_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function createTrafficId(){try{return window.crypto.randomUUID()}catch{return null}}
function getTrafficId(storage,key){
 try{const value=storage.getItem(key);if(TRAFFIC_UUID.test(value||''))return value;const next=createTrafficId();if(next)storage.setItem(key,next);return next}catch{return createTrafficId()}
}
function isPublicTrafficPath(path){
 return typeof path==='string'&&path.startsWith('/')&&!/^\\/(admin|website|login|account|checkout|order-confirmation|order-tracking)(\\/|$)/i.test(path);
}
function getTrafficSource(){
 try{
  const params=new URLSearchParams(window.location.search);let source=params.get('utm_source'),medium=params.get('utm_medium');
  if(!source&&params.has('gclid')){source='google';medium=medium||'cpc'}
  if(!source&&params.has('fbclid')){source='facebook';medium=medium||'paid_social'}
  if(!source){const saved=JSON.parse(window.sessionStorage.getItem(TRAFFIC_SOURCE_KEY)||'null');if(saved?.source)return saved;
   const host=document.referrer?new URL(document.referrer).hostname.toLowerCase():'';
   if(host&&host!==window.location.hostname.toLowerCase()){
    source=host;medium='referral';
    if(/(^|\\.)google\\./i.test(host)||/(^|\\.)bing\\./i.test(host))medium='organic';
    if(/(^|\\.)(facebook|instagram)\\.com$/i.test(host))medium='social';
   }else{source='direct';medium='(none)'}
  }
  const result={source:String(source).slice(0,120),medium:String(medium||'(none)').slice(0,120)};
  window.sessionStorage.setItem(TRAFFIC_SOURCE_KEY,JSON.stringify(result));return result;
 }catch{return{source:'direct',medium:'(none)'}}
}
function sendTrafficEvent(eventType,pagePath,extra={}){
 if(typeof window==='undefined'||!isPublicTrafficPath(pagePath))return;
 const visitorId=getTrafficId(window.localStorage,TRAFFIC_VISITOR_KEY),sessionId=getTrafficId(window.sessionStorage,TRAFFIC_SESSION_KEY);
 if(!visitorId||!sessionId)return;
 let referrerHost=null;
 try{const ref=document.referrer?new URL(document.referrer):null;if(ref&&ref.hostname.toLowerCase()!==window.location.hostname.toLowerCase())referrerHost=ref.hostname.toLowerCase().slice(0,253)}catch{}
 const source=getTrafficSource();
 fetch('/api/storefront/traffic',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({
  event_type:eventType,visitor_id:visitorId,session_id:sessionId,page_path:pagePath.split(/[?#]/)[0].slice(0,300),
  target_label:extra.targetLabel||null,target_path:extra.targetPath||null,referrer_host:referrerHost,source:source.source,medium:source.medium
 })}).catch(()=>{});
}

export default function StorefrontAnalytics() {
  const pathname = usePathname();
  const previousPath = useRef(null);
  const [ids, setIds] = useState(null);
  const isAdmin = pathname?.startsWith('/admin')
    || pathname?.startsWith('/website')
    || pathname?.startsWith('/login');
  const isProductionHost = typeof window !== 'undefined'
    && window.location.hostname.toLowerCase() === PRODUCTION_HOST;

  useEffect(() => {
    if (!isAdmin && isProductionHost) captureStorefrontAttribution();
  }, [isAdmin, isProductionHost]);

  useEffect(() => {
    if (isAdmin || !isProductionHost || !pathname || !isPublicTrafficPath(pathname)) return;
    sendTrafficEvent('page_view', pathname);
  }, [isAdmin, isProductionHost, pathname]);

  useEffect(() => {
    if (isAdmin || !isProductionHost) return;
    const handleClick = (event) => {
      const element = event.target instanceof Element ? event.target.closest('a,button,[role="button"]') : null;
      if (!element || element.closest('[data-analytics-ignore]') || element.disabled || element.getAttribute('aria-disabled') === 'true') return;
      const label = String(element.getAttribute('data-analytics-label') || element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '')
        .replace(/[\\u0000-\\u001f\\u007f]/g,' ').replace(/\\s+/g,' ').trim().slice(0,120);
      if (!label) return;
      let targetPath = null;
      if (element.tagName === 'A' && element.href) {
        try {
          const target = new URL(element.href, window.location.href);
          targetPath = target.origin === window.location.origin ? target.pathname.slice(0,300) : `external:${target.hostname.toLowerCase()}`.slice(0,300);
        } catch {}
      }
      sendTrafficEvent(element.tagName === 'A' ? 'link_click' : 'button_click', window.location.pathname, { targetLabel: label, targetPath });
    };
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [isAdmin, isProductionHost]);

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
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${ids.pixel}');fbq('track','PageView');const pending=window.__pinkboxMetaEventQueue||[];pending.forEach(([eventName,eventParams])=>fbq('track',eventName,eventParams));window.__pinkboxMetaEventQueue=[];`}
        </Script>
      )}
    </>
  );
}
