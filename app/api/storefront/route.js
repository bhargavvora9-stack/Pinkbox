import { createAdminClient } from '@/lib/supabase-admin';
import { runWebsiteAutomations } from '@/lib/website-automation';
import { filterAvailableProducts } from '@/lib/product-availability';
import { isContentLiveForAvailableCategory } from '@/lib/available-content';
import { buildProductMetaDescription } from '@/lib/seo';
import { isValidIndianPhone } from '@/lib/indian-phone';

function cleanAttributionText(value, maxLength = 180) {
 return String(value || '').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,maxLength);
}

function cleanAttributionTouch(value) {
 if(!value || typeof value!=='object' || Array.isArray(value)) return null;
 const clickIds=value.click_ids&&typeof value.click_ids==='object'&&!Array.isArray(value.click_ids)
  ? Object.fromEntries(['gclid','fbclid','wbraid','gbraid','msclkid'].map(k=>[k,cleanAttributionText(value.click_ids[k],240)]).filter(([,v])=>v))
  : {};
 return {
  source:cleanAttributionText(value.source,100).toLowerCase()||'direct',
  medium:cleanAttributionText(value.medium,100).toLowerCase()||'(none)',
  campaign:cleanAttributionText(value.campaign,180),
  content:cleanAttributionText(value.content,180),
  term:cleanAttributionText(value.term,180),
  referrer_host:cleanAttributionText(value.referrer_host,253).toLowerCase(),
  landing_page:cleanAttributionText(value.landing_page,500),
  captured_at:cleanAttributionText(value.captured_at,40),
  ...(Object.keys(clickIds).length?{click_ids:clickIds}:{})
 };
}

function cleanOrderAttribution(value) {
 if(!value || typeof value!=='object' || Array.isArray(value)) return null;
 const firstTouch=cleanAttributionTouch(value.first_touch);
 const lastTouch=cleanAttributionTouch(value.last_touch);
 const currentTouch=cleanAttributionTouch(value.current_touch);
 if(!firstTouch&&!lastTouch&&!currentTouch) return null;
 return {
  visitor_id:cleanAttributionText(value.visitor_id,36),
  session_id:cleanAttributionText(value.session_id,36),
  ...(firstTouch?{first_touch:firstTouch}:{}),
  ...(lastTouch?{last_touch:lastTouch}:{}),
  ...(currentTouch?{current_touch:currentTouch}:{})
 };
}

async function getStore(){
 const db=createAdminClient();
 const {data:settings}=await db.from('website_settings').select('*').eq('slug','pinkbox').eq('status','active').maybeSingle();
 if(!settings)return {db,settings:null,onlinePaymentReady:false,checkoutEnabled:process.env.VERCEL_ENV==='production'};

 const {data:razorpay}=await db
  .from('website_payment_methods')
  .select('config')
  .eq('company_id',settings.company_id)
  .eq('provider','razorpay')
  .eq('is_active',true)
  .order('updated_at',{ascending:false})
  .limit(1)
  .maybeSingle();

 const cfg=razorpay?.config||{};
 const dbReady=Boolean(cfg.key_id && cfg.key_secret) || Boolean(cfg.razorpay_key_id && cfg.razorpay_key_secret);
 const envReady=Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
 const isProductionDeployment=process.env.VERCEL_ENV==='production';
 // Preview/local deployments share the production database, so they must never
 // offer online payment or write checkout data to the live store.
 const onlinePaymentReady=Boolean(settings.online_payment_enabled&&isProductionDeployment&&(dbReady||envReady));
 const checkoutEnabled=isProductionDeployment;
 return {db,settings,onlinePaymentReady,checkoutEnabled};
}

