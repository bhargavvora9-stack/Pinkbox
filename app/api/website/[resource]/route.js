import { getWebsiteAdminContext, cleanString, slugify, audit, jsonError } from '@/lib/website-admin';
import { createAdminClient } from '@/lib/supabase-admin';
import { runWebsiteAutomations } from '@/lib/website-automation';
import { revalidateTag } from 'next/cache';

const TABLES = { settings:'website_settings', categories:'website_categories', products:'website_products', images:'website_product_images', orders:'website_orders', pages:'website_pages', banners:'website_banners', 'homepage-sections':'website_homepage_sections', navigation:'website_menus', discounts:'website_discounts', subscribers:'website_newsletter_subscribers', 'bulk-enquiries':'website_bulk_enquiries' };
const SAFE_LIMIT = 200;
const ORDER_ADMIN_SELECT = 'id,company_id,order_number,customer_id,customer_name,customer_phone,customer_email,shipping_address,billing_address,subtotal,discount_amount,shipping_amount,cod_fee,tax_amount,total_amount,payment_method,payment_status,order_status,notes,created_at,updated_at,coupon_code';
const DEFAULT_STORE_NAME = 'PinkBox';
const DEFAULT_STORE_SLUG = 'pinkbox';
const tableFor = resource => TABLES[resource];


function validateProductPayload(body, existing = null) {
  const title = body.title === undefined ? existing?.title : body.title;
  if (!String(title || '').trim()) return 'Product title is required.';

  const priceRaw = body.price === undefined ? existing?.price : body.price;
  const price = Number(priceRaw);
  if (!Number.isFinite(price) || price < 0) return 'Selling price must be a valid non-negative number.';

  const isActiveRaw = body.is_active === undefined ? existing?.is_active : body.is_active;
  const isActive = isActiveRaw === undefined ? true : isActiveRaw === true || isActiveRaw === 'true';
  const bulkOnlyRaw = body.bulk_enquiry_only === undefined ? existing?.bulk_enquiry_only : body.bulk_enquiry_only;
  const isBulkOnly = bulkOnlyRaw === true || String(bulkOnlyRaw).toLowerCase() === 'true';
  if (isActive && price <= 0 && !isBulkOnly) return 'Active retail products must have a selling price greater than zero.';

  const numericFields = [
    ['compare_at_price', 'Compare-at price'],
    ['cost_price', 'Cost price'],
    ['gst_percent', 'GST percentage'],
    ['weight', 'Weight'],
    ['low_stock_threshold', 'Low-stock threshold'],
    ['shipping_charge_override', 'Shipping charge override'],
  ];
  for (const [key, label] of numericFields) {
    if (body[key] === undefined || body[key] === null || body[key] === '') continue;
    const value = Number(body[key]);
    if (!Number.isFinite(value) || value < 0) return `${label} must be a valid non-negative number.`;
    if (key === 'gst_percent' && value > 100) return 'GST percentage cannot exceed 100.';
  }

  const compareRaw = body.compare_at_price === undefined ? existing?.compare_at_price : body.compare_at_price;
  if (compareRaw !== undefined && compareRaw !== null && compareRaw !== '') {
    const compareAt = Number(compareRaw);
    if (Number.isFinite(compareAt) && compareAt < price) return 'Compare-at price cannot be lower than the selling price.';
  }
  return null;
}

function getCompanyStorageObject(imageUrl, companyId) {
  try {
    const url = new URL(imageUrl);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl || url.origin !== new URL(supabaseUrl).origin) return null;
    const match = url.pathname.match(/^\/storage\/v1\/object\/public\/(product-images|website-images)\/(.+)$/);
    if (!match) return null;
    const path = decodeURIComponent(match[2]);
    if (!path.startsWith(`${companyId}/`)) return null;
    return { bucket: match[1], path, imageUrl };
  } catch {
    return null;
  }
}

