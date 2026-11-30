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

async function isPageLive(');
 const phrasePattern = new RegExp(escapedPhrase, 'i');
 let insideAnchor = false;
 let linked = false;

 return parts.map((part) => {
  if (part.startsWith('<')) {
   if (/^<a\\b/i.test(part)) insideAnchor = true;
   if (/^<\\/a\\s*>/i.test(part)) insideAnchor = false;
   return part;
  }
  if (insideAnchor || linked) return part;
  return part.replace(phrasePattern, (match) => {
   linked = true;
   return `<a href="${href}">${match}</a>`;
  });
 }).join('');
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
const webpage={'@context':'https://schema.org','@type':'WebPage',name:p.title,url,description:metaDescription,image:p.image_url?[p.image_url]:undefined};return <div className="min-h-screen bg-background text-foreground"><ZipReferenceHeader settings={s}/><main className="min-h-screen bg-background text-foreground"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(webpage)}}/><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(crumbs)}}/><article className="mx-auto max-w-4xl px-5 py-14"><Link href="/" className="font-semibold text-primary">← {s.website_name||'PinkBox'}</Link>{p.image_url&&<div className="mt-8 overflow-hidden rounded-3xl border border-border bg-muted p-3"><Image src={p.image_url} alt={p.title} width={1120} height={840} unoptimized className="block max-h-[560px] w-full object-contain"/></div>}<h1 className="mt-10 font-display text-4xl font-semibold md:text-5xl">{p.title}</h1><div className="prose prose-lg mt-8 max-w-none" dangerouslySetInnerHTML={{__html:articleHtml}}/>{slug==='baby-diaper-size-guide'&&<section className="mt-10 rounded-2xl border border-border bg-muted/40 p-6"><h2 className="text-2xl font-semibold">Shop 7 Soft Baby Diaper Pants</h2><p className="mt-2 text-sm text-muted-foreground">Compare baby diaper size options and pack quantities in the PinkBox collection.</p><Link href="/collections/baby-diapers" className="mt-4 inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">Browse Baby Diapers</Link></section>}</article></main><ZipReferenceFooter settings={s}/></div>}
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
