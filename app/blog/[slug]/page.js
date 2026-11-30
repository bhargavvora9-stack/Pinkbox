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

async function isPostLive(db, companyId, post){');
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
 const articleUrl=absoluteUrl(`/blog/${encodeURIComponent(post.slug)}`);
 const articleSchema={
  '@context':'https://schema.org',
  '@type':'Article',
  headline:post.title,
  description:post.excerpt||undefined,
  image:image?[image]:undefined,
  datePublished:post.published_at||undefined,
  dateModified:post.updated_at||post.published_at||undefined,
  mainEntityOfPage:{'@type':'WebPage','@id':articleUrl},
  author:{'@type':'Organization',name:settings.website_name||'PinkBox',url:absoluteUrl('/')},
  publisher:{'@type':'Organization',name:settings.website_name||'PinkBox',url:absoluteUrl('/'),logo:settings.logo_url?{'@type':'ImageObject',url:settings.logo_url}:undefined},
 };
 return <div className="min-h-screen bg-background text-foreground"><ZipReferenceHeader settings={settings}/><main className="min-h-screen bg-background text-foreground"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(articleSchema)}} /><article className="mx-auto max-w-3xl px-5 py-16"><Link href="/" className="text-sm font-semibold text-primary">← Back to {settings.website_name||'PinkBox'}</Link>{image&&<div className="relative mt-8 flex h-[360px] w-full items-center justify-center overflow-hidden rounded-3xl bg-gray-50 sm:h-[480px]"><Image src={image} alt={post.title} fill sizes="(max-width:768px) 100vw, 768px" style={{objectFit:'contain'}} priority/></div>}<div className="mt-8 text-xs font-bold uppercase tracking-widest text-[#d9295f]">{post.category||'PinkBox Journal'} · {post.published_at?new Date(post.published_at).toLocaleDateString('en-IN'):''}</div><h1 className="mt-3 font-display text-4xl font-semibold md:text-5xl">{post.title}</h1>{post.excerpt&&<p className="mt-5 text-lg text-muted-foreground">{post.excerpt}</p>}<div className="prose prose-lg mt-10 max-w-none" dangerouslySetInnerHTML={{__html:articleHtml}}/>{slug==='320mm-sanitary-pads-length-guide'&&<section className="mt-10 rounded-2xl border border-border bg-muted/40 p-6"><h2 className="text-2xl font-semibold">Shop 320mm Sanitary Pads</h2><p className="mt-2 text-sm text-muted-foreground">Looking to shop? View the 320mm sanitary pads buying page on PinkBox.</p><Link href="/pages/320mm-sanitary-pads" className="mt-4 inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">View 320mm Sanitary Pads</Link></section>}</article></main><ZipReferenceFooter settings={settings}/></div>
}

export async function generateMetadata({params}){
 const {slug}=await params; const {db,settings}=await getStore(); if(!settings)return {};
 const {data:post}=await db.from('website_blog_posts').select('title,excerpt,published_at,updated_at,slug,cover_image_url,seo_title,seo_description,seo_keywords,content').eq('company_id',settings.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();
 const live=post ? await isPostLive(db,settings.company_id,post) : false;
 const image=post?.cover_image_url||post?.featured_image_url;
 const title=limitMetaText(post?.seo_title||post?.title, 60);
 const description=limitMetaText(post?.seo_description||post?.excerpt||'', 160) || undefined;
 return post&&live?{
  title,
  description,
  keywords:post.seo_keywords?post.seo_keywords.split(',').map(keyword=>keyword.trim()).filter(Boolean):undefined,
  alternates:{canonical:`/blog/${encodeURIComponent(post.slug)}`},
  openGraph:{title,description,url:absoluteUrl(`/blog/${encodeURIComponent(post.slug)}`),type:'article',images:image?[image]:undefined},
  twitter:{card:'summary_large_image',title,description,images:image?[image]:undefined}
 }:{title:settings.website_name||'PinkBox'};
}