async function cleanupProductImageObjects(images, companyId) {
  const candidates = (images || [])
    .map(image => getCompanyStorageObject(image.image_url, companyId))
    .filter(Boolean);
  if (!candidates.length) return [];

  const admin = createAdminClient();
  const imageUrls = [...new Set(candidates.map(candidate => candidate.imageUrl))];
  const referenceColumns = [
    ['website_product_images', 'image_url'],
    ['website_product_variants', 'image_url'],
    ['website_banners', 'image_url'],
    ['website_banners', 'mobile_image_url'],
    ['website_blog_posts', 'cover_image_url'],
    ['website_brands', 'logo_url'],
    ['website_categories', 'image_url'],
    ['website_collections', 'image_url'],
    ['website_pages', 'image_url'],
    ['website_settings', 'logo_url'],
    ['website_settings', 'favicon_url'],
  ];

  const referenceChecks = await Promise.all(referenceColumns.map(([table, column]) =>
    admin
      .from(table)
      .select(column)
      .eq('company_id', companyId)
      .in(column, imageUrls)
      .limit(5000)
  ));
  const failedCheck = referenceChecks.find(result => result.error);
  if (failedCheck) {
    return [`Could not verify every shared image reference; no files were removed: ${failedCheck.error.message}`];
  }

  const contentColumns = [
    ['website_pages', 'content'],
    ['website_pages', 'seo_description'],
    ['website_blog_posts', 'content'],
    ['website_blog_posts', 'seo_description'],
    ['website_homepage_sections', 'settings'],
    ['website_theme_settings', 'settings'],
    ['website_products', 'description'],
    ['website_products', 'short_description'],
    ['website_products', 'seo_description'],
    ['website_categories', 'description'],
    ['website_categories', 'seo_description'],
    ['website_collections', 'description'],
    ['website_brands', 'description'],
  ];
  const contentChecks = await Promise.all(contentColumns.map(([table, column]) =>
    admin
      .from(table)
      .select(column)
      .eq('company_id', companyId)
      .limit(5000)
  ));
  const failedContentCheck = contentChecks.find(result => result.error);
  if (failedContentCheck) {
    return [`Could not verify rich-text image references; no files were removed: ${failedContentCheck.error.message}`];
  }
  if (referenceChecks.some(result => (result.data || []).length >= 5000)
      || contentChecks.some(result => (result.data || []).length >= 5000)) {
    return ['Image reference scan reached its safety limit; no files were removed.'];
  }

  const inUse = new Set();
  referenceChecks.forEach((result, index) => {
    const column = referenceColumns[index][1];
    (result.data || []).forEach(row => {
      if (row[column]) inUse.add(row[column]);
    });
  });
  const contentSnapshots = contentChecks.map((result, index) => ({
    column: contentColumns[index][1],
    data: result.data || [],
  }));
  for (const candidate of candidates) {
    const url = candidate.imageUrl;
    const embeddedReference = contentSnapshots.some(snapshot =>
      snapshot.data.some(row => String(JSON.stringify(row[snapshot.column] ?? '')).includes(url))
    );
    if (embeddedReference) inUse.add(url);
  }

  const objectsByBucket = new Map();
  for (const candidate of candidates) {
    if (inUse.has(candidate.imageUrl)) continue;
    if (!objectsByBucket.has(candidate.bucket)) objectsByBucket.set(candidate.bucket, []);
    objectsByBucket.get(candidate.bucket).push(candidate.path);
  }

  const failures = [];
  for (const [bucket, paths] of objectsByBucket) {
    const { error } = await admin.storage.from(bucket).remove([...new Set(paths)]);
    if (error) failures.push(`${bucket}: ${error.message}`);
  }
  return failures;
}

function validateDiscountPayload(body) {
  if (body.discount_type !== undefined && !['percentage', 'fixed'].includes(body.discount_type)) return 'Discount type must be percentage or fixed.';
  if (body.value !== undefined && (!Number.isFinite(Number(body.value)) || Number(body.value) < 0)) return 'Discount value must be zero or greater.';
  if (body.minimum_order_amount !== undefined && body.minimum_order_amount !== '' && (!Number.isFinite(Number(body.minimum_order_amount)) || Number(body.minimum_order_amount) < 0)) return 'Minimum order amount must be zero or greater.';
  if (body.maximum_discount_amount !== undefined && body.maximum_discount_amount !== '' && body.maximum_discount_amount !== null && (!Number.isFinite(Number(body.maximum_discount_amount)) || Number(body.maximum_discount_amount) < 0)) return 'Maximum discount must be zero or greater.';
  if (body.usage_limit !== undefined && body.usage_limit !== '' && body.usage_limit !== null && (!Number.isInteger(Number(body.usage_limit)) || Number(body.usage_limit) < 1)) return 'Usage limit must be a positive whole number or left blank.';
  return null;
}

