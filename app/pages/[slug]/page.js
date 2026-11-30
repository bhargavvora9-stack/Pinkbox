import {createAdminClient} from '@/lib/supabase-admin';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter'; import {notFound} from 'next/navigation'; import Link from 'next/link';
import {absoluteUrl, safeJsonLd} from '@/lib/seo';
import {sanitizeCmsHtml} from '@/lib/sanitize-html';
import {isContentLiveForAvailableCategory} from '@/lib/available-content';
import {filterAvailableProducts} from '@/lib/product-availability';
import Image from 'next/image';
export const dynamic='force-dynamic'; export const revalidate=0;
function linkFirstUnlinkedPhrase(html, phrase, href) {
 const parts = String(html || '').split(/(<[^>]*>)/g);
 const phraseLower = phrase.toLowerCase();
 let insideAnchor = false;
 let linked = false;

 return parts.map((part) => {
  if (part.startsWith('<')) {
   const tag = part.toLowerCase();
   if (tag.startsWith('<a ') || tag === '<a>' || tag.startsWith('<a\n')) insideAnchor = true;
   if (tag.startsWith('</a')) insideAnchor = false;
   return part;
  }
  if (insideAnchor || linked) return part;
  const index = part.toLowerCase().indexOf(phraseLower);
  if (index < 0) return part;
  linked = true;
  return part.slice(0, index) +
   '<a href="' + href + '">' + part.slice(index, index + phrase.length) + '</a>' +
   part.slice(index + phrase.length);
 }).join('');
}



