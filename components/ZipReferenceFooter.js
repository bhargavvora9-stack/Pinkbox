'use client';
import { useEffect, useState } from 'react';
const EMPTY_SETTINGS = Object.freeze({});
import Link from 'next/link';
import { Flower2, Mail, MapPin, Phone, MessageCircle } from 'lucide-react';

const LINKS = [
 {title:'Shop',items:[{label:'All Products',href:'/shop'},{label:'Sanitary Pads',href:'/collections/sanitary-pads'},{label:'Baby Diapers',href:'/collections/baby-diapers'},{label:'Your Cart',href:'/cart'},{label:'Track Order',href:'/track-order'},{label:'Bulk Orders',href:'/#contact'}]},
 {title:'Company',items:[{label:'About Us',href:'/about'},{label:'Blog',href:'/blog'},{label:'FAQ',href:'/faq'},{label:'Contact',href:'/#contact'}]},
 {title:'Support',items:[{label:'Shipping Policy',href:'/pages/shipping-policy'},{label:'Returns & Refunds',href:'/pages/refund-policy'},{label:'Privacy Policy',href:'/pages/privacy-policy'},{label:'Terms of Service',href:'/pages/terms-conditions'},{label:'Dealer Enquiry',href:'/#contact'}]},
];

function isUnavailableCollectionItem(item){
 const href=String(item?.href||item?.url||'').trim();
 const path=href.replace(/^https?:\/\/(?:www\.)?mypinkbox\.vercel\.app/i,'').split(/[?#]/,1)[0].replace(/\/+$/,'')||'/';
 const label=String(item?.label||item?.title||'').trim().toLowerCase();
 return path==='/collections/bags'||path==='/hand-bags'||path==='/collections/tote-bags'||label==='tote bags';
}

function SocialIcon({name}){
 if(name==='Instagram') return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>;
 if(name==='Facebook') return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><path d="M13.4 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.5 1.6-1.5h1.7V3.1c-.3 0-1.4-.1-2.7-.1-2.7 0-4.6 1.6-4.6 4.8v1.8H6.6v3.2h2.8V21h4z"/></svg>;
 return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none"><rect x="2.5" y="5.2" width="19" height="13.6" rx="4" fill="currentColor"/><path d="M10 8.8v6.4l5.4-3.2L10 8.8z" fill="white"/></svg>;
}

export default function ZipReferenceFooter({settings=EMPTY_SETTINGS}){
 const [siteSettings,setSiteSettings]=useState(settings||{});
 const [footerData,setFooterData]=useState(null);
 useEffect(()=>{
  let active=true;
  fetch('/api/storefront/settings',{cache:'no-store'})
   .then(response=>response.ok?response.json():null)
   .then(data=>{if(active&&data){if(data.settings)setSiteSettings({...settings,...data.settings});setFooterData(data.footer||null)}})
   .catch(()=>{});
  return ()=>{active=false};
 },[settings]);
 const currentSettings=siteSettings||settings||{};
 const configuredPhone=String(currentSettings.phone||'').trim();
 const configuredPhoneDigits=configuredPhone.replace(/\D/g,'');
 const configuredLocalPhone=configuredPhoneDigits.length>10?configuredPhoneDigits.slice(-10):configuredPhoneDigits;
 const phone=configuredLocalPhone==='6358218366'||!configuredLocalPhone?'9574652000':configuredPhone;
 const phoneDigits=phone.replace(/\D/g,'');
 const phoneHref=phoneDigits.length===10?'+91'+phoneDigits:phoneDigits.length===12&&phoneDigits.startsWith('91')?'+'+phoneDigits:phone.trim().startsWith('+')?'+'+phoneDigits:phoneDigits?'+'+phoneDigits:'';
 const storedEmail=String(currentSettings.email||'').trim();
 const emailParts=storedEmail.split('@');
 const emailDomain=(emailParts[1]||'').toLowerCase();
 const isLegacyEmail=storedEmail.toLowerCase()==['24caresurat',['gmail','com'].join('.')].join('@');
 const email= !isLegacyEmail && emailParts.length===2
  && /^[^\s@]+$/.test(emailParts[0])
  && /^[^\s@]+\.[^\s@]+$/.test(emailDomain)
  && !/(^|\.)vercel\.app$/.test(emailDomain)
  && emailDomain!=='example.com'
  ? storedEmail
  : '';
 const address=String(currentSettings.address||'').trim().replace(/\s+,/g, ',').replace(/,\s*/g, ', ');
 const name=currentSettings.website_name||'PinkBox';
 const configuredWhatsapp=String(currentSettings.whatsapp_number||currentSettings.phone||'').replace(/\D/g,'');
 const configuredLocalWhatsapp=configuredWhatsapp.length>10?configuredWhatsapp.slice(-10):configuredWhatsapp;
 const whatsappRaw=configuredLocalWhatsapp==='6358218366'||!configuredLocalWhatsapp?phoneDigits:configuredWhatsapp;
 const whatsappNumber=whatsappRaw.length===10?'91'+whatsappRaw:whatsappRaw.length===12&&whatsappRaw.startsWith('91')?whatsappRaw:whatsappRaw.startsWith('0')&&whatsappRaw.length===11?whatsappRaw.slice(1):whatsappRaw;
 const whatsappUrl=whatsappNumber?'https://wa.me/'+whatsappNumber+'?text='+encodeURIComponent('Hello PinkBox, I need help with an order.') : null;
 const configuredSocial=footerData?.social_links||{};
 const socialLinks=[
  {url:configuredSocial.Instagram||configuredSocial.instagram||currentSettings.instagram_url,label:'Instagram'},
  {url:configuredSocial.Facebook||configuredSocial.facebook||currentSettings.facebook_url,label:'Facebook'},
  {url:configuredSocial.YouTube||configuredSocial.youtube||currentSettings.youtube_url,label:'YouTube'},
 ].filter((item)=>item.url);
 const policyDestinations={
  '/policies/shipping':'/pages/shipping-policy',
  '/policies/shipping-policy':'/pages/shipping-policy',
  '/policies/returns':'/pages/refund-policy',
  '/policies/return':'/pages/refund-policy',
  '/policies/refunds':'/pages/refund-policy',
  '/policies/refund-policy':'/pages/refund-policy',
  '/policies/privacy':'/pages/privacy-policy',
  '/policies/privacy-policy':'/pages/privacy-policy',
  '/policies/terms':'/pages/terms-conditions',
  '/policies/terms-of-service':'/pages/terms-conditions',
  '/policies/terms-conditions':'/pages/terms-conditions',
 };
 const footerColumns=(Array.isArray(footerData?.columns)&&footerData.columns.length?footerData.columns:LINKS).map((column)=>({
  ...column,
  items:(Array.isArray(column?.items)?column.items:[]).filter((item)=>!isUnavailableCollectionItem(item)).map((item)=>{
   const label=String(item?.label||item?.title||'').trim().toLowerCase();
   const href=String(item?.href||item?.url||'').trim();
   const hrefPath=href.split(/[?#]/,1)[0].replace(/\/+$/,'');
   const normalizedHref=hrefPath.startsWith('/policies/')
    ? policyDestinations[hrefPath]||'/pages/'+hrefPath.slice('/policies/'.length)
    : href;
   return label==='contact'||normalizedHref==='/#contact'?{...item,href:'/contact'}:{...item,href:normalizedHref};
  }),
 }));
 const copyright=`© ${new Date().getFullYear()} PinkBox. All rights reserved.`;
 return (
  <footer className="border-t border-border bg-secondary/40">
   <div className="container mx-auto grid gap-10 px-4 py-14 md:grid-cols-2 lg:grid-cols-5">
    <div className="lg:col-span-2">
     <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-brand text-primary-foreground"><Flower2 className="h-5 w-5"/></span><span className="font-display text-xl font-semibold text-foreground">PinkBox</span></div>
     <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">Everyday hygiene and baby care essentials, selected with quality and comfort in mind. Explore sanitary pads and baby diapers for everyday needs.</p>
     <div className="mt-5 space-y-2 text-sm text-muted-foreground">
      {phone && <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p className="flex items-center gap-2"><Phone className="h-4 w-4 text-primary"/><a href={'tel:' + phoneHref} className="transition-colors hover:text-primary">{phone}</a></p>{whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-[#168B45] transition-colors hover:underline"><MessageCircle className="h-4 w-4"/>WhatsApp</a>}</div>}
      {email && <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-primary"/>{email}</p>}
      {address && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary"/>{address}</p>}
     </div>
     {socialLinks.length>0 && <div className="mt-5 flex items-center gap-3" aria-label="Social media links">
      {socialLinks.map(({url,label})=><a key={label} href={url} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><SocialIcon name={label}/></a>)}
     </div>}
    </div>
    {footerColumns.map((col,index)=><div key={col.id||col.title||index}><h2 className="text-sm font-semibold tracking-wide text-foreground uppercase">{col.title}</h2><ul className="mt-4 space-y-2.5">{(col.items||[]).map((item,itemIndex)=><li key={item.id||item.label||itemIndex}><Link href={item.href||item.url||'/'} className="text-sm text-muted-foreground transition-colors hover:text-primary">{item.label||item.title||'Link'}</Link></li>)}</ul></div>)}
   </div>
   <div className="border-t border-border"><div className="container mx-auto flex flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row"><p>{copyright}</p><p>Care essentials for women, babies and families.</p></div></div>
   {whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" aria-label="Chat with PinkBox on WhatsApp" title="Chat with PinkBox on WhatsApp" className="fixed bottom-24 right-4 z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 md:bottom-6"><MessageCircle className="h-7 w-7" /></a>}
  </footer>
 );
}