export async function GET(request,{params}){
  const {resource}=await params;
  const {supabase,companyId,error}=await getWebsiteAdminContext(request);
  if(error)return jsonError(error==='UNAUTHENTICATED'?'Please login.':'Access denied.',error==='UNAUTHENTICATED'?401:403);
  if(resource==='dashboard'){
    const todayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const todayStart=new Date(`${todayKey}T00:00:00+05:30`).toISOString();
    const tomorrow=new Date(new Date(`${todayKey}T00:00:00+05:30`).getTime()+86400000);
    const tomorrowStart=tomorrow.toISOString();
    const queueStatuses=['pending','confirmed','processing','packed','shipped'];
    const [statsResult,orders,products,categories,settings,todayOrders,...queueResults]=await Promise.all([
      supabase.rpc('get_website_dashboard_stats',{p_company_id:companyId}),
      supabase.from('website_orders').select('id,total_amount,order_status,created_at,order_number').eq('company_id',companyId).order('created_at',{ascending:false}).limit(8),
      supabase.from('website_products').select('id,title,sku,price,stock_quantity,low_stock_threshold,is_active,track_inventory').eq('company_id',companyId).order('created_at',{ascending:false}).limit(SAFE_LIMIT),
      supabase.from('website_categories').select('id,name,parent_id,is_active').eq('company_id',companyId).order('sort_order').limit(SAFE_LIMIT),
      supabase.from('website_settings').select('website_name,whatsapp_number').eq('company_id',companyId).maybeSingle(),
      supabase.from('website_orders').select('id,total_amount,payment_method,order_status').eq('company_id',companyId).gte('created_at',todayStart).lt('created_at',tomorrowStart),
      ...queueStatuses.map(status=>supabase.from('website_orders').select('id',{count:'exact',head:true}).eq('company_id',companyId).eq('order_status',status))
    ]);
    if(statsResult.error)return jsonError(statsResult.error.message,500);
    const todayRows=todayOrders.data||[];
    const validToday=todayRows.filter(o=>!['cancelled','returned'].includes(String(o.order_status||'').toLowerCase()));
    const today={
      orders:validToday.length,
      cod:validToday.filter(o=>String(o.payment_method||'').toUpperCase()==='COD').length,
      online:validToday.filter(o=>String(o.payment_method||'').toUpperCase()==='ONLINE').length,
      sales:validToday.reduce((sum,o)=>sum+Number(o.total_amount||0),0)
    };
    const orderQueue=Object.fromEntries(queueStatuses.map((status,i)=>[status,queueResults[i]?.count||0]));
    const lowStock=(products.data||[]).filter(p=>p.is_active!==false&&p.track_inventory!==false&&Number(p.stock_quantity||0)<=Number(p.low_stock_threshold||0)).slice(0,8);
    return Response.json({
      websiteName:settings.data?.website_name||'PinkBox',
      whatsappNumber:settings.data?.whatsapp_number||'',
      today,
      orderQueue,
      stats:statsResult.data||{sales:0,orders:0,products:0,customers:0},
      recentOrders:orders.data||[],
      lowStock,
      categories:categories.data||[],
      settings:settings.data||null
    });
  }
  if(resource==='customers'){
    const {data,error:dbError}=await supabase.from('customers').select('id,client_name,phone1,email,address,pincode,city,state,gstin,created_at,updated_at').eq('company_id',companyId).order('created_at',{ascending:false}).limit(SAFE_LIMIT);
    if(dbError)return jsonError(dbError.message,500); return Response.json({data:data||[]});
  }
  if(resource==='inventory'){
    const [products,tx]=await Promise.all([
      supabase.from('website_products').select('id,title,sku,stock_quantity,low_stock_threshold,track_inventory,allow_backorder,is_active').eq('company_id',companyId).order('title').limit(SAFE_LIMIT),
      supabase.from('website_inventory_transactions').select('id,product_id,change_quantity,quantity_before,quantity_after,reason,reference_type,reference_id,created_by,created_at').eq('company_id',companyId).order('created_at',{ascending:false}).limit(100)
    ]); return Response.json({products:products.data||[],transactions:tx.data||[]});
  }
  const table=tableFor(resource); if(!table)return jsonError('Unknown website resource.',404);
  let query=supabase.from(table).select(resource==='orders'?ORDER_ADMIN_SELECT:'*').eq('company_id',companyId);
  if(resource==='settings')query=query.maybeSingle();
  else if(['products','orders','subscribers','discounts','bulk-enquiries'].includes(resource))query=query.order('created_at',{ascending:false}).limit(SAFE_LIMIT);
  else if(resource==='pages')query=query.order('updated_at',{ascending:false}).limit(SAFE_LIMIT);
  else if(resource==='navigation')query=query.order('location',{ascending:true}).order('name',{ascending:true}).limit(SAFE_LIMIT);
  else if(resource==='images')query=query.order('product_id').order('is_primary',{ascending:false}).order('sort_order').limit(SAFE_LIMIT);
  else query=query.order('sort_order',{ascending:true}).order('created_at',{ascending:false}).limit(SAFE_LIMIT);
  const {data,error:dbError}=await query; if(dbError)return jsonError(dbError.message,500); return Response.json({data:data||null});
}

