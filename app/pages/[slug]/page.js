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
function GuideRelatedLinks({slug}) {
 const diaper = slug === 'baby-diaper-size-guide';
 const isPadLength = slug === '320mm-sanitary-pads';
 if (!diaper && !isPadLength) return null;
 const links = diaper ? [
  {href:'/collections/baby-diapers',label:'Shop 7 Soft baby diapers',detail:'See available diaper packs and current product details.'},
  {href:'/shop',label:'Browse PinkBox shop',detail:'Compare available sanitary-pad and diaper products.'},
 ] : [
  {href:'/collections/sanitary-pads',label:'Shop sanitary pads',detail:'Browse available sanitary-pad packs and specifications.'},
  {href:'/blog/320mm-sanitary-pads-length-guide',label:'Understand 320mm pad length',detail:'See why 320mm means 32cm of length, not absorbency.'},
  {href:'/blog/sanitary-pad-odour-control-guide',label:'Read the odour-control guide',detail:'Understand product-label wording and freshness claims.'},
 ];
 return (
  <nav aria-label="Related PinkBox pages" className="mt-10 rounded-[1.6rem] border border-[#d9295f]/15 bg-gradient-to-br from-[#fff5f8] via-white to-[#f8f5ff] p-5 sm:p-7 dark:from-[#2a1720] dark:via-background dark:to-[#211a2b]">
   <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">Continue exploring</p>
   <h2 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">{diaper ? 'Shop and compare baby diaper packs' : 'Explore more sanitary-pad information'}</h2>
   <div className="mt-4 grid gap-3 sm:grid-cols-2">
    {links.map((link) => (
     <Link key={link.href} href={link.href} className="rounded-2xl border border-[#d9295f]/15 bg-white/80 p-4 transition hover:border-[#d9295f]/40 dark:bg-black/20">
      <span className="block text-sm font-bold text-slate-900 dark:text-white">{link.label} →</span>
      <span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-300">{link.detail}</span>
     </Link>
    ))}
   </div>
  </nav>
 );
}