function DiaperSizeEducation() {
 const rows = [
  {size:'S',pack:'PinkBox lists 40 / 78 pcs',weight:'Approx. 3–8 kg. The 7 Soft 42-piece S listing says 4–8 kg; another S listing says 3–8 kg. Check the exact pack label.',capacity:'400 ± 30 ml (manufacturer listing for the 42-piece S reference).'},
  {size:'M',pack:'PinkBox lists 34 / 72 pcs',weight:'Approx. 5–11 kg (7 Soft M product listing; the manufacturer M 34-piece listing does not print a kg range).',capacity:'360 ± 30 ml (manufacturer listing for the 34-piece M reference).'},
  {size:'L',pack:'PinkBox lists 30 / 62 pcs',weight:'Approx. 9–14 kg (7 Soft L30 product listing). Check the exact pack label and fit.',capacity:'400 ± 30 ml (manufacturer listing for the 30-piece L reference).'},
  {size:'XL',pack:'PinkBox lists 24 / 56 pcs',weight:'13 kg and above (7 Soft XL listing for a separate pack size); the listing gives no upper limit. Check the exact pack label and fit.',capacity:'500 ± 30 ml (manufacturer listing for the 26-piece XL reference).'},
 ];
 return (
  <section className="mt-12 space-y-6">
   <div className="rounded-[1.8rem] border border-[#d9295f]/15 bg-gradient-to-br from-[#fff5f8] via-card to-[#f8f5ff] p-5 shadow-sm sm:p-7 dark:from-[#2a1720] dark:via-card dark:to-[#211a2b]">
    <div className="flex flex-wrap items-center justify-between gap-3">
     <div>
      <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">Size & absorbency reference</div>
      <h2 className="mt-2 text-2xl font-bold tracking-tight">7 Soft diaper size guide</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Use the baby's current weight and the exact pack's printed size chart first. The age and ml figures below are manufacturer catalogue references, not a guarantee for every pack.</p>
     </div>
     <div className="rounded-2xl bg-[#d9295f]/10 px-4 py-3 text-center">
      <div className="text-2xl font-black text-[#d9295f]">S · M · L · XL</div>
      <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Available sizes</div>
     </div>
    </div>
    <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-card">
     <table className="w-full min-w-[720px] border-collapse text-left text-sm">
      <thead className="bg-[#d9295f]/[0.07] text-xs uppercase tracking-wide text-foreground">
       <tr><th className="px-4 py-3">Size</th><th className="px-4 py-3">PinkBox pack options</th><th className="px-4 py-3">Baby weight / age guidance</th><th className="px-4 py-3">Published water absorption</th></tr>
      </thead>
      <tbody>
       {rows.map((row) => <tr key={row.size} className="border-t border-border align-top">
        <td className="px-4 py-4"><span className="inline-flex h-9 min-w-9 items-center justify-center rounded-xl bg-[#d9295f]/10 px-2 font-black text-[#d9295f]">{row.size}</span></td>
        <td className="px-4 py-4 font-medium">{row.pack}</td>
        <td className="px-4 py-4 leading-6 text-muted-foreground">{row.weight}</td>
        <td className="px-4 py-4 leading-6 font-semibold text-foreground">{row.capacity}</td>
       </tr>)}
      </tbody>
     </table>
    </div>
    <p className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4 text-xs leading-6 text-muted-foreground"><strong className="text-foreground">Important:</strong> these are approximate reference ranges from published 7 Soft listings, not a universal size standard. Product listings differ by pack format and occasionally conflict, so the exact pack's printed weight guide takes priority. The ml figures are catalogue water-absorption specifications for the named reference pack sizes; they are not a promise of wear time. Change the diaper promptly when soiled or wet and check the fit.</p>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-bold text-[#d9295f]">
     <a href="https://www.mdhygieneindia.com/baby-diapers.html" target="_blank" rel="noreferrer" className="underline underline-offset-4">M.D. Hygiene manufacturer listings ↗</a>
     <a href="https://www.flipkart.com/7-soft-baby-diapers-pull-up-pants-ultra-soft-breathable-rash-free-pant-s/p/itm37cebbe2dbbe2" target="_blank" rel="noreferrer" className="underline underline-offset-4">S size listing ↗</a>
     <a href="https://www.flipkart.com/7-soft-baby-diapers-pull-up-dry-pants-12-hours-absorption-leak-proof-rash-free-pant-m/p/itma4b769109d848" target="_blank" rel="noreferrer" className="underline underline-offset-4">M size listing ↗</a>
     <a href="https://www.flipkart.com/7-soft-baby-pull-up-diaper-pants-breathable-material-ultra-soft-leak-proof-8-14-kg-l/p/itme1641a655e10e" target="_blank" rel="noreferrer" className="underline underline-offset-4">L size listing ↗</a>
     <a href="https://www.flipkart.com/7-soft-premium-baby-diaper-pants-xl-size-72-13-kg-extra-absorbent/p/itm7e4e28b248a93" target="_blank" rel="noreferrer" className="underline underline-offset-4">XL size listing ↗</a>
    </div>
   </div>

   <div className="grid gap-4 md:grid-cols-2">
    <div className="rounded-2xl border border-border bg-card p-5">
     <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d9295f]/10 text-xl">🧷</span>
      <h2 className="text-lg font-bold">How to check the right fit</h2>
     </div>
     <ul className="mt-4 space-y-3 text-sm leading-6 text-muted-foreground">
      <li><strong className="text-foreground">Waist:</strong> secure and comfortable, without digging into the tummy.</li>
      <li><strong className="text-foreground">Leg cuffs:</strong> sit gently around the thighs with no large gaps.</li>
      <li><strong className="text-foreground">Movement:</strong> baby can kick, crawl and move without the diaper slipping.</li>
      <li><strong className="text-foreground">Change size:</strong> check the next size if the current one leaves deep marks, feels tight or leaks repeatedly after correct fitting.</li>
     </ul>
    </div>
    <div className="rounded-2xl border border-border bg-card p-5">
     <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d9295f]/10 text-xl">⏱️</span>
      <h2 className="text-lg font-bold">When and how to change</h2>
     </div>
     <ul className="mt-4 space-y-3 text-sm leading-6 text-muted-foreground">
      <li>Check the diaper often and change promptly after a bowel movement or when wet/soiled.</li>
      <li>Clean gently, pat the skin dry and allow the area to air-dry when practical.</li>
      <li>Use the wetness indicator as a helpful check, not as a reason to delay a change.</li>
      <li>Do not leave a diaper on for the full advertised absorption time; real use depends on the baby's output and skin.</li>
     </ul>
    </div>
   </div>
   <div className="rounded-2xl border border-[#d9295f]/15 bg-[#d9295f]/[0.045] p-5">
    <h3 className="font-bold">7 Soft range features</h3>
    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
     {[["Soft cottony feel","A soft-feel material against the baby’s skin."],['Super-absorbent core','Designed to absorb moisture into the core.'],['Wetness indicator','Helps caregivers notice when a change may be needed.'],['Anti-leak guard & breathable material','Designed to help contain leaks and support airflow.']].map(([title,body]) => <div key={title} className="rounded-xl bg-card p-3"><div className="text-sm font-bold">{title}</div><p className="mt-1 text-xs leading-5 text-muted-foreground">{body}</p></div>)}
    </div>
    <p className="mt-3 text-xs leading-5 text-muted-foreground">These features do not guarantee rash prevention or replace frequent changes and gentle skin care. Ask a paediatrician if a rash persists or the skin looks infected.</p>
   </div>
   <a href="https://www.indianpediatrics.net/feb2021/153.pdf" target="_blank" rel="noreferrer" className="inline-flex text-xs font-bold text-[#d9295f] underline underline-offset-4">Read Indian Pediatrics guidance on diaper changes ↗</a>
  </section>
 );
}