export async function POST(request,{params}){
  const {resource}=await params;
  if(resource==='orders')return jsonError('Orders can only be created through the validated checkout flow.',405);
  const ctx=await getWebsiteAdminContext(request);
  if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
  const {supabase,companyId,user}=ctx; let body; try{body=await request.json()}catch{return jsonError('Invalid JSON.')}
  if(resource==='products'&&body&&Object.prototype.hasOwnProperty.call(body,'stock_quantity'))return jsonError('Use Inventory or the bulk stock tool to change product stock.');
  if(resource==='products'){const validationError=validateProductPayload(body);if(validationError)return jsonError(validationError,400);}
  if(resource==='inventory'){
    const productId=cleanString(body.product_id,100), change=Number(body.change_quantity);
    if(!productId||!Number.isFinite(change)||change===0)return jsonError('Product and a non-zero stock adjustment are required.');
    const {data:tx,error:tErr}=await supabase.rpc('adjust_website_inventory',{p_company_id:companyId,p_product_id:productId,p_change:change,p_reason:cleanString(body.reason,500)||null});
    if(tErr)return jsonError(tErr.message.replace(/^.*ERROR:\s*/,'')||'Stock adjustment failed.',500);
    await audit(supabase,{companyId,userId:user.id,action:'inventory.adjust',entityType:'website_product',entityId:productId,newData:tx}); return Response.json({data:tx},{status:201});
  }
  const table=tableFor(resource); if(!table||resource==='customers')return jsonError('This resource is not writable here.',405);
  if(resource==='discounts'){const validationError=validateDiscountPayload(body);if(validationError)return jsonError(validationError);}
  if(resource==='settings'){
    let codFee;
    if (body.cod_fee === undefined) {
      const { data: existingSettings, error: settingsError } = await supabase
        .from('website_settings')
        .select('cod_fee')
        .eq('company_id', companyId)
        .maybeSingle();
      if (settingsError) return jsonError(settingsError.message, 500);
      codFee = Number(existingSettings?.cod_fee ?? 0);
    } else {
      codFee = Number(body.cod_fee);
    }
    if (!Number.isFinite(codFee) || codFee < 0) return jsonError('COD fee must be a non-negative number.', 400);
    const payload={company_id:companyId,website_name:cleanString(body.website_name,120)||DEFAULT_STORE_NAME,slug:slugify(body.slug||body.website_name||DEFAULT_STORE_SLUG),logo_url:cleanString(body.logo_url,1000)||null,favicon_url:cleanString(body.favicon_url,1000)||null,whatsapp_number:cleanString(body.whatsapp_number,30)||null,phone:cleanString(body.phone,30)||null,email:cleanString(body.email,160)||null,address:cleanString(body.address,2000)||null,instagram_url:cleanString(body.instagram_url,1000)||null,facebook_url:cleanString(body.facebook_url,1000)||null,youtube_url:cleanString(body.youtube_url,1000)||null,announcement_text:cleanString(body.announcement_text,500)||null,gstin:cleanString(body.gstin,30)||null,currency:cleanString(body.currency,10)||'INR',timezone:cleanString(body.timezone,80)||'Asia/Kolkata',cod_enabled:body.cod_enabled!==false,online_payment_enabled:body.online_payment_enabled===true,shipping_enabled:body.shipping_enabled!==false,free_shipping_threshold:Number(body.free_shipping_threshold||0),default_shipping_charge:Number(body.default_shipping_charge||0),cod_fee:codFee,meta_title:cleanString(body.meta_title,180)||null,meta_description:cleanString(body.meta_description,320)||null,ga4_measurement_id:cleanString(body.ga4_measurement_id,40)||null,meta_pixel_id:cleanString(body.meta_pixel_id,40)||null,status:cleanString(body.status,30)||'active',updated_at:new Date().toISOString()};
    const {data,error:dbError}=await supabase.from(table).upsert(payload,{onConflict:'company_id'}).select().single(); if(dbError)return jsonError(dbError.message,500); await audit(supabase,{companyId,userId:user.id,action:'settings.upsert',entityType:'website_settings',entityId:data.id,newData:data}); revalidateTag('pinkbox-home-store-data',{expire:0}); return Response.json({data},{status:201});
  }
  const payload=sanitizePayload(resource,body,companyId); if(resource==='orders')payload.order_number=payload.order_number||`PB-${Date.now().toString().slice(-9)}`; if(resource==='products'&&!payload.sku)payload.sku=`PB-${Date.now().toString().slice(-8)}`; if(resource==='products'&&!payload.slug)payload.slug=slugify(payload.title); if(resource==='categories'&&!payload.slug)payload.slug=slugify(payload.name); if(resource==='pages'&&!payload.slug)payload.slug=slugify(payload.title); if(resource==='discounts'&&payload.code)payload.code=payload.code.toUpperCase();
  if(resource==='images'&&payload.is_primary===true){await supabase.from('website_product_images').update({is_primary:false}).eq('company_id',companyId).eq('product_id',payload.product_id)}
  const {data,error:dbError}=await supabase.from(table).insert(payload).select().single(); if(dbError)return jsonError(dbError.message,500); await audit(supabase,{companyId,userId:user.id,action:`${resource}.create`,entityType:table,entityId:data.id,newData:data}); if(['categories','banners','homepage-sections','discounts'].includes(resource))revalidateTag('pinkbox-home-store-data',{expire:0}); return Response.json({data},{status:201});
}