export default async function CmsPage({params}){const {slug}=await params;const db=createAdminClient();const {data:s}=await db.from('website_settings').select('company_id,website_name').eq('slug','pinkbox').eq('status','active').maybeSingle();if(!s)return notFound();const {data:p}=await db.from('website_pages').select('title,slug,content,image_url,seo_title,seo_description').eq('company_id',s.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();if(!p || !(await isPageLive(db,s.company_id,p)))return notFound();const html=sanitizeCmsHtml(p.content?.html||p.content?.body||'');
const articleHtml=slug==='baby-diaper-size-guide'
 ? linkFirstUnlinkedPhrase(html,'7 Soft disposable pant-style diapers','/collections/baby-diapers')
 : html;const guideHeadings=['How to choose the right baby diaper size','7 Soft baby diaper sizes and pack counts','How to check diaper fit at home','Should you choose diaper size by age or weight?','Frequently asked questions','Shop 7 Soft baby diapers at PinkBox'];const articleSections=slug==='baby-diaper-size-guide' ? guideHeadings.map(title=>({title,start:articleHtml.indexOf(title)})).filter(section=>section.start>=0).map((section,index,all)=>{const nextStart=all[index+1]?.start??articleHtml.length;const headingEnd=articleHtml.indexOf('</h2>',section.start);const bodyStart=headingEnd>=0&&headingEnd<nextStart?headingEnd+5:section.start+section.title.length;return {title:section.title,body:articleHtml.slice(bodyStart,nextStart).trim()};}) : [];const url=absoluteUrl(`/pages/${encodeURIComponent(p.slug)}`);const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:absoluteUrl('/')},{'@type':'ListItem',position:2,name:p.title,item:url}]};const seoOverrides={
 'baby-diaper-size-guide':{
  title:'Baby Diaper Size Chart: S–XL Guide | PinkBox',
  description:'Compare 7 Soft S, M, L and XL diaper packs. Use the weight range printed on each pack and check fit; age alone cannot determine size.',
  heroTitle:'Baby Diaper Size Chart for S, M, L & XL',
  keywords:['baby diaper size chart','diaper size chart by weight','baby diaper sizes S M L XL','7 Soft baby diapers','baby diaper fit guide']
 },
 '320mm-sanitary-pads':{
  title:'320mm Sanitary Pads Online in India | PinkBox',
  description:'320mm is pad length (32 cm), not an absorbency rating. Compare current packs and check each label for absorbency, fit and pack details.'
 }
};
const seoOverride=seoOverrides[slug]||{};
const metaTitle=seoOverride.title||p.seo_title||p.title;
const metaDescription=seoOverride.description||p.seo_description||undefined;
const webpage={'@context':'https://schema.org','@type':'WebPage',name:metaTitle,url,description:metaDescription,image:p.image_url?[p.image_url]:undefined};return <div className="min-h-screen bg-background text-foreground"><ZipReferenceHeader settings={s}/><main className="min-h-screen bg-background text-foreground"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(webpage)}}/><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(crumbs)}}/><article className="mx-auto max-w-4xl px-5 py-14"><Link href="/" className="font-semibold text-primary">← {s.website_name||'PinkBox'}</Link>{p.image_url&&<div className="mt-8 overflow-hidden rounded-3xl border border-border bg-muted p-3"><Image src={p.image_url} alt={p.title} width={1120} height={840} unoptimized className="block max-h-[560px] w-full object-contain"/></div>}{['baby-diaper-size-guide','320mm-sanitary-pads'].includes(slug) ? <GuideHero slug={slug} title={seoOverride.heroTitle||p.title}/> : <h1 className="mt-10 font-display text-4xl font-semibold md:text-5xl">{p.title}</h1>}{slug==='baby-diaper-size-guide' ? <div className="mt-8 grid gap-5">{articleSections.map((section,index)=><section key={index} className="relative overflow-hidden rounded-[1.6rem] border border-[#d9295f]/15 bg-gradient-to-br from-white via-[#fffafd] to-[#fbf7ff] p-5 shadow-[0_10px_35px_rgba(217,41,95,0.06)] sm:p-7 dark:from-[#281720] dark:via-background dark:to-[#20182a]"><div className="mb-4 flex items-center gap-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#d9295f]/10 text-xs font-extrabold text-[#d9295f]">{String(index+1).padStart(2,'0')}</span><span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">PinkBox care guide</span></div><h2 className="mb-4 text-xl font-bold leading-tight text-slate-900 dark:text-white">{section.title}</h2><div className="prose prose-lg max-w-full overflow-x-auto text-foreground [&_h3]:mt-6 [&_h3]:rounded-xl [&_h3]:bg-[#d9295f]/[0.06] [&_h3]:px-4 [&_h3]:py-3 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-slate-900 [&_p]:leading-8 [&_a]:font-semibold [&_a]:text-[#d9295f] [&_a]:underline [&_a]:underline-offset-4 [&_ul]:my-4 [&_li]:my-2 [&_table]:min-w-[620px] [&_table]:w-full [&_th]:bg-[#d9295f]/[0.08] [&_th]:px-4 [&_th]:py-3 [&_td]:border-b [&_td]:border-[#d9295f]/10 [&_td]:px-4 [&_td]:py-3 dark:[&_h3]:text-white" dangerouslySetInnerHTML={{__html:section.body}}/>
{section.title==='How to choose the right baby diaper size' && <aside className="mt-5 rounded-2xl border border-[#d9295f]/15 bg-[#d9295f]/[0.045] p-5"><div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">Quick answer · Newborn & young babies</div><h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">What diaper size is right for a newborn or 1-month-old?</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">Age alone cannot confirm diaper fit. PinkBox currently lists 7 Soft sizes S, M, L and XL, with no separate Newborn (NB) size shown in this range. Choose S only when your baby&apos;s current weight falls within the weight range printed on that exact pack. If the pack&apos;s range is unclear or does not include your baby, check with the manufacturer or a paediatric professional before choosing.</p></aside>}
{section.title==='7 Soft baby diaper sizes and pack counts' && <aside className="mt-5 rounded-2xl border border-[#d9295f]/15 bg-[#d9295f]/[0.045] p-5"><div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">Smart pack comparison</div><h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">Which diaper pack gives better value?</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">Compare the cost per diaper, not just the total pack price. Use this simple check: current product price ÷ number of pieces in the pack = price per diaper. Open each product link for its current price and availability; a larger pack does not automatically cost less per piece.</p></aside>}</section>)}</div> : <div className="prose prose-lg mt-8 max-w-none" dangerouslySetInnerHTML={{__html:articleHtml}}/>}<GuideRelatedLinks slug={slug}/></article></main><ZipReferenceFooter settings={s}/></div>}
export async function generateMetadata({params}){const {slug}=await params;const db=createAdminClient();const {data:s}=await db.from('website_settings').select('company_id,website_name').eq('slug','pinkbox').eq('status','active').maybeSingle();if(!s)return {};const {data:p}=await db.from('website_pages').select('title,slug,content,seo_title,seo_description,seo_keywords,image_url').eq('company_id',s.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();if(!p || !(await isPageLive(db,s.company_id,p)))return {title:s.website_name||'PinkBox',robots:{index:false,follow:false}};const canonical=`/pages/${encodeURIComponent(slug)}`;const seoOverrides={
 'baby-diaper-size-guide':{
  title:'Baby Diaper Size Chart: S–XL Guide | PinkBox',
  description:'Compare 7 Soft S, M, L and XL diaper packs. Use the weight range printed on each pack and check fit; age alone cannot determine size.',
  keywords:['baby diaper size chart','diaper size chart by weight','baby diaper sizes S M L XL','7 Soft baby diapers','baby diaper fit guide']
 },
 '320mm-sanitary-pads':{
  title:'320mm Sanitary Pads Online in India | PinkBox',
  description:'320mm is pad length (32 cm), not an absorbency rating. Compare current packs and check each label for absorbency, fit and pack details.'
 }
};const seoOverride=seoOverrides[slug]||{};const title=seoOverride.title||p.seo_title||p.title;const description=seoOverride.description||p.seo_description||undefined;const keywords=seoOverride.keywords|| (p.seo_keywords?p.seo_keywords.split(',').map(keyword=>keyword.trim()).filter(Boolean):undefined);return {title,description,keywords,alternates:{canonical},openGraph:{title,description,url:canonical,type:'website',images:p.image_url?[p.image_url]:undefined},twitter:{card:'summary_large_image',title,description,images:p.image_url?[p.image_url]:undefined}}}