function GuideHero({slug,title}) {
 const diaper = slug === 'baby-diaper-size-guide';
 const points = diaper ? [
  {number:'01',label:'START WITH WEIGHT',body:'Use the weight range printed on the exact diaper pack.'},
  {number:'02',label:'CHECK THE FIT',body:'Look for a secure waist, comfortable leg cuffs and no large gaps.'},
  {number:'03',label:'COMPARE THE PACK',body:'Choose the size first, then compare piece counts and pack details.'},
 ] : [
  {number:'32 cm',label:'LENGTH',body:'320 millimetres is the same as 32 centimetres.'},
  {number:'FIT',label:'SHAPE & COVERAGE',body:'Compare width, wings, shape and how the pad fits.'},
  {number:'CHECK',label:'FULL SPECIFICATIONS',body:'Read the pack for absorbency, surface material and quantity.'},
 ];
 return (
  <div className="mb-10">
   <section className="relative isolate overflow-hidden rounded-[2rem] border border-[#d9295f]/15 bg-gradient-to-br from-[#fff3f7] via-white to-[#f8f3ff] shadow-[0_18px_60px_rgba(217,41,95,0.08)] dark:from-[#2b1720] dark:via-background dark:to-[#20182a]">
    <div className="pointer-events-none absolute -right-14 -top-16 h-56 w-56 rounded-full bg-[#d9295f]/10 blur-3xl"/>
    <div className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-fuchsia-300/15 blur-3xl"/>
    <div className="relative grid items-center gap-6 p-6 sm:p-8 md:grid-cols-[1.15fr_0.85fr]">
     <div>
      <div className="inline-flex items-center gap-2 rounded-full border border-[#d9295f]/20 bg-white/75 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#d9295f] dark:bg-black/20">
       <span className="h-1.5 w-1.5 rounded-full bg-[#d9295f]"/> PinkBox Care Guide
      </div>
      <h1 className="mt-4 max-w-2xl font-display text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl md:text-[2.8rem] dark:text-white">{title}</h1>
      <p className="mt-4 max-w-xl text-sm leading-7 text-slate-600 sm:text-base dark:text-slate-300">
       {diaper
        ? 'A simple, fit-first guide to compare S, M, L and XL sizes, pack counts and the details that matter before choosing.'
        : 'Understand the 320 mm length, then compare fit, shape and product specifications with confidence.'}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
       {(diaper ? ['S · M · L · XL','Fit-first checklist','Pack comparison'] : ['320 mm = 32 cm','Coverage & fit','Pack-label checks']).map((tag) =>
        <span key={tag} className="rounded-full border border-[#d9295f]/15 bg-white/75 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-black/20 dark:text-slate-200">{tag}</span>
       )}
      </div>
     </div>
     <div className="relative mx-auto flex w-full max-w-[280px] flex-col items-center rounded-[1.6rem] border border-white/80 bg-white/75 p-5 shadow-sm dark:border-white/10 dark:bg-black/20">
      <div className="absolute right-4 top-4 h-3 w-3 rounded-full bg-[#d9295f]/20"/>
      <svg viewBox="0 0 240 190" className="h-auto w-full max-w-[230px]" role="img" aria-label={diaper ? 'Illustration of a baby diaper and fit guide' : 'Illustration of a sanitary pad with a 320 millimetre length marker'}>
       {diaper ? (
        <g>
         <rect x="43" y="22" width="154" height="142" rx="23" fill="#fff" stroke="#f1bfd0" strokeWidth="2"/>
         <path d="M43 48 Q120 66 197 48" fill="none" stroke="#f1bfd0" strokeWidth="2"/>
         <path d="M75 78 L165 78 L151 132 Q120 151 89 132 Z" fill="#ffe7ef" stroke="#d9295f" strokeWidth="2.5" strokeLinejoin="round"/>
         <path d="M75 78 L91 101 L106 94 L120 108 L134 94 L149 101 L165 78" fill="none" stroke="#d9295f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
         <path d="M97 119 Q120 130 143 119" fill="none" stroke="#d98aa6" strokeWidth="2.5" strokeLinecap="round"/>
         <circle cx="120" cy="39" r="7" fill="#d9295f" opacity=".18"/>
         <path d="M117 39 Q120 33 123 39 Q120 45 117 39" fill="#d9295f"/>
        </g>
       ) : (
        <g>
         <path d="M120 24 C105 24 102 48 91 63 C81 77 69 91 72 120 C75 147 94 163 120 166 C146 163 165 147 168 120 C171 91 159 77 149 63 C138 48 135 24 120 24Z" fill="#fff0f5" stroke="#d9295f" strokeWidth="2.5"/>
         <path d="M92 71 Q120 88 148 71 M78 105 Q120 124 162 105 M89 139 Q120 151 151 139" fill="none" stroke="#e9a5ba" strokeWidth="2" strokeLinecap="round"/>
         <path d="M120 9 V178" stroke="#d9295f" strokeWidth="1.7" strokeDasharray="4 5" opacity=".8"/>
         <path d="M112 17 L120 8 L128 17 M112 170 L120 179 L128 170" fill="none" stroke="#d9295f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
         <rect x="145" y="80" width="70" height="27" rx="13.5" fill="#d9295f"/>
         <text x="180" y="98" fill="#fff" fontSize="12" fontWeight="700" textAnchor="middle">320 mm</text>
        </g>
       )}
      </svg>
      <p className="mt-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">{diaper ? 'Size · Fit · Pack count' : 'Length · Shape · Details'}</p>
      <p className="mt-1 text-center text-[11px] leading-5 text-muted-foreground">A quick visual reference — always verify the exact product pack.</p>
     </div>
    </div>
   </section>
   <div className="mt-4 grid gap-3 sm:grid-cols-3">
    {points.map((point) => (
     <div key={point.number} className="rounded-2xl border border-[#d9295f]/12 bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
       <span className="text-xs font-extrabold tracking-wide text-[#d9295f]">{point.label}</span>
       <span className="rounded-lg bg-[#d9295f]/10 px-2 py-1 text-[11px] font-bold text-[#d9295f]">{point.number}</span>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{point.body}</p>
     </div>
    ))}
   </div>
  </div>
 );
}