export async function PATCH(request,{params}){
  const {resource}=await params;
  if(resource==='orders')return jsonError('Use the order-status action to update an order.',405);
  const ctx=await getWebsiteAdminContext(request); if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403); const {supabase,companyId,user}=ctx; const body=await request.json().catch(()=>null); if(!body?.id)return jsonError('Record id is required.'); if(resource==='products'&&Object.prototype.hasOwnProperty.call(body,'stock_quantity'))return jsonError('Use Inventory or the bulk stock tool to change product stock.'); if(resource==='customers')return jsonError('Customer master is read-only from Website admin.',405); const table=tableFor(resource); if(!table||resource==='settings')return jsonError('Invalid update resource.',405); if(resource==='discounts'){const validationError=validateDiscountPayload(body);if(validationError)return jsonError(validationError);} const {data:oldData}=await supabase.from(table).select('*').eq('company_id',companyId).eq('id',body.id).maybeSingle(); if(!oldData)return jsonError('Record not found.',404); if(resource==='products'){const validationError=validateProductPayload(body,oldData);if(validationError)return jsonError(validationError,400);} const payload=sanitizePayload(resource,body,companyId,true); delete payload.id; delete payload.company_id; delete payload.created_at; if(resource!=='images')payload.updated_at=new Date().toISOString(); if(resource==='images'&&payload.is_primary===true){await supabase.from('website_product_images').update({is_primary:false}).eq('company_id',companyId).eq('product_id',body.product_id||oldData.product_id).neq('id',body.id)} let statusUpdate=null; if(resource==='orders'&&body.order_status&&body.order_status!==oldData.order_status){const {data:statusResult,error:statusError}=await supabase.rpc('update_website_order_status',{p_company_id:companyId,p_order_id:body.id,p_status:cleanString(body.order_status,40).toLowerCase(),p_note:cleanString(body.status_note,500)||null}); if(statusError)return jsonError(statusError.message,statusError.code==='42501'?403:statusError.code==='P0002'?404:400); statusUpdate=statusResult?.data||null; delete payload.order_status;} if(resource==='orders')delete payload.status_note; const {data,error:dbError}=await supabase.from(table).update(payload).eq('company_id',companyId).eq('id',body.id).select().single(); if(dbError)return jsonError(dbError.message,500); const finalData=data||statusUpdate; await audit(supabase,{companyId,userId:user.id,action:`${resource}.update`,entityType:table,entityId:body.id,oldData,newData:finalData}); if(['categories','banners','homepage-sections','discounts'].includes(resource))revalidateTag('pinkbox-home-store-data',{expire:0}); if(statusUpdate){try{await runWebsiteAutomations({companyId,trigger:statusUpdate.order_status,order:finalData})}catch(e){console.error('Order automation failed:',e)}} return Response.json({data:finalData});
}

