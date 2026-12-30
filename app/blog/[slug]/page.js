import Link from 'next/link';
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
 const {data:settings}=await db.from('website_settings').select('company_id,website_name,meta_title,meta_description,logo_url').eq('slug','pinkbox').eq('status','active').maybeSingle();
 return {db,settings};
}

async function isPostLive(db, companyId, post){
 const [categories,products,mappings]=await Promise.all([
  db.from('website_categories').select('id,name,slug').eq('company_id',companyId).eq('is_active',true),
  db.from('website_products').select('id,slug,is_active,price').eq('company_id',companyId).eq('is_active',true).gt('price',0),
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
 const html = sanitizeCmsHtml(post.content?.html||'').replace(/<a\\b[^>]*\\bhref=(["'])https?:\\/\\/[^"']+\\1[^>]*>([\\s\\S]*?)<\\/a>/gi, '$2');
 return <main className="min-h-screen bg-[#fbf3ef] text-[#2b1620]"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(articleSchema)}} /><article className="mx-auto max-w-3xl px-5 py-16"><Link href="/" className="text-sm font-semibold text-[#d9295f]">← Back to {settings.website_name||'PinkBox'}</Link>{image&&<div className="relative mt-8 h-80 w-full overflow-hidden rounded-3xl"><Image src={image} alt={post.title} fill sizes="(max-width:768px) 100vw, 768px" style={{objectFit:'cover'}} priority/></div>}<div className="mt-8 text-xs font-bold uppercase tracking-widest text-[#d9295f]">{post.category||'PinkBox Journal'} · {post.published_at?new Date(post.published_at).toLocaleDateString('en-IN'):''}</div><h1 className="mt-3 text-4xl font-bold md:text-5xl">{post.title}</h1>{post.excerpt&&<p className="mt-5 text-lg text-gray-600">{post.excerpt}</p>}<div className="prose prose-lg mt-10 max-w-none" dangerouslySetInnerHTML={{__html:html}}/>
 {isSanitaryArticle&&<section className="mt-12 rounded-3xl border border-[#f0d5df] bg-white p-6 md:p-8">
  <p className="text-xs font-bold uppercase tracking-widest text-[#d9295f]">Explore PinkBox sanitary care</p>
  <h2 className="mt-2 text-2xl font-bold text-[#2b1620]">Shop sanitary pads and 320mm packs</h2>
  <p className="mt-3 text-sm leading-6 text-gray-600">Compare available sanitary pad packs, sizes and current prices before choosing the option that suits you.</p>
  <Link href="/collections/sanitary-pads" className="mt-5 inline-flex items-center justify-center rounded-full bg-[#d9295f] px-6 py-3 text-sm font-semibold text-white">Browse sanitary pads</Link>
 </section>}
 </article></main>
}

const BLOG_SEO_OVERRIDES = {
 '320mm-sanitary-pads-length-guide': {
  title: '320mm Sanitary Pads: 32cm Length Guide | PinkBox',
  description: 'Learn what 320mm (32cm) means in sanitary pads, compare coverage and absorbency labels, then browse 320mm sanitary pad packs at PinkBox.',
 },
 'sanitary-pad-odour-control-guide': {
  title: 'Odor Control Sanitary Pads: What to Know | PinkBox',
  description: 'Understand odor and odour-control pad labels. Compare product wording and check pack details before choosing sanitary pads.',
 },
};

export async function generateMetadata({params}){
 const {slug}=await params; const {db,settings}=await getStore(); if(!settings)return {};
 const {data:post}=await db.from('website_blog_posts').select('title,excerpt,published_at,updated_at,slug,cover_image_url,seo_title,seo_description,seo_keywords,content').eq('company_id',settings.company_id).eq('slug',slug).eq('is_published',true).maybeSingle();
 const live=post ? await isPostLive(db,settings.company_id,post) : false;
 const image=post?.cover_image_url||post?.featured_image_url;
 const override=BLOG_SEO_OVERRIDES[slug]||{};
 const title=limitMetaText(override.title||post?.seo_title||post?.title,60);
 const rawDescription=override.description||post?.seo_description||post?.excerpt||'';
 const description=rawDescription?limitMetaText(rawDescription,160):undefined;
 return post&&live?{
  title,
  description,
  keywords:post.seo_keywords?post.seo_keywords.split(',').map(keyword=>keyword.trim()).filter(Boolean):undefined,
  alternates:{canonical:`/blog/${encodeURIComponent(post.slug)}`},
  openGraph:{title,description,url:absoluteUrl(`/blog/${encodeURIComponent(post.slug)}`),type:'article',images:image?[image]:undefined},
  twitter:{card:'summary_large_image',title,description,images:image?[image]:undefined}
 }:{title:settings.website_name||'PinkBox'};
}