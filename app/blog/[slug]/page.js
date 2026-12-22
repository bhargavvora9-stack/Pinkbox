import Link from 'next/link';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import Image from 'next/image';
import {createAdminClient} from '@/lib/supabase-admin';
import {notFound} from 'next/navigation';
import { absoluteUrl, limitMetaText, safeJsonLd } from '@/lib/seo';
import { sanitizeCmsHtml } from '@/lib/sanitize-html';
import { isContentLiveForAvailableCategory } from '@/lib/available-content';

export const dynamic='force-dynamic';
export const revalidate=0;

const BLOG_SEO_OVERRIDES = {
 '320mm-sanitary-pads-length-guide': {
  title: '320mm Sanitary Pads: 32cm Length & Fit | PinkBox',
  description: '320mm is 32 cm of pad length, not an absorbency rating. Compare fit and coverage, and check each pack label for absorbency and product details.',
 },
 'sanitary-pad-odour-control-guide': {
  title: 'Odor Control Sanitary Pads: What to Know | PinkBox',
  description: 'Understand odor and odour-control pad labels. Compare freshness wording, product claims and pack details before choosing sanitary pads.',
 },
};

async function getStore(){
 const db=createAdminClient();
 const {data:settings}=await db.from('website_settings').select('company_id,website_name,meta_title,meta_description,logo_url,phone,email,address,instagram_url,facebook_url,youtube_url,announcement_text').eq('slug','pinkbox').eq('status','active').maybeSingle();
 return {db,settings};
}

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