async function isPageLive(db, companyId, page){
 const [categories,products,mappings]=await Promise.all([
  db.from('website_categories').select('id,name,slug').eq('company_id',companyId).eq('is_active',true),
  db.from('website_products').select('id,slug,is_active,price,stock_quantity,track_inventory,allow_backorder').eq('company_id',companyId).eq('is_active',true).or('sku.like.MDH-%,sku.like.BAG-%').gt('price',0),
  db.from('website_product_categories').select('product_id,category_id').eq('company_id',companyId),
 ]);
 if(categories.error||products.error||mappings.error) return false;
 const productIds=(products.data||[]).map(product=>product.id);
 const {data:variants,error:variantsError}=productIds.length
  ? await db.from('website_product_variants').select('product_id,stock_quantity,is_active').eq('company_id',companyId).in('product_id',productIds).eq('is_active',true)
  : {data:[],error:null};
 if(variantsError) return false;
 const saleableProducts=filterAvailableProducts(products.data||[],variants||[],{includeOutOfStock:true});
 return isContentLiveForAvailableCategory(page,{
  categories:categories.data||[],products:saleableProducts,mappings:mappings.data||[]
 },{keepUncategorized:true});
}
export default async function CmsPage({params}){const {slug}=await params;const db=createAdminClient();const {data:s}=await db.from('website_settings').select('company_id,website_name').eq('slug','pinkbox').eq('status','active').maybeSingle();if(!s)return notFound();const {data:p}=await db.from('website_pages').select('title,slug,content,image_url,seo_title,seo_description').eq('company_id',s.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();if(!p || !(await isPageLive(db,s.company_id,p)))return notFound();const html=sanitizeCmsHtml(p.content?.html||p.content?.body||'');
const articleHtml=slug==='baby-diaper-size-guide'
 ? linkFirstUnlinkedPhrase(html,'7 Soft disposable pant-style diapers','/collections/baby-diapers')
 : html;const url=absoluteUrl(`/pages/${encodeURIComponent(p.slug)}`);const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:absoluteUrl('/')},{'@type':'ListItem',position:2,name:p.title,item:url}]};const seoOverrides={
 'baby-diaper-size-guide':{
  title:'Baby Diaper Size Chart: S, M, L & XL | PinkBox',
  description:'Use this baby diaper size chart to compare 7 Soft S, M, L and XL packs, piece counts and fit checks. Follow the weight range printed on each pack.'
 },
 '320mm-sanitary-pads':{
  title:'320mm Sanitary Pads Online in India | PinkBox',
  description:'Shop 320mm sanitary pad options at PinkBox. Compare pack details and prices, and check each product label for exact length, absorbency and fit.'
 }
};
const seoOverride=seoOverrides[slug]||{};
const metaTitle=seoOverride.title||p.seo_title||p.title;
const metaDescription=seoOverride.description||p.seo_description||undefined;
const webpage={'@context':'https://schema.org','@type':'WebPage',name:p.title,url,description:metaDescription,image:p.image_url?[p.image_url]:undefined};return <div className="min-h-screen bg-background text-foreground"><ZipReferenceHeader settings={s}/><main className="min-h-screen bg-background text-foreground"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(webpage)}}/><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(crumbs)}}/><article className="mx-auto max-w-4xl px-5 py-14"><Link href="/" className="font-semibold text-primary">← {s.website_name||'PinkBox'}</Link>{p.image_url&&<div className="mt-8 overflow-hidden rounded-3xl border border-border bg-muted p-3"><Image src={p.image_url} alt={p.title} width={1120} height={840} unoptimized className="block max-h-[560px] w-full object-contain"/></div>}{['baby-diaper-size-guide','320mm-sanitary-pads'].includes(slug) ? <GuideHero slug={slug} title={p.title}/> : <h1 className="mt-10 font-display text-4xl font-semibold md:text-5xl">{p.title}</h1>}<div className="prose prose-lg mt-8 max-w-none" dangerouslySetInnerHTML={{__html:articleHtml}}/>{slug==='baby-diaper-size-guide'&&<DiaperSizeEducation/>}{slug==='baby-diaper-size-guide'&&<section className="mt-10 rounded-2xl border border-border bg-muted/40 p-6"><h2 className="text-2xl font-semibold">Shop 7 Soft Baby Diaper Pants</h2><p className="mt-2 text-sm text-muted-foreground">Compare baby diaper size options and pack quantities in the PinkBox collection.</p><Link href="/collections/baby-diapers" className="mt-4 inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">Browse Baby Diapers</Link></section>}</article></main><ZipReferenceFooter settings={s}/></div>}
export async function generateMetadata({params}){const {slug}=await params;const db=createAdminClient();const {data:s}=await db.from('website_settings').select('company_id,website_name').eq('slug','pinkbox').eq('status','active').maybeSingle();if(!s)return {};const {data:p}=await db.from('website_pages').select('title,slug,content,seo_title,seo_description,seo_keywords,image_url').eq('company_id',s.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();if(!p || !(await isPageLive(db,s.company_id,p)))return {title:s.website_name||'PinkBox',robots:{index:false,follow:false}};const canonical=`/pages/${encodeURIComponent(slug)}`;const seoOverrides={
 'baby-diaper-size-guide':{
  title:'Baby Diaper Size Chart: S, M, L & XL | PinkBox',
  description:'Use this baby diaper size chart to compare 7 Soft S, M, L and XL packs, piece counts and fit checks. Follow the weight range printed on each pack.'
 },
 '320mm-sanitary-pads':{
  title:'320mm Sanitary Pads Online in India | PinkBox',
  description:'Shop 320mm sanitary pad options at PinkBox. Compare pack details and prices, and check each product label for exact length, absorbency and fit.'
 }
};const seoOverride=seoOverrides[slug]||{};const title=seoOverride.title||p.seo_title||p.title;const description=seoOverride.description||p.seo_description||undefined;return {title,description,keywords:p.seo_keywords?p.seo_keywords.split(',').map(keyword=>keyword.trim()).filter(Boolean):undefined,alternates:{canonical},openGraph:{title,description,url:canonical,type:'website',images:p.image_url?[p.image_url]:undefined},twitter:{card:'summary_large_image',title,description,images:p.image_url?[p.image_url]:undefined}}}
