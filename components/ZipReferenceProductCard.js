'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, Star } from 'lucide-react';
import { toAnalyticsItems, trackGa4Event } from '@/lib/analytics';
import { getProductUnitsSold } from '@/lib/product-units-sold';
import { getSampleProductRatingSummary } from '@/lib/sample-product-feedback';
import Image from 'next/image';
const money=(value)=>'₹'+Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const capitalizeFirstLetter=(value)=>{
 const text=String(value||'');
 const index=text.search(/[a-z]/i);
 return index<0?text:text.slice(0,index)+text[index].toUpperCase()+text.slice(index+1);
};
const getCardHighlights = (product) => {
 const clean = (value) => String(value || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .replace(/Please refer to the product photographs for visible details\.?/gi, '')
  .trim();
 const raw = clean(product?.short_description) || clean(product?.description);
 if (!raw) return [];
 const sentences = raw.match(/[^.!?]+[.!?]?/g)?.map((sentence) => sentence.trim()).filter(Boolean) || [];
 const openingRepeatsPackDetails = /\b(?:pack of\s+\d+|size\s+(?:s|m|l|xl|xxl|xxxl))\b/i.test(sentences[0] || '');
 const usefulSentences = sentences
  .slice(openingRepeatsPackDetails ? 1 : 0)
  .map((sentence) => sentence
   .replace(/^The manufacturer lists the matching Extra Sure XXL range as /i, 'The Extra Sure XXL range is described as ')
   .replace(/^The manufacturer lists its Extra Soft XXL range as /i, 'The Extra Soft XXL range is described as ')
   .replace(/^The manufacturer lists this Extra Sure value pack with /i, 'This Extra Sure value pack includes ')
   .replace(/^The manufacturer lists this cottony XXL range as /i, 'This cottony XXL range is listed as ')
   .replace(/^The manufacturer describes its (.+?) range with /i, 'The $1 range features ')
   .replace(/^The manufacturer describes the (.+?) range as /i, 'The $1 range features ')
   .replace(/^The manufacturer lists /i, 'Features include ')
   .replace(/^Manufacturer-listed (.+?) features include /i, '$1 features include ')
   .replace(/^The product[’']s 24 Care antibacterial packaging lists /i, '24 Care packaging highlights include ')
   .replace(/\s+as key features of the 7 Soft diaper range/ig, '')
   .replace(/\s+—features listed for the 7 Soft diaper range/ig, '')
   .replace(/\s+/g, ' ')
   .trim())
  .filter((sentence) => !/^(?:please\s+)?(?:check|refer|follow|confirm)\b.*\bpack\b/i.test(sentence))
  .filter((sentence) => !/^(?:select|choose)\b.*\bsize\b/i.test(sentence));
 const highlights = [];
 for (const sentence of usefulSentences) {
  const normalized = sentence
   .replace(/^(?:features include|other listed features include|product features include)\s*/i, '')
   .replace(/[.!?]+$/, '')
   .trim();
  const fragments = normalized.split(/[,;]\s*|\s+and\s+/i)
   .map((part) => part.replace(/^and\s+/i, '').trim())
   .filter((part) => part.length > 2);
  for (const fragment of fragments) {
   if (!highlights.some((item) => item.toLowerCase() === fragment.toLowerCase())) highlights.push(fragment);
   if (highlights.length >= 3) return highlights;
  }
 }
 return highlights.slice(0, 3);
};
const shouldUnoptimizeImage = (src) => {
  if (typeof src !== 'string') return true;
  return !(src.startsWith('/') || /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(src));
};
export default function ZipReferenceProductCard({product, priority = false, itemUnit = 'piece'}){
 const router=useRouter();
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const image=product.image_url||product.images?.[0]?.image_url||null;
 const bulkOnly=product.bulk_enquiry_only===true;
 const highlights=getCardHighlights(product);
 const reviewAverage=Number(product.review_average||0);
 const reviewCount=Number(product.review_count||0);
 const sampleRatingSummary=reviewCount > 0 ? null : getSampleProductRatingSummary(product.title, reviewCount);
 const displayedRating=reviewCount > 0 ? reviewAverage : Number(sampleRatingSummary?.rating || 0);
 const isSampleRating=reviewCount <= 0 && Boolean(sampleRatingSummary);
 const unitsSold=getProductUnitsSold(product.slug);
 const variants=Array.isArray(product.variants)?product.variants.filter((variant)=>variant?.is_active!==false):[];
 const canSellVariant=(variant)=>product.track_inventory===false||product.allow_backorder===true||Number(variant?.stock_quantity||0)>0;
 const preferredVariant=variants.find(canSellVariant)||variants[0]||null;
 const stockTracked=product.track_inventory!==false;
 const offerPrice=Number(preferredVariant?.price)>0?Number(preferredVariant.price):Number(product.price||0);
 const listPrice=Number(preferredVariant?.compare_at_price)>offerPrice?Number(preferredVariant.compare_at_price):Number(product.compare_at_price||0);
 const packText=[preferredVariant?.title,product.title].filter(Boolean).join(' ');
 const bonusPackMatch=packText.match(/\b(\d{1,3})\s*\+\s*(\d{1,3})\s*(?:pcs?|pieces|pads?|diapers?|nappies|counts?)\b/i);
 const packMatch=bonusPackMatch||packText.match(/\b(\d{1,3})\s*(?:pcs?|pieces|pads?|diapers?|nappies|counts?)\b/i);
 const packCount=bonusPackMatch?Number(bonusPackMatch[1])+Number(bonusPackMatch[2]):packMatch?Number(packMatch[1]):0;
 const perPiece=packCount>0?offerPrice/packCount:0;
 const available=!bulkOnly&&(variants.length>0
  ? Boolean(preferredVariant&&canSellVariant(preferredVariant))
  : (!stockTracked||product.allow_backorder||Number(product.stock_quantity||0)>0));
 async function addToCart(event,buyNow=false){
  event.preventDefault();event.stopPropagation();
  if(bulkOnly||!available||busy)return;
  setBusy(true);setMessage('');
  try{
   const stored=JSON.parse(localStorage.getItem('pinkbox_cart')||'[]');
   const current=Array.isArray(stored)?stored:[];
   const cartId=preferredVariant?product.id+':'+preferredVariant.id:product.id;
   const existing=current.find((item)=>item.id===cartId);
   const quantity=Number(existing?.quantity||0)+1;
   const max=stockTracked?Number(preferredVariant?preferredVariant.stock_quantity||0:product.stock_quantity||0):0;
   if(stockTracked&&max>0&&quantity>max&&!product.allow_backorder)throw new Error('Only '+max+' available');
   const cartImage=preferredVariant?.image_url||image;
   const item={
    ...product,
    id:cartId,
    product_id:product.id,
    variant_id:preferredVariant?.id||null,
    variant_title:preferredVariant?.title||null,
    sku:preferredVariant?.sku||product.sku,
    title:preferredVariant?product.title+' - '+preferredVariant.title:product.title,
    price:Number(preferredVariant?.price)>0?Number(preferredVariant.price):Number(product.price||0),
    image_url:cartImage,
    quantity:1,
    personalization:null,
    quantity_limit:max>0&&!product.allow_backorder?max:null,
    allow_backorder:Boolean(product.allow_backorder),
   };
   const next=existing?current.map((entry)=>entry.id===cartId?{...entry,...item,quantity}:entry):[...current,item];
   localStorage.setItem('pinkbox_cart',JSON.stringify(next));
   window.dispatchEvent(new Event('pinkbox-cart-updated'));
   // Record both Add to Cart and Buy Now card actions in the same purchase funnel.
   trackGa4Event('add_to_cart',{
    currency:'INR',
    value:Number(item.price||0),
    items:toAnalyticsItems([{...item,quantity:1}]),
   });
   if(buyNow){
    router.push('/checkout');
    return;
   }
   setMessage('Added to cart');
  }catch(error){setMessage(error instanceof Error?error.message:'Unable to add to cart');}
  finally{setBusy(false);}
 }
 return (
  <article className="group overflow-hidden rounded-xl border bg-card text-card-foreground shadow transition-shadow hover:shadow-md">
   <Link href={'/products/'+product.slug}>
    <div className="relative aspect-square overflow-hidden bg-muted">
     {product.is_best_seller && <span className="absolute left-3 top-3 z-10 rounded-full bg-primary px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-primary-foreground shadow-sm">Best Seller</span>}
     {image?<Image src={image} alt={product.title} width={600} height={600} sizes="(max-width: 639px) calc(100vw - 2rem), (max-width: 1023px) calc((100vw - 3rem) / 2), (max-width: 1279px) calc((100vw - 4rem) / 3), 25vw" unoptimized={shouldUnoptimizeImage(image)} className="h-full w-full object-contain p-3" preload={priority || undefined} fetchPriority={priority ? "high" : "auto"} loading={priority ? undefined : "lazy"} decoding="async"/>:<div className="flex h-full w-full items-center justify-center text-muted-foreground">No image</div>}
    </div>
    <div className="p-4">
     <h2 className="line-clamp-1 text-lg font-semibold text-card-foreground">{product.title}</h2>
     {(reviewCount > 0 || isSampleRating) && (
      <div
       className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs"
       aria-label={isSampleRating ? 'Sample rating ' + displayedRating.toFixed(2) + ' out of 5' : displayedRating.toFixed(1) + ' out of 5 from ' + reviewCount + ' verified PinkBox reviews'}
      >
       <span className="flex items-center gap-0.5" aria-hidden="true">
        {Array.from({length:5},(_,index)=>{
         const fill=displayedRating-index;
         return <span key={index} className="relative inline-flex h-3.5 w-3.5">
          <Star className="absolute inset-0 h-3.5 w-3.5 text-muted-foreground/35"/>
          {fill>=1
           ? <Star className="absolute inset-0 h-3.5 w-3.5 fill-primary text-primary"/>
           : fill>=0.5
            ? <span className="absolute inset-y-0 left-0 w-1/2 overflow-hidden"><Star className="h-3.5 w-3.5 fill-primary text-primary"/></span>
            : null}
         </span>;
        })}
       </span>
       <span className="font-semibold text-foreground">{isSampleRating ? displayedRating.toFixed(2) : displayedRating.toFixed(1)}</span>
       {isSampleRating
        ? <><span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">Rating</span><span className="text-[10px] text-muted-foreground">Illustrative preview</span></>
        : <span className="text-muted-foreground">({reviewCount.toLocaleString('en-IN')} verified reviews)</span>}
      </div>
     )}
     {bulkOnly ? (
      <div className="mt-2 rounded-lg bg-primary/5 p-3">
       <p className="text-sm font-bold text-primary">Bulk Enquiry Only</p>
       <p className="mt-1 text-xs text-muted-foreground">Bulk pricing on request</p>
      </div>
     ) : (
      <div className="mt-2 flex flex-wrap items-baseline gap-2">
       <p className="text-lg font-bold text-foreground">{money(offerPrice)}</p>
       {listPrice>=offerPrice&&listPrice>0&&<><p className={'text-sm text-muted-foreground '+(listPrice>offerPrice?'line-through':'')}>MRP {money(listPrice)}</p>{listPrice>offerPrice&&<span className="text-xs font-semibold text-primary">{Math.round((1-offerPrice/listPrice)*100)}% off</span>}</>}
      </div>
     )}
     {unitsSold>0&&(
      <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800" aria-label={unitsSold.toLocaleString('en-IN') + ' units sold'}>
       <span aria-hidden="true">↗</span>
       {unitsSold.toLocaleString('en-IN')}+ units sold
      </p>
     )}
     {highlights.length>0&&(
      <ul className="mt-1.5 space-y-1 text-xs leading-5 text-muted-foreground">
       {highlights.map((highlight,index)=><li key={index} className="flex items-start gap-1.5"><span className="mt-0.5 text-primary" aria-hidden="true">•</span><span>{capitalizeFirstLetter(highlight)}</span></li>)}
      </ul>
     )}
     {!bulkOnly&&packCount>0&&<p className="mt-1 text-xs text-muted-foreground">{packCount} {packCount===1?itemUnit:itemUnit+'s'} · {money(perPiece)} per {itemUnit}</p>}
     {!bulkOnly&&!available&&<p className="mt-2 text-xs font-semibold text-muted-foreground">Currently out of stock</p>}
    </div>
   </Link>
   <div className="px-4 pb-4">
    {bulkOnly ? (
     <Link href={'/products/'+product.slug} className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground shadow transition-colors hover:bg-primary/90">Request Bulk Quote</Link>
    ) : (
     <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={(event)=>addToCart(event,false)} disabled={busy||!available} className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-md border border-primary bg-background px-2 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/5 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm">
       {busy&&<Loader2 className="h-4 w-4 animate-spin"/>}{busy?'Adding…':available?'Add to Cart':'Out of stock'}
      </button>
      <button type="button" onClick={(event)=>addToCart(event,true)} disabled={busy||!available} className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-md bg-primary px-2 py-2 text-xs font-semibold text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm">
       {busy&&<Loader2 className="h-4 w-4 animate-spin"/>}{busy?'Please wait…':'Buy Now'}
      </button>
     </div>
    )}
    {message&&<p className="mt-2 text-center text-xs text-muted-foreground" role="status">{message}</p>}
   </div>
  </article>
 );
}
