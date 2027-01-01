import {createAdminClient} from '@/lib/supabase-admin';
import Image from 'next/image'; import {notFound} from 'next/navigation'; import Link from 'next/link';
import {absoluteUrl, limitMetaText, safeJsonLd} from '@/lib/seo';
import {sanitizeCmsHtml} from '@/lib/sanitize-html';
import {isContentLiveForAvailableCategory} from '@/lib/available-content';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
export const dynamic='force-dynamic'; export const revalidate=0;
async function isPageLive(db, companyId, page){
 const [categories,products,mappings]=await Promise.all([
  db.from('website_categories').select('id,name,slug').eq('company_id',companyId).eq('is_active',true),
  db.from('website_products').select('id,slug,is_active,price').eq('company_id',companyId).eq('is_active',true).gt('price',0),
  db.from('website_product_categories').select('product_id,category_id').eq('company_id',companyId),
 ]);
 if(categories.error||products.error||mappings.error) return false;
 return isContentLiveForAvailableCategory(page,{
  categories:categories.data||[],products:products.data||[],mappings:mappings.data||[]
 },{keepUncategorized:true});
}
export default async function CmsPage({params}){const {slug}=await params;const db=createAdminClient();const {data:s}=await db.from('website_settings').select('company_id,website_name,phone,whatsapp_number,email,address,instagram_url,facebook_url,youtube_url,logo_url').eq('slug','pinkbox').eq('status','active').maybeSingle();if(!s)return notFound();const {data:p}=await db.from('website_pages').select('title,slug,content,image_url,seo_title,seo_description').eq('company_id',s.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();if(!p || !(await isPageLive(db,s.company_id,p)))return notFound();const html=sanitizeCmsHtml(p.content?.html||p.content?.body||'').replace(/<a\b[^>]*\bhref=(["'])https?:\/\/[^"']+\1[^>]*>([\s\S]*?)<\/a>/gi, '$2');const url=absoluteUrl(`/pages/${encodeURIComponent(p.slug)}`);const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:absoluteUrl('/')},{'@type':'ListItem',position:2,name:p.title,item:url}]};const webpage={'@context':'https://schema.org','@type':'WebPage',name:p.title,url,description:p.seo_description||undefined,image:p.image_url?[p.image_url]:undefined};const policyOrganization=slug==='shipping-policy'?{'@context':'https://schema.org','@type':'Organization','@id':absoluteUrl('/#organization'),name:s.website_name||'PinkBox',url:absoluteUrl('/'),'hasShippingService':{'@type':'ShippingService','@id':absoluteUrl('/pages/shipping-policy#standard-shipping'),name:'Standard shipping across India',description:'Standard shipping is free on every order across India, with no minimum order value. Orders are typically processed within 1–2 business days and standard delivery usually takes 3–7 business days after dispatch.',fulfillmentType:'https://schema.org/FulfillmentTypeDelivery',handlingTime:{'@type':'ServicePeriod',duration:{'@type':'QuantitativeValue',minValue:1,maxValue:2,unitCode:'DAY'}},shippingConditions:[{'@type':'ShippingConditions',shippingDestination:{'@type':'DefinedRegion',addressCountry:'IN'},shippingRate:{'@type':'MonetaryAmount',value:0,currency:'INR'},transitTime:{'@type':'ServicePeriod',duration:{'@type':'QuantitativeValue',minValue:3,maxValue:7,unitCode:'DAY'}}}]}}:slug==='refund-policy'?{'@context':'https://schema.org','@type':'Organization','@id':absoluteUrl('/#organization'),name:s.website_name||'PinkBox',url:absoluteUrl('/'),'hasMerchantReturnPolicy':{'@type':'MerchantReturnPolicy','@id':absoluteUrl('/pages/refund-policy#return-policy'),applicableCountry:'IN',merchantReturnLink:absoluteUrl('/pages/refund-policy')}}:null;
 const contactDigits=String(s.phone||'').replace(/\D/g,'');
 const contactLocalPhone=contactDigits.length>10?contactDigits.slice(-10):contactDigits;
 const contactWhatsappDigits=String(s.whatsapp_number||s.phone||'').replace(/\D/g,'');
 const contactLocalWhatsapp=contactWhatsappDigits.length>10?contactWhatsappDigits.slice(-10):contactWhatsappDigits;
 const contactPhoneHref=contactLocalPhone?'+91'+contactLocalPhone:'';
 const contactWhatsappHref=contactLocalWhatsapp?'https://wa.me/91'+contactLocalWhatsapp+'?text='+encodeURIComponent('Hi PinkBox, I need help with an order or product.'):'';
 return <div className="min-h-screen bg-background text-foreground"><ZipReferenceHeader settings={s}/><main className="min-h-screen bg-white text-gray-900"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(webpage)}}/>{policyOrganization&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(policyOrganization)}}/>}<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(crumbs)}}/><article className="mx-auto max-w-4xl px-5 py-14"><Link href="/" className="font-semibold text-[#d9295f]">← {s.website_name||'PinkBox'}</Link>{p.image_url&&<div className="mt-8 overflow-hidden rounded-3xl border border-gray-100 bg-gray-50 p-3"><Image src={p.image_url} alt={p.title} width={1200} height={900} sizes="(max-width: 768px) 100vw, 768px" className="block max-h-[560px] w-full object-contain"/></div>}<h1 className="mt-10 text-4xl font-bold md:text-5xl">{p.title}</h1>{slug==='baby-diaper-size-guide'&&<section aria-label="Shop 7 Soft baby diapers" className="mt-6 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-[#fff8fa] p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-gray-900">Ready to compare 7 Soft diaper packs?</p><p className="mt-1 text-sm text-gray-600">Browse current S, M, L and XL packs, piece counts, prices and availability.</p></div><Link href="/collections/baby-diapers" className="inline-flex w-fit shrink-0 items-center justify-center rounded-full bg-[#d9295f] px-5 py-3 text-sm font-semibold text-white">Shop 7 Soft baby diapers</Link></section>}<div className="prose prose-lg mt-8 max-w-none" dangerouslySetInnerHTML={{__html:html}}/>
 {slug==='contact-us'&&<section className="mt-10 rounded-3xl border border-gray-200 bg-[#fff8fa] p-6" aria-labelledby="pinkbox-contact-options"><h2 id="pinkbox-contact-options" className="text-2xl font-bold text-gray-900">Contact PinkBox</h2><p className="mt-2 text-sm leading-6 text-gray-700">For product questions, order support or delivery enquiries, contact PinkBox using the options below.</p><div className="mt-5 flex flex-wrap gap-3">{contactPhoneHref&&<a href={'tel:'+contactPhoneHref} className="rounded-full bg-[#d9295f] px-5 py-3 text-sm font-semibold text-white">Call {s.phone}</a>}{contactWhatsappHref&&<a href={contactWhatsappHref} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#25D366] px-5 py-3 text-sm font-semibold text-[#168B45]">WhatsApp PinkBox</a>}</div>{s.address&&<p className="mt-4 text-sm text-gray-600">Location: {s.address}</p>}</section>}
 </article></main><ZipReferenceFooter settings={s}/></div>}
export async function generateMetadata({ params }) {
  const { slug } = await params;
  const db = createAdminClient();
  const { data: settings } = await db.from('website_settings').select('company_id,website_name').eq('slug', 'pinkbox').eq('status', 'active').maybeSingle();
  if (!settings) return {};
  const { data: page } = await db.from('website_pages').select('title,slug,content,seo_title,seo_description,seo_keywords,image_url').eq('company_id', settings.company_id).eq('slug', slug).eq('is_published', true).maybeSingle();
  if (!page || !(await isPageLive(db, settings.company_id, page))) {
    return { title: settings.website_name || 'PinkBox', robots: { index: false, follow: false } };
  }
  const canonical = '/pages/' + encodeURIComponent(slug);
  const isBabyDiaperGuide = slug === 'baby-diaper-size-guide';
  const savedTitle = String(page.seo_title || page.title || '').trim();
  const savedDescription = String(page.seo_description || '').trim();
  const title = isBabyDiaperGuide && (!page.seo_title || savedTitle === 'Baby Diaper Size Guide: S, M, L & XL | PinkBox')
    ? 'Baby Diaper Size Guide & Chart | PinkBox'
    : savedTitle;
  const description = isBabyDiaperGuide && (!savedDescription || savedDescription === 'Compare S, M, L and XL baby diaper sizes, check a comfortable fit and compare 7 Soft Jumbo, Maha Jumbo and Premium pack counts.')
    ? "Compare 7 Soft baby diaper sizes S, M, L and XL, pack counts and fit tips. Check your baby's weight against the range printed on each pack."
    : savedDescription;
  const metaTitle = limitMetaText(title, 60);
  const metaDescription = description ? limitMetaText(description, 160) : undefined;
  const keywords = page.seo_keywords ? page.seo_keywords.split(',').map((keyword) => keyword.trim()).filter(Boolean) : undefined;
  const images = page.image_url ? [page.image_url] : undefined;
  return {
    title: metaTitle,
    description: metaDescription,
    keywords,
    alternates: { canonical },
    openGraph: { title: metaTitle, description: metaDescription, url: canonical, type: 'website', images },
    twitter: { card: 'summary_large_image', title: metaTitle, description: metaDescription, images },
  };
}