export async function GET(request){
 try{
  const {db,settings,onlinePaymentReady,checkoutEnabled}=await getStore();
  if(!settings)return Response.json({error:'PinkBox store is not configured.'},{status:404});
  const c=settings.company_id,now=new Date().toISOString();
  const [products,categories,banners,sections,pages,menu,theme,footer,blog,images,mappings,reviews,variants]=await Promise.all([
   db.from('website_products').select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,gst_percent,stock_quantity,low_stock_threshold,track_inventory,allow_backorder,featured,is_active,seo_title,seo_description,cod_override,online_payment_override,shipping_charge_override,requires_personalization,personalization_label').eq('company_id',c).eq('is_active',true).or('sku.like.MDH-%,sku.like.BAG-%').gt('price',0).order('created_at',{ascending:false}),
   db.from('website_categories').select('id,name,slug,parent_id,image_url,sort_order').eq('company_id',c).eq('is_active',true).order('sort_order'),
   db.from('website_banners').select('id,title,subtitle,image_url,mobile_image_url,button_text,button_url,sort_order,starts_at,ends_at').eq('company_id',c).eq('is_active',true).order('sort_order'),
   db.from('website_homepage_sections').select('id,section_type,title,settings,sort_order').eq('company_id',c).eq('is_active',true).order('sort_order'),
   db.from('website_pages').select('id,title,slug,content,seo_title,seo_description').eq('company_id',c).eq('is_published',true).order('title'),
   db.from('website_menus').select('location,name,items').eq('company_id',c).eq('location','header').maybeSingle(),
   db.from('website_theme_settings').select('*').eq('company_id',c).maybeSingle(),
   db.from('website_footer_settings').select('*').eq('company_id',c).maybeSingle(),
   db.from('website_blog_posts').select('id,title,slug,excerpt,content,cover_image_url,published_at').eq('company_id',c).eq('is_published',true).lte('published_at',now).order('published_at',{ascending:false}).limit(20),
   db.from('website_product_images').select('id,product_id,image_url,alt_text,sort_order,is_primary').eq('company_id',c).order('sort_order'),
   db.from('website_product_categories').select('product_id,category_id').eq('company_id',c),
   db.from('website_product_reviews').select('id,product_id,customer_name,rating,title,review_text,is_featured,created_at').eq('company_id',c).eq('is_approved',true).order('is_featured',{ascending:false}).order('created_at',{ascending:false}).limit(30),
   db.from('website_product_variants').select('product_id,stock_quantity,is_active').eq('company_id',c).eq('is_active',true)
  ]);
  const qErr=[products,categories,banners,sections,pages,menu,theme,footer,blog,images,mappings,reviews,variants].find(x=>x.error)?.error;
  if(qErr)return Response.json({error:qErr.message},{status:500});
  const activeBanners=(banners.data||[]).filter(x=>(!x.starts_at||x.starts_at<=now)&&(!x.ends_at||x.ends_at>=now));
  const imageMap={}; const imageListMap={};
  (images.data||[]).forEach(x=>{if(!imageListMap[x.product_id])imageListMap[x.product_id]=[];imageListMap[x.product_id].push(x);if(!imageMap[x.product_id]||x.is_primary)imageMap[x.product_id]=x.image_url;});
  const catMap={};(mappings.data||[]).forEach(x=>{if(!catMap[x.product_id])catMap[x.product_id]=x.category_id});
  const productData=(products.data||[]).map(p=>{const fallback=p.sku?.startsWith('MDH-')?`/catalog-products/${p.sku.toLowerCase()}.webp`:null;const productImages=imageListMap[p.id]?.length?imageListMap[p.id]:(fallback?[{image_url:fallback,alt_text:p.title,is_primary:true,sort_order:0}]:[]);return {...p,image_url:imageMap[p.id]||fallback,images:productImages,category_id:catMap[p.id]||null};});
  const saleableProducts=filterAvailableProducts(productData,variants.data||[],{includeOutOfStock:true});
  const publicProducts=saleableProducts.map(product=>({...product,seo_description:buildProductMetaDescription({...product,variants:(variants.data||[]).filter(variant=>variant.product_id===product.id)})}));
  const saleableProductIds=new Set(saleableProducts.map(product=>product.id));
  const visibleCategoryIds=new Set((mappings.data||[]).filter(mapping=>saleableProductIds.has(mapping.product_id)).map(mapping=>mapping.category_id));
  const visibleCategories=(categories.data||[]).filter(category=>visibleCategoryIds.has(category.id)||category.slug==='bags');
  const contentContext={categories:categories.data||[],products:saleableProducts,mappings:mappings.data||[]};
  const publicPages=(pages.data||[]).filter(page=>isContentLiveForAvailableCategory(page,contentContext,{keepUncategorized:true}));
  const publicBlog=(blog.data||[]).filter(post=>isContentLiveForAvailableCategory(post,contentContext,{keepUncategorized:false}));
  const publicReviews=(reviews.data||[]).filter(review=>saleableProductIds.has(review.product_id));
  const url=new URL(request.url),slug=url.searchParams.get('product');
  const selectedProduct=slug?publicProducts.find(p=>p.slug===slug)||null:null;
  const productReviews=slug&&selectedProduct?(reviews.data||[]).filter(r=>r.product_id===selectedProduct.id):null;
  return Response.json({settings:{website_name:settings.website_name,slug:settings.slug,logo_url:settings.logo_url,favicon_url:settings.favicon_url,whatsapp_number:settings.whatsapp_number,phone:settings.phone,email:settings.email,address:settings.address,gstin:settings.gstin,currency:settings.currency,timezone:settings.timezone,cod_enabled:settings.cod_enabled,online_payment_enabled:onlinePaymentReady,checkout_enabled:checkoutEnabled,shipping_enabled:settings.shipping_enabled,free_shipping_threshold:settings.free_shipping_threshold,default_shipping_charge:settings.default_shipping_charge,cod_fee:settings.cod_fee,meta_title:settings.meta_title,meta_description:settings.meta_description,ga4_measurement_id:settings.ga4_measurement_id,meta_pixel_id:settings.meta_pixel_id},products:publicProducts,categories:visibleCategories,banners:activeBanners,sections:sections.data||[],pages:publicPages,menu:menu.data||null,theme:theme.data||null,footer:footer.data||null,blog:publicBlog,reviews:publicReviews,selectedProduct,productReviews});
 }catch(error){console.error('Storefront GET failed:',error);return Response.json({error:error instanceof Error?error.message:'Storefront is temporarily unavailable.'},{status:500})}
}