function PadUseEducation() {
 const steps = [
  ['01','Wash hands','Wash hands before handling a clean pad.'],
  ['02','Peel & position','Remove the wrapper and backing strip. Place the absorbent centre along the middle of your underwear.'],
  ['03','Secure the wings','Fold the wings around the underside of the underwear so the pad stays in place.'],
  ['04','Change regularly','Change every few hours (around 4–6 hours as a general guide), and sooner if the pad is soaked, wet or uncomfortable.'],
  ['05','Wrap & bin','Wrap the used pad in its wrapper or paper and put it in a waste bin. Never flush it. Wash hands again.'],
 ];
 return (
  <section className="mt-12 space-y-6">
   <div className="rounded-[1.8rem] border border-[#d9295f]/15 bg-gradient-to-br from-[#fff5f8] via-card to-[#f8f5ff] p-5 shadow-sm sm:p-7 dark:from-[#2a1720] dark:via-card dark:to-[#211a2b]">
    <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">Shop inside PinkBox</div>
    <h2 className="mt-2 text-2xl font-bold tracking-tight">Find the pad that fits your routine</h2>
    <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Compare PinkBox products, pack sizes and current prices on our own store pages. You can explore each option without leaving PinkBox.</p>
    <div className="mt-5 grid gap-3 md:grid-cols-3">
     <Link href="/collections/sanitary-pads" className="group flex flex-col rounded-2xl border border-border bg-card p-4 transition hover:border-[#d9295f]/40">
      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#d9295f]">01 · Browse</span>
      <span className="mt-2 text-base font-bold">Sanitary Pads</span>
      <span className="mt-2 text-xs leading-5 text-muted-foreground">Explore the PinkBox sanitary-pad collection and compare available packs.</span>
      <span className="mt-auto pt-4 text-xs font-bold text-[#d9295f]">Shop the collection →</span>
     </Link>
     <Link href="/pages/320mm-sanitary-pads" className="group flex flex-col rounded-2xl border border-border bg-card p-4 transition hover:border-[#d9295f]/40">
      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#d9295f]">02 · Compare</span>
      <span className="mt-2 text-base font-bold">320 mm Pads</span>
      <span className="mt-2 text-xs leading-5 text-muted-foreground">See PinkBox options with longer stated length and compare pack details.</span>
      <span className="mt-auto pt-4 text-xs font-bold text-[#d9295f]">Explore 320 mm pads →</span>
     </Link>
     <Link href="/pages/sanitary-pads-for-heavy-flow" className="group flex flex-col rounded-2xl border border-border bg-card p-4 transition hover:border-[#d9295f]/40">
      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#d9295f]">03 · Choose</span>
      <span className="mt-2 text-base font-bold">Heavy-Flow Options</span>
      <span className="mt-2 text-xs leading-5 text-muted-foreground">Review PinkBox products and pack information for heavier-flow needs.</span>
      <span className="mt-auto pt-4 text-xs font-bold text-[#d9295f]">View heavy-flow options →</span>
     </Link>
    </div>
   </div>

   <div className="rounded-[1.8rem] border border-border bg-card p-5 sm:p-7">
    <div className="grid items-center gap-6 md:grid-cols-[0.85fr_1.15fr]">
     <div className="rounded-2xl bg-[#fff3f7] p-4 dark:bg-[#2b1720]">
      <svg viewBox="0 0 260 210" className="mx-auto h-auto w-full max-w-[260px]" role="img" aria-label="Diagram showing a sanitary pad aligned on underwear with wings folded underneath">
       <path d="M47 55 Q75 75 105 61 Q130 48 155 61 Q185 75 213 55 L202 151 Q178 176 130 174 Q82 176 58 151 Z" fill="#fff" stroke="#e6a9be" strokeWidth="2.5"/>
       <path d="M91 53 Q130 73 169 53 L159 143 Q130 162 101 143 Z" fill="#ffe3ed" stroke="#d9295f" strokeWidth="2.5"/>
       <path d="M91 53 Q74 79 59 103 Q53 115 67 121 L101 92 M169 53 Q186 79 201 103 Q207 115 193 121 L159 92" fill="#f9c9d9" stroke="#d9295f" strokeWidth="2.2" strokeLinejoin="round"/>
       <path d="M105 84 Q130 96 155 84 M106 111 Q130 123 154 111" fill="none" stroke="#e59bb4" strokeWidth="2" strokeLinecap="round"/>
       <path d="M130 18 V43 M124 36 L130 44 L136 36" fill="none" stroke="#d9295f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
       <text x="130" y="13" fontSize="10" fill="#a51d4b" fontWeight="700" textAnchor="middle">CENTRE THE PAD</text>
       <path d="M47 134 Q33 143 38 160" fill="none" stroke="#d9295f" strokeWidth="1.8" strokeDasharray="3 3"/>
       <text x="17" y="177" fontSize="10" fill="#a51d4b" fontWeight="700">WINGS</text>
       <path d="M39 166 L64 126" fill="none" stroke="#d9295f" strokeWidth="1.5"/>
      </svg>
      <p className="mt-2 text-center text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#d9295f]">Position · Stick · Secure</p>
     </div>
     <div>
      <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">How to use a disposable pad</div>
      <h2 className="mt-2 text-2xl font-bold tracking-tight">A simple step-by-step guide</h2>
      <div className="mt-4 space-y-3">
       {steps.map(([number,title,body]) => <div key={number} className="flex gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#d9295f]/10 text-xs font-black text-[#d9295f]">{number}</span>
        <div><div className="text-sm font-bold">{title}</div><p className="mt-0.5 text-xs leading-5 text-muted-foreground">{body}</p></div>
       </div>)}
      </div>
     </div>
    </div>
   </div>

   <div className="grid gap-4 md:grid-cols-2">
    <div className="rounded-2xl border border-border bg-card p-5">
     <h2 className="text-lg font-bold">Which pad type is useful for what?</h2>
     <div className="mt-4 space-y-3 text-sm">
      <div><strong>Regular / Maxi:</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">For everyday flow. Choose the absorbency and length that suit your flow and underwear.</p></div>
      <div><strong>XL / XXL / Longer overnight style:</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">More front-to-back coverage; some people prefer it for heavier flow or while sleeping.</p></div>
      <div><strong>Cottony top sheet:</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">A soft-feel surface for people who prefer a cottony touch.</p></div>
      <div><strong>Dry-net / gel-channel design:</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">Designed to draw fluid into the absorbent core and give a drier surface feel.</p></div>
      <div><strong>Wings:</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">Wrap under underwear to help hold the pad in position and reduce side leaks.</p></div>
     </div>
    </div>
    <div className="rounded-2xl border border-border bg-card p-5">
     <h2 className="text-lg font-bold">Benefits & good-use reminders</h2>
     <ul className="mt-4 space-y-3 text-xs leading-5 text-muted-foreground">
      <li><strong className="text-foreground">Absorbs menstrual flow:</strong> helps keep underwear and clothing cleaner when changed in time.</li>
      <li><strong className="text-foreground">Choice of length and absorbency:</strong> lets you match the pad to your flow and preferred coverage.</li>
      <li><strong className="text-foreground">Wings and adhesive:</strong> help keep a disposable pad in place.</li>
      <li><strong className="text-foreground">Comfort options:</strong> cottony or dry-net surfaces offer different feel preferences.</li>
      <li>Change regularly even on lighter-flow days. Wash hands before and after changing, and do not flush pads.</li>
     </ul>
    </div>
   </div>

  </section>
 );
}