export async function DELETE(request, { params }) {
  const { resource } = await params;
  const ctx = await getWebsiteAdminContext(request);
  if (ctx.error) return jsonError(ctx.error === 'UNAUTHENTICATED' ? 'Please login.' : 'Access denied.', ctx.error === 'UNAUTHENTICATED' ? 401 : 403);

  const { supabase, companyId, user } = ctx;
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return jsonError('Record id is required.');
  const table = tableFor(resource);
  if (!table || ['settings', 'orders'].includes(resource)) return jsonError('Delete is disabled for this resource.', 405);

  const { data: oldData, error: readError } = await supabase
    .from(table)
    .select('*')
    .eq('company_id', companyId)
    .eq('id', id)
    .maybeSingle();
  if (readError) return jsonError(readError.message, 500);
  if (!oldData) return jsonError('Record not found.', 404);

  let imagesToClean = [];
  if (resource === 'images') {
    imagesToClean = [oldData];
  } else if (resource === 'products') {
    const { data: images, error: imagesError } = await supabase
      .from('website_product_images')
      .select('image_url')
      .eq('company_id', companyId)
      .eq('product_id', id);
    if (imagesError) return jsonError(imagesError.message, 500);
    imagesToClean = images || [];
  }

  const { error: dbError } = await supabase
    .from(table)
    .delete()
    .eq('company_id', companyId)
    .eq('id', id);
  if (dbError) return jsonError(dbError.message, 500);

  const storageCleanupWarnings = imagesToClean.length
    ? await cleanupProductImageObjects(imagesToClean, companyId)
    : [];

  await audit(supabase, {
    companyId,
    userId: user.id,
    action: `${resource}.delete`,
    entityType: table,
    entityId: id,
    oldData,
    newData: storageCleanupWarnings.length ? { storage_cleanup_failures: storageCleanupWarnings } : null,
  });
  if (['categories', 'banners', 'homepage-sections', 'discounts'].includes(resource)) {
    revalidateTag('pinkbox-home-store-data', { expire: 0 });
  }
  return Response.json({ ok: true, storage_cleanup_warnings: storageCleanupWarnings });
}

