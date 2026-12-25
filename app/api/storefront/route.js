import { createAdminClient } from '@/lib/supabase-admin';
import { runWebsiteAutomations } from '@/lib/website-automation';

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
 if(!settings)return {db,settings:null,onlinePaymentReady:false};

 // Preview deployments share PinkBox's production Supabase database. Never
 // read the production Razorpay credentials or enable checkout in that runtime.
 if(process.env.VERCEL_ENV==='preview')return {db,settings,onlinePaymentReady:false};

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
 const onlinePaymentReady=Boolean(settings.online_payment_enabled && (dbReady || envReady));
 return {db,settings,onlinePaymentReady};
}

export async function GET(request){
 try{
  const {db,settings,onlinePaymentReady}=await getStore();
  if(!settings)return Response.json({error:'PinkBox store is not configured.'},{status:404});
  const c=settings.company_id,now=new Date().toISOString();
  const [products,categories,banners,sections,pages,menu,theme,footer,blog,images,mappings,reviews]=await Promise.all([
   db.from('website_products').select('id,sku,title,slug,short_description,description,brand,price,compare_at_price,gst_percent,stock_quantity,low_stock_threshold,track_inventory,allow_backorder,bulk_enquiry_only,featured,is_active,seo_title,seo_description,cod_override,online_payment_override,shipping_charge_override,requires_personalization,personalization_label').eq('company_id',c).eq('is_active',true).order('created_at',{ascending:false}),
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
   db.from('website_product_reviews').select('id,product_id,customer_name,rating,title,review_text,is_featured,created_at').eq('company_id',c).eq('is_approved',true).order('is_featured',{ascending:false}).order('created_at',{ascending:false}).limit(30)
  ]);
  const qErr=[products,categories,banners,sections,pages,menu,theme,footer,blog,images,mappings,reviews].find(x=>x.error)?.error;
  if(qErr)return Response.json({error:qErr.message},{status:500});
  const activeBanners=(banners.data||[]).filter(x=>(!x.starts_at||x.starts_at<=now)&&(!x.ends_at||x.ends_at>=now));
  const imageMap={}; const imageListMap={};
  (images.data||[]).forEach(x=>{if(!imageListMap[x.product_id])imageListMap[x.product_id]=[];imageListMap[x.product_id].push(x);if(!imageMap[x.product_id]||x.is_primary)imageMap[x.product_id]=x.image_url;});
  const catMap={};(mappings.data||[]).forEach(x=>{if(!catMap[x.product_id])catMap[x.product_id]=x.category_id});
  const productData=(products.data||[]).map(p=>({
   ...p,
   ...(p.bulk_enquiry_only?{price:null,compare_at_price:null,gst_percent:null}:{}),
   image_url:imageMap[p.id]||null,
   images:imageListMap[p.id]||[],
   category_id:catMap[p.id]||null
  }));
  const url=new URL(request.url),slug=url.searchParams.get('product');
  const selectedProduct=slug?productData.find(p=>p.slug===slug)||null:null;
  const productReviews=slug&&selectedProduct?(reviews.data||[]).filter(r=>r.product_id===selectedProduct.id):null;
  return Response.json({settings:{website_name:settings.website_name,slug:settings.slug,logo_url:settings.logo_url,favicon_url:settings.favicon_url,whatsapp_number:settings.whatsapp_number,phone:settings.phone,email:settings.email,address:settings.address,gstin:settings.gstin,currency:settings.currency,timezone:settings.timezone,cod_enabled:settings.cod_enabled,online_payment_enabled:onlinePaymentReady,online_payment_forced_off:process.env.VERCEL_ENV==='preview',shipping_enabled:settings.shipping_enabled,free_shipping_threshold:settings.free_shipping_threshold,default_shipping_charge:settings.default_shipping_charge,meta_title:settings.meta_title,meta_description:settings.meta_description,ga4_measurement_id:settings.ga4_measurement_id,meta_pixel_id:settings.meta_pixel_id},products:productData,categories:categories.data||[],banners:activeBanners,sections:sections.data||[],pages:pages.data||[],menu:menu.data||null,theme:theme.data||null,footer:footer.data||null,blog:blog.data||[],reviews:reviews.data||[],selectedProduct,productReviews});
 }catch(error){console.error('Storefront GET failed:',error);return Response.json({error:error instanceof Error?error.message:'Storefront is temporarily unavailable.'},{status:500})}
}

export async function POST(request){
 try{
  const {db,settings,onlinePaymentReady}=await getStore();
  if(!settings)return Response.json({error:'PinkBox store is not configured.'},{status:404});
  const b=await request.json().catch(()=>null);if(!b)return Response.json({error:'Invalid JSON.'},{status:400});
  const c=settings.company_id;
  const requestedPayment=String(b.payment_method||'COD').trim().toUpperCase();
  if(!['COD','ONLINE'].includes(requestedPayment))return Response.json({error:'Invalid payment method.'},{status:400});
  if(requestedPayment==='ONLINE'&&!onlinePaymentReady)return Response.json({error:'Online payment is currently unavailable. Please choose Cash on Delivery.'},{status:400});
  if(b.action==='abandoned_cart'){
   if(!b.session_id)return Response.json({error:'session_id is required.'},{status:400});
   const payload={company_id:c,session_id:String(b.session_id).slice(0,200),customer_name:String(b.name||'').trim()||null,customer_phone:String(b.phone||'').trim()||null,customer_email:String(b.email||'').trim()||null,cart_items:Array.isArray(b.items)?b.items:[],total_amount:Number(b.subtotal||0),attribution:cleanOrderAttribution(b.attribution)||{},status:'abandoned',last_activity_at:new Date().toISOString(),updated_at:new Date().toISOString()};
   const {data,error}=await db.from('website_abandoned_carts').upsert(payload,{onConflict:'company_id,session_id'}).select('id,status').single();
   if(error)return Response.json({error:error.message},{status:500});
   return Response.json({data});
  }
  if(!b.name||!b.phone||!b.address||!Array.isArray(b.items)||!b.items.length)return Response.json({error:'Name, phone, address and at least one product are required.'},{status:400});
  const address={name:String(b.name).trim(),phone:String(b.phone).trim(),email:String(b.email||'').trim()||null,address:String(b.address).trim(),pincode:String(b.pincode||'').trim(),city:String(b.city||'').trim(),state:String(b.state||'').trim()};
  const normalizedItems=b.items.map(x=>({product_id:x.product_id||x.id,variant_id:x.variant_id||null,quantity:Number(x.quantity||1),personalization:typeof x.personalization==='string'?x.personalization.trim().slice(0,60):null}));
  const {data,error}=await db.rpc('place_website_order',{p_company_id:c,p_name:address.name,p_phone:address.phone,p_email:address.email,p_address:address,p_items:normalizedItems,p_payment_method:requestedPayment,p_note:String(b.note||'').trim()||null,p_coupon_code:String(b.coupon_code||'').trim()||null});
  if(error)return Response.json({error:error.message.replace(/^.*ERROR:\s*/,'')},{status:400});
  if(data?.order_id&&b.session_id)await db.from('website_abandoned_carts').update({status:'recovered',recovered_order_id:data.order_id,updated_at:new Date().toISOString()}).eq('company_id',c).eq('session_id',String(b.session_id));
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
    .select('id,tracking_token,order_number,customer_name,customer_phone,customer_email,order_status')
    .eq('company_id',c).eq('id',data.order_id).maybeSingle();
   if(createdOrderError){
    console.error('Created order lookup failed:',createdOrderError.message);
   }else{
    data.tracking_token=createdOrder?.tracking_token||null;
   }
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