function RelatedPadArticle({slug}) {
 const related = slug === '320mm-sanitary-pads-length-guide'
  ? {
    href:'/blog/sanitary-pad-odour-control-guide',
    title:'Odor Control Sanitary Pads: What to Know',
    detail:'Read how to compare odour-control wording, freshness language and product-pack claims.',
    label:'Read the odour-control guide',
   }
  : slug === 'sanitary-pad-odour-control-guide'
   ? {
     href:'/blog/320mm-sanitary-pads-length-guide',
     title:'320mm Sanitary Pads: Understanding 32cm Length',
     detail:'Learn what the 320mm measurement tells you, and why length is different from absorbency.',
     label:'Read the 320mm length guide',
    }
   : null;
 if (!related) return null;
 return (
  <section className="mt-8 rounded-2xl border border-[#d9295f]/15 bg-gradient-to-br from-[#fff5f8] via-white to-[#f8f5ff] p-5 dark:from-[#2a1720] dark:via-background dark:to-[#211a2b]">
   <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#d9295f]">Related reading</p>
   <h2 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{related.title}</h2>
   <p className="mt-2 text-sm leading-6 text-muted-foreground">{related.detail}</p>
   <Link href={related.href} className="mt-4 inline-flex items-center rounded-full border border-[#d9295f]/25 bg-background px-4 py-2 text-sm font-semibold text-[#c51f55] hover:border-[#d9295f]">{related.label} →</Link>
  </section>
 );
}