function sanitizePayload(resource,b,companyId,partial=false){const payload={company_id:companyId}; const text=(k,max=5000)=>{if(!partial||b[k]!==undefined)payload[k]=cleanString(b[k],max)||null}; const num=(k,f=0)=>{if(!partial||b[k]!==undefined)payload[k]=Number.isFinite(Number(b[k]))?Number(b[k]):f}; const bool=(k,f=false)=>{if(!partial||b[k]!==undefined)payload[k]=b[k]===true||b[k]==='true'}; const nbool=(k)=>{if(!partial||b[k]!==undefined)payload[k]=(b[k]===null||b[k]===undefined||b[k]==='')?null:(b[k]===true||b[k]==='true')}; const nnum=(k)=>{if(!partial||b[k]!==undefined)payload[k]=(b[k]===null||b[k]===undefined||b[k]==='')?null:(Number.isFinite(Number(b[k]))?Number(b[k]):null)};
  if(resource==='categories'){text('name',120);text('slug',180);text('description',2000);text('parent_id',100);text('image_url',1000);num('sort_order');bool('is_active',true);text('seo_title',180);text('seo_description',320);text('seo_keywords',1000)}
  if(resource==='products'){text('sku',100);text('title',180);text('slug',180);text('short_description',1000);text('description',10000);text('brand',120);num('price');nnum('compare_at_price');nnum('cost_price');num('gst_percent');text('hsn_code',30);text('barcode',100);nnum('weight');num('low_stock_threshold');bool('track_inventory',true);bool('allow_backorder',false);bool('bulk_enquiry_only',false);bool('featured',false);bool('is_active',true);text('seo_title',180);text('seo_description',320);text('seo_keywords',1000);nbool('cod_override');nbool('online_payment_override');nnum('shipping_charge_override')}
  if(resource==='images'){text('product_id',100);text('image_url',1500);text('alt_text',300);num('sort_order');bool('is_primary',false)}
  if(resource==='pages'){text('title',180);text('slug',180);text('image_url',1500);payload.content=b.content&&typeof b.content==='object'?b.content:{html:cleanString(b.content,20000)};text('seo_title',180);text('seo_description',320);text('seo_keywords',1000);bool('is_published',false)}
  if(resource==='banners'){text('title',180);text('subtitle',500);text('image_url',1500);text('mobile_image_url',1500);text('button_text',100);text('button_url',1000);num('sort_order');bool('is_active',true);if(!partial||b.starts_at!==undefined)payload.starts_at=b.starts_at||null;if(!partial||b.ends_at!==undefined)payload.ends_at=b.ends_at||null}
  if(resource==='homepage-sections'){text('section_type',80);text('title',180);payload.settings=b.settings&&typeof b.settings==='object'?b.settings:{};num('sort_order');bool('is_active',true)}
  if(resource==='navigation'){text('location',60);text('name',120);payload.items=Array.isArray(b.items)?b.items:[]}
  if(resource==='discounts'){text('name',180);text('code',60);text('discount_type',40);num('value');num('minimum_order_amount');nnum('maximum_discount_amount');if(!partial||b.usage_limit!==undefined)payload.usage_limit=(b.usage_limit===null||b.usage_limit===undefined||b.usage_limit==='')?null:Number(b.usage_limit);if(!partial||b.starts_at!==undefined)payload.starts_at=b.starts_at||null;if(!partial||b.ends_at!==undefined)payload.ends_at=b.ends_at||null;bool('is_active',true)}
  if(resource==='subscribers'){text('name',180);text('email',160);text('phone',40);bool('whatsapp_opt_in',false);text('source',80);text('coupon_code',60);bool('is_active',true)}
  if(resource==='bulk-enquiries'){text('name',180);text('company_name',180);text('phone',40);text('email',160);text('city',120);text('lead_type',40);text('organisation_type',80);text('quantity',80);text('message',3000);text('notes',3000);if(!partial||b.status!==undefined)payload.status=cleanString(b.status,40)||'new';if(!partial||b.source!==undefined)payload.source=cleanString(b.source,60)||'Website'}
  if(resource==='orders'){text('order_number',80);text('customer_id',100);text('customer_name',180);text('customer_phone',40);text('customer_email',160);payload.shipping_address=b.shipping_address&&typeof b.shipping_address==='object'?b.shipping_address:{};payload.billing_address=b.billing_address&&typeof b.billing_address==='object'?b.billing_address:{};num('subtotal');num('discount_amount');num('shipping_amount');num('tax_amount');num('total_amount');text('payment_method',50);text('payment_status',40);text('order_status',40);text('notes',3000)}
  return payload;
}