export async function POST(request){
 try{
  const {db,settings,onlinePaymentReady}=await getStore();
  if(!settings)return Response.json({error:'PinkBox store is not configured.'},{status:404});
  const b=await request.json().catch(()=>null);if(!b)return Response.json({error:'Invalid JSON.'},{status:400});
  // Preview deployments share the live Supabase database. Keep all storefront
  // POST operations read-only outside production (including abandoned-cart writes).
  if(process.env.VERCEL_ENV!=='production'){
   return Response.json({error:'Checkout submissions are disabled on preview deployments. Use the live PinkBox website to place an order.'},{status:403});
  }
  const c=settings.company_id;
  const requestedPayment=String(b.payment_method||'COD').trim().toUpperCase();
  if(!['COD','ONLINE'].includes(requestedPayment))return Response.json({error:'Invalid payment method.'},{status:400});
  if(requestedPayment==='ONLINE'&&!onlinePaymentReady)return Response.json({error:'Online payment is currently unavailable. Please refresh checkout or contact PinkBox support.'},{status:400});
  if(b.action==='abandoned_cart'){
   if(!b.session_id)return Response.json({error:'session_id is required.'},{status:400});
   const payload={company_id:c,session_id:String(b.session_id).slice(0,200),customer_name:String(b.name||'').trim()||null,customer_phone:String(b.phone||'').trim()||null,customer_email:String(b.email||'').trim()||null,cart_items:Array.isArray(b.items)?b.items:[],total_amount:Number(b.subtotal||0),attribution:cleanOrderAttribution(b.attribution)||{},status:'abandoned',recovered:false,recovered_order_id:null,last_activity_at:new Date().toISOString(),updated_at:new Date().toISOString()};
   const {data,error}=await db.from('website_abandoned_carts').upsert(payload,{onConflict:'company_id,session_id'}).select('id,status').single();
   if(error)return Response.json({error:error.message},{status:500});
   return Response.json({data});
  }
  if(!Array.isArray(b.items)||!b.items.length)return Response.json({error:'At least one product is required.'},{status:400});
  const address={name:String(b.name||'').trim(),phone:String(b.phone||'').trim(),email:String(b.email||'').trim()||null,address:String(b.address||'').trim(),pincode:String(b.pincode||'').trim(),city:String(b.city||'').trim(),state:String(b.state||'').trim()};
  if(address.name.length<2||address.address.length<5)return Response.json({error:'Enter your full name and delivery address.'},{status:400});
  if(!isValidIndianPhone(address.phone))return Response.json({error:'Enter a valid 10-digit Indian mobile number (or include +91).'},{status:400});
  if(!/^[1-9][0-9]{5}$/.test(address.pincode))return Response.json({error:'Enter a valid 6-digit Indian PIN code.'},{status:400});
  const normalizedItems=b.items.map(x=>({product_id:x.product_id||x.id,variant_id:x.variant_id||null,quantity:Number(x.quantity||1),personalization:typeof x.personalization==='string'?x.personalization.trim().slice(0,60):null}));
  const requestedProductIds=[...new Set(normalizedItems.map(item=>item.product_id).filter(Boolean))];
  const {data:catalogProducts,error:catalogError}=await db.from('website_products').select('id,sku,is_active,price').eq('company_id',c).in('id',requestedProductIds);
  if(catalogError)return Response.json({error:'Unable to validate cart products.'},{status:500});
  const allowedIds=new Set((catalogProducts||[]).filter(product=>product.is_active===true&&/^(MDH-|BAG-)/i.test(String(product.sku||''))&&Number(product.price||0)>0).map(product=>product.id));
  if(!normalizedItems.length||normalizedItems.some(item=>!item.product_id||!allowedIds.has(item.product_id)||!Number.isFinite(item.quantity)||item.quantity<=0))return Response.json({error:'Your cart contains a product that is no longer listed. Please refresh your cart and try again.'},{status:400});
  const {data,error}=await db.rpc('place_website_order',{p_company_id:c,p_name:address.name,p_phone:address.phone,p_email:address.email,p_address:address,p_items:normalizedItems,p_payment_method:requestedPayment,p_note:String(b.note||'').trim()||null,p_coupon_code:String(b.coupon_code||'').trim()||null});
  if(error)return Response.json({error:error.message.replace(/^.*ERROR:\s*/,'')},{status:400});
  if(data?.order_id&&b.session_id)await db.from('website_abandoned_carts').update({status:'recovered',recovered:true,recovered_order_id:data.order_id,updated_at:new Date().toISOString()}).eq('company_id',c).eq('session_id',String(b.session_id));
  if(data?.order_id){
   const orderAttribution=cleanOrderAttribution(b.attribution);
   if(orderAttribution){
    const {error:attributionError}=await db.from('website_orders')
     .update({attribution:orderAttribution})
     .eq('company_id',c).eq('id',data.order_id);
    if(attributionError)console.error('Order attribution persistence failed:',attributionError.message);
   }
  }
  if(data?.order_id){
   const {data:createdOrder,error:createdOrderError}=await db.from('website_orders')
    .select('id,tracking_token,order_number,customer_name,customer_phone,customer_email,order_status,is_test')
    .eq('company_id',c).eq('id',data.order_id).maybeSingle();
   if(createdOrderError){
    console.error('Created order lookup failed:',createdOrderError.message);
   }else{
    data.tracking_token=createdOrder?.tracking_token||null;
   }
   // Only an explicit database is_test=false value can trigger analytics purchases.
   data.is_test=Boolean(createdOrderError || !createdOrder || createdOrder.is_test !== false);
   try{
    await runWebsiteAutomations({companyId:c,trigger:'order_created',order:createdOrder||{id:data.order_id,order_status:'pending',customer_email:address.email,customer_phone:address.phone,order_number:data.order_number}});
   }catch(e){console.error('Order-created automation failed:',e)}
   try{
    const {data:moves,error:movesError}=await db.from('website_inventory_transactions')
      .select('product_id,variant_id,quantity_after')
      .eq('company_id',c).eq('reference_type','website_order').eq('reference_id',data.order_id);
    if(movesError)throw movesError;
    const productIds=[...new Set((moves||[]).map(x=>x.product_id).filter(Boolean))];
    const variantIds=[...new Set((moves||[]).map(x=>x.variant_id).filter(Boolean))];
    const [products,variants]=await Promise.all([
      productIds.length?db.from('website_products').select('id,title,sku,stock_quantity,low_stock_threshold').eq('company_id',c).in('id',productIds):Promise.resolve({data:[],error:null}),
      variantIds.length?db.from('website_product_variants').select('id,product_id,title,sku,stock_quantity,low_stock_threshold').eq('company_id',c).in('id',variantIds):Promise.resolve({data:[],error:null}),
    ]);
    if(products.error||variants.error)throw (products.error||variants.error);
    const productMap=new Map((products.data||[]).map(x=>[x.id,x]));
    const variantMap=new Map((variants.data||[]).map(x=>[x.id,x]));
    const latestMoves=new Map();
    for(const move of moves||[]){
      const key=move.variant_id||move.product_id;
      const previous=latestMoves.get(key);
      if(!previous||Number(move.quantity_after)<Number(previous.quantity_after))latestMoves.set(key,move);
    }
    for(const move of latestMoves.values()){
      const product=productMap.get(move.product_id);
      const variant=move.variant_id?variantMap.get(move.variant_id):null;
      const threshold=Number(variant?.low_stock_threshold??product?.low_stock_threshold??5);
      const currentStock=Number(variant?.stock_quantity??product?.stock_quantity??move.quantity_after);
      if(product&&currentStock<=threshold){
        await runWebsiteAutomations({
          companyId:c,trigger:'low_stock',
          order:{
            product_title:variant?product.title+' · '+variant.title:product.title,
            product_sku:variant?.sku||product.sku||'',
            stock_quantity:currentStock,
            low_stock_threshold:threshold,
          },
        });
      }
    }
   }catch(e){console.error('Order low-stock automation failed:',e)}
  }
  return Response.json(data,{status:201});
 }catch(error){console.error('Storefront POST failed:',error);return Response.json({error:error instanceof Error?error.message:'Storefront request failed.'},{status:500})}
}