function BlogGuideHero({slug,title,excerpt}) {
 const lengthGuide = slug === '320mm-sanitary-pads-length-guide';
 const points = lengthGuide ? [
  {number:'01',label:'LENGTH',body:'320 mm equals 32 cm; it is a measurement, not an absorbency rating.'},
  {number:'02',label:'FIT & SHAPE',body:'Compare width, wings and shape as well as the stated length.'},
  {number:'03',label:'PRODUCT DETAILS',body:'Check absorbency, surface material and pack quantity on the label.'},
 ] : [
  {number:'01',label:'FLOW',body:'Choose absorbency that matches your flow and the product guidance.'},
  {number:'02',label:'COVERAGE',body:'Compare length, shape and fit for your daily routine.'},
  {number:'03',label:'SURFACE',body:'Read the pack for the surface and material details.'},
  {number:'04',label:'ROUTINE',body:'Change the pad regularly and follow its use instructions.'},
 ];
 return (
  <div className="mb-10">
   <section className="relative isolate overflow-hidden rounded-[2rem] border border-[#d9295f]/15 bg-gradient-to-br from-[#fff3f7] via-white to-[#f8f3ff] shadow-[0_18px_60px_rgba(217,41,95,0.08)] dark:from-[#2b1720] dark:via-background dark:to-[#20182a]">
    <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#d9295f]/10 blur-3xl"/>
    <div className="relative grid items-center gap-6 p-6 sm:p-8 md:grid-cols-[1.2fr_0.8fr]">
     <div>
      <div className="inline-flex items-center gap-2 rounded-full border border-[#d9295f]/20 bg-white/75 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#d9295f] dark:bg-black/20">
       <span className="h-1.5 w-1.5 rounded-full bg-[#d9295f]"/> PinkBox Journal
      </div>
      <h1 className="mt-4 max-w-2xl font-display text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl md:text-[2.8rem] dark:text-white">{title}</h1>
      <p className="mt-4 max-w-xl text-sm leading-7 text-slate-600 sm:text-base dark:text-slate-300">
       {lengthGuide ? 'A clear visual guide to what 320 mm means, how length affects coverage and which product details to compare.' : (excerpt || 'A practical guide to choosing period care that feels comfortable and fits your routine.')}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
       {(lengthGuide ? ['320 mm = 32 cm','Length is not absorbency','Compare the full label'] : ['Flow','Coverage','Comfort']).map((tag) =>
        <span key={tag} className="rounded-full border border-[#d9295f]/15 bg-white/75 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-black/20 dark:text-slate-200">{tag}</span>
       )}
      </div>
     </div>
     <div className="relative mx-auto flex w-full max-w-[250px] flex-col items-center rounded-[1.6rem] border border-white/80 bg-white/75 p-5 shadow-sm dark:border-white/10 dark:bg-black/20">
      <div className="absolute right-4 top-4 h-3 w-3 rounded-full bg-[#d9295f]/20"/>
      <svg viewBox="0 0 220 180" className="h-auto w-full max-w-[210px]" role="img" aria-label={lengthGuide ? 'Sanitary pad length illustration' : 'Period care selection illustration'}>
       {lengthGuide ? (
        <g>
         <path d="M110 18 C96 18 94 43 84 57 C74 72 62 86 65 112 C68 138 86 153 110 156 C134 153 152 138 155 112 C158 86 146 72 136 57 C126 43 124 18 110 18Z" fill="#fff0f5" stroke="#d9295f" strokeWidth="2.5"/>
         <path d="M83 67 Q110 83 137 67 M72 103 Q110 121 148 103 M86 135 Q110 145 134 135" fill="none" stroke="#e9a5ba" strokeWidth="2" strokeLinecap="round"/>
         <path d="M110 5 V169" stroke="#d9295f" strokeWidth="1.7" strokeDasharray="4 5"/>
         <path d="M102 14 L110 5 L118 14 M102 160 L110 169 L118 160" fill="none" stroke="#d9295f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </g>
       ) : (
        <g>
         <circle cx="110" cy="83" r="62" fill="#fff0f5" stroke="#f1bfd0" strokeWidth="2"/>
         <circle cx="110" cy="83" r="45" fill="#fff" stroke="#e9a5ba" strokeWidth="1.5"/>
         <path d="M110 48 C101 61 89 72 89 87 C89 101 99 111 110 111 C121 111 131 101 131 87 C131 72 119 61 110 48Z" fill="#d9295f" opacity=".85"/>
         <path d="M110 58 V98 M96 78 H124" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
         <circle cx="31" cy="36" r="5" fill="#d9295f" opacity=".3"/><circle cx="186" cy="132" r="7" fill="#d9295f" opacity=".2"/>
        </g>
       )}
      </svg>
      <p className="mt-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d9295f]">{lengthGuide ? 'Measure · Compare · Choose' : 'Flow · Fit · Comfort'}</p>
      <p className="mt-1 text-center text-[11px] leading-5 text-muted-foreground">A quick visual reference for smarter product comparisons.</p>
     </div>
    </div>
   </section>
   <div className={lengthGuide ? "mt-4 grid gap-3 sm:grid-cols-3" : "mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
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

async function isPostLive(db, companyId, post){
 const [categories,products,mappings]=await Promise.all([
  db.from('website_categories').select('id,name,slug').eq('company_id',companyId).eq('is_active',true),
  db.from('website_products').select('id,slug,is_active,price').eq('company_id',companyId).eq('is_active',true).or('sku.like.MDH-%,sku.like.BAG-%').gt('price',0),
  db.from('website_product_categories').select('product_id,category_id').eq('company_id',companyId),
 ]);
 if(categories.error||products.error||mappings.error) return false;
 return isContentLiveForAvailableCategory(post,{
  categories:categories.data||[],products:products.data||[],mappings:mappings.data||[]
 },{keepUncategorized:false});
}

export default async function BlogPage({params}){
 const {slug}=await params; const {db,settings}=await getStore(); if(!settings)return notFound();
 const {data:post}=await db.from('website_blog_posts').select('*').eq('company_id',settings.company_id).eq('slug',slug).eq('is_published',true).lte('published_at',new Date().toISOString()).maybeSingle();
 if(!post || !(await isPostLive(db,settings.company_id,post)))return notFound();
 const image=post.cover_image_url||post.featured_image_url;
 const articleHtml=slug==='how-to-choose-the-right-sanitary-pads'
  ? linkFirstUnlinkedPhrase(sanitizeCmsHtml(post.content?.html||''),'sanitary pad','/collections/sanitary-pads')
  : sanitizeCmsHtml(post.content?.html||'');
 const showSanitaryGuideLink=['320mm-sanitary-pads-length-guide','sanitary-pad-odour-control-guide'].includes(slug);
 const articleUrl=absoluteUrl(`/blog/${encodeURIComponent(post.slug)}`);
 const articleSchema={
  '@context':'https://schema.org',
  '@type':'Article',
  headline:post.title,
  description:BLOG_SEO_OVERRIDES[slug]?.description||post.excerpt||undefined,
  image:image?[image]:undefined,
  datePublished:post.published_at||undefined,
  dateModified:post.updated_at||post.published_at||undefined,
  mainEntityOfPage:{'@type':'WebPage','@id':articleUrl},
  author:{'@type':'Organization',name:settings.website_name||'PinkBox',url:absoluteUrl('/')},
  publisher:{'@type':'Organization',name:settings.website_name||'PinkBox',url:absoluteUrl('/'),logo:settings.logo_url?{'@type':'ImageObject',url:settings.logo_url}:undefined},
 };
 return <div className="min-h-screen bg-background text-foreground"><ZipReferenceHeader settings={settings}/><main className="min-h-screen bg-background text-foreground"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(articleSchema)}} /><article className="mx-auto max-w-3xl px-5 py-16"><Link href="/" className="text-sm font-semibold text-primary">← Back to {settings.website_name||'PinkBox'}</Link>{image&&<div className="relative mt-8 flex h-[360px] w-full items-center justify-center overflow-hidden rounded-3xl bg-gray-50 sm:h-[480px]"><Image src={image} alt={post.title} fill sizes="(max-width:768px) 100vw, 768px" style={{objectFit:'contain'}} priority/></div>}<div className="mt-8 text-xs font-bold uppercase tracking-widest text-[#d9295f]">{post.category||'PinkBox Journal'} · {post.published_at?new Date(post.published_at).toLocaleDateString('en-IN'):''}</div>{['how-to-choose-the-right-sanitary-pads','320mm-sanitary-pads-length-guide'].includes(slug) ? <BlogGuideHero slug={slug} title={post.title} excerpt={post.excerpt}/> : <h1 className="mt-3 font-display text-4xl font-semibold md:text-5xl">{post.title}</h1>}{post.excerpt&&<p className="mt-5 text-lg text-muted-foreground">{post.excerpt}</p>}<div className="prose prose-lg mt-10 max-w-none" dangerouslySetInnerHTML={{__html:articleHtml}}/>{showSanitaryGuideLink&&<section className="mt-8 rounded-2xl border border-[#d9295f]/15 bg-[#fff9fb] p-5"><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#d9295f]">Related PinkBox guide</p><h2 className="mt-2 text-lg font-bold text-foreground">Sanitary Pads Buying Guide</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Compare pad length, absorbency, fit, wings and product-pack details across PinkBox options.</p><Link href="/pages/sanitary-pads" className="mt-4 inline-flex items-center rounded-full border border-[#d9295f]/25 bg-background px-4 py-2 text-sm font-semibold text-[#c51f55] hover:border-[#d9295f]">Read the sanitary pads guide →</Link></section>}<RelatedPadArticle slug={slug}/>{['how-to-choose-the-right-sanitary-pads','320mm-sanitary-pads-length-guide'].includes(slug)&&<PadUseEducation/>}{slug==='320mm-sanitary-pads-length-guide'&&<section className="mt-10 rounded-2xl border border-border bg-muted/40 p-6"><h2 className="text-2xl font-semibold">Shop 320mm Sanitary Pads</h2><p className="mt-2 text-sm text-muted-foreground">Looking to shop? View the 320mm sanitary pads buying page on PinkBox.</p><Link href="/pages/320mm-sanitary-pads" className="mt-4 inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">View 320mm Sanitary Pads</Link></section>}</article></main><ZipReferenceFooter settings={settings}/></div>
}

export async function generateMetadata({params}){
 const {slug}=await params; const {db,settings}=await getStore(); if(!settings)return {};
 const {data:post}=await db.from('website_blog_posts').select('title,excerpt,published_at,updated_at,slug,cover_image_url,seo_title,seo_description,seo_keywords,content').eq('company_id',settings.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();
 const live=post ? await isPostLive(db,settings.company_id,post) : false;
 const image=post?.cover_image_url||post?.featured_image_url;
 const seoOverride=BLOG_SEO_OVERRIDES[slug]||{};
 const title=limitMetaText(seoOverride.title||post?.seo_title||post?.title, 60);
 const description=limitMetaText(seoOverride.description||post?.seo_description||post?.excerpt||'', 160) || undefined;
 return post&&live?{
  title,
  description,
  keywords:post.seo_keywords?post.seo_keywords.split(',').map(keyword=>keyword.trim()).filter(Boolean):undefined,
  alternates:{canonical:`/blog/${encodeURIComponent(post.slug)}`},
  openGraph:{title,description,url:absoluteUrl(`/blog/${encodeURIComponent(post.slug)}`),type:'article',images:image?[image]:undefined},
  twitter:{card:'summary_large_image',title,description,images:image?[image]:undefined}
 }:{title:settings.website_name||'PinkBox'};
}