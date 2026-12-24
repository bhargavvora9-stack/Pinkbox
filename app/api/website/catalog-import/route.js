import { getWebsiteAdminContext, cleanString, slugify, jsonError, audit } from '@/lib/website-admin';
import { createAdminClient } from '@/lib/supabase-admin';

const MAX_ROWS = 1000;
const columns = ['sku','title','slug','brand','short_description','description','price','compare_at_price','cost_price','gst_percent','hsn_code','barcode','weight','low_stock_threshold','track_inventory','allow_backorder','bulk_enquiry_only','featured','is_active','seo_title','seo_description','seo_keywords'];
const moneyFields = new Set(['price','compare_at_price','cost_price','gst_percent','weight','low_stock_threshold']);
const boolFields = new Set(['track_inventory','allow_backorder','bulk_enquiry_only','featured','is_active','delete']);

function csvEscape(value){const s=String(value ?? ''); return /[",\n\r]/.test(s) ? `"${s.replaceAll('"','""')}"` : s;}
function normalizeBoolean(value) {
  if (value === true || value === false) return value;
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return undefined;
  if (['true', '1', 'yes', 'y', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n', 'off'].includes(normalized)) return false;
  throw Error('Boolean fields must use true or false values.');
}

function normalizeRow(row) {
  const sku = cleanString(String(row?.sku ?? ''), 100);
  if (!sku) throw Error('SKU is required.');

  const isDelete = normalizeBoolean(row?.delete) === true;
  if (isDelete) return { sku, delete: true };

  const out = { sku };
  for (const key of columns) {
    if (key === 'sku') continue;
    const value = row?.[key];
    if (moneyFields.has(key)) {
      if (value === '' || value === null || value === undefined) continue;
      const number = Number(String(value).replace(/,/g, ''));
      if (!Number.isFinite(number) || number < 0) throw Error(`${key} must be a non-negative number.`);
      if (key === 'gst_percent' && number > 100) throw Error('gst_percent cannot exceed 100.');
      out[key] = number;
      continue;
    }
    if (boolFields.has(key)) {
      if (key === 'delete') continue;
      const parsed = normalizeBoolean(value);
      if (parsed !== undefined) out[key] = parsed;
      continue;
    }
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      out[key] = cleanString(String(value), key === 'description' ? 10000 : key.startsWith('seo_') ? 1000 : 2000);
    }
  }

  if (!out.title) throw Error(`Title is required for SKU ${sku}.`);
  if (out.price === undefined) {
    if (out.bulk_enquiry_only === true) out.price = 0;
    else throw Error(`Price is required for SKU ${sku}.`);
  }
  const active = out.is_active === undefined ? true : out.is_active;
  if (active && out.price <= 0 && out.bulk_enquiry_only !== true) throw Error(`Active retail product ${sku} must have a selling price greater than zero.`);
  if (out.compare_at_price !== undefined && out.compare_at_price < out.price) {
    throw Error(`Compare-at price for SKU ${sku} cannot be lower than the selling price.`);
  }
  out.slug = slugify(out.slug || out.title);
  return out;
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
    return { bucket: match[1], path };
  } catch {
    return null;
  }
}

async function cleanupProductImageObjects(images, companyId) {
  const candidates = (images || [])
    .map((image) => {
      const object = getCompanyStorageObject(image.image_url, companyId);
      return object ? { ...object, imageUrl: image.image_url } : null;
    })
    .filter(Boolean);
  if (!candidates.length) return [];

  try {
    const admin = createAdminClient();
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

    const [referenceChecks, contentChecks] = await Promise.all([
      Promise.all(referenceColumns.map(([table, column]) =>
        admin.from(table).select(column).eq('company_id', companyId).limit(5000)
      )),
      Promise.all(contentColumns.map(([table, column]) =>
        admin.from(table).select(column).eq('company_id', companyId).limit(5000)
      )),
    ]);
    const checks = [...referenceChecks, ...contentChecks];
    const failedCheck = checks.find((result) => result.error);
    if (failedCheck) {
      return [`Could not verify every shared image reference; no files were removed: ${failedCheck.error.message}`];
    }
    if (checks.some((result) => (result.data || []).length >= 5000)) {
      return ['Image reference scan reached its safety limit; no files were removed.'];
    }

    const inUseObjects = new Set();
    referenceChecks.forEach((result, index) => {
      const column = referenceColumns[index][1];
      (result.data || []).forEach((row) => {
        const referenced = getCompanyStorageObject(row[column], companyId);
        if (referenced) inUseObjects.add(`${referenced.bucket}/${referenced.path}`);
      });
    });

    for (const candidate of candidates) {
      const pathVariants = [
        candidate.path,
        encodeURI(candidate.path),
        encodeURIComponent(candidate.path),
      ];
      const embeddedReference = contentChecks.some((result, index) => {
        const column = contentColumns[index][1];
        return (result.data || []).some((row) => {
          const serialized = JSON.stringify(row[column] ?? '');
          return pathVariants.some((value) => serialized.includes(value));
        });
      });
      if (embeddedReference) inUseObjects.add(`${candidate.bucket}/${candidate.path}`);
    }

    const objectsByBucket = new Map();
    for (const candidate of candidates) {
      const objectKey = `${candidate.bucket}/${candidate.path}`;
      if (inUseObjects.has(objectKey)) continue;
      if (!objectsByBucket.has(candidate.bucket)) objectsByBucket.set(candidate.bucket, []);
      objectsByBucket.get(candidate.bucket).push(candidate.path);
    }

    const failures = [];
    for (const [bucket, paths] of objectsByBucket) {
      const { error } = await admin.storage.from(bucket).remove([...new Set(paths)]);
      if (error) failures.push(`${bucket}: ${error.message}`);
    }
    return failures;
  } catch (error) {
    return [error?.message || 'Storage cleanup could not be completed; no confirmed cleanup was performed.'];
  }
}
export async function GET(request){
  const ctx=await getWebsiteAdminContext(request);
  if(ctx.error)return jsonError('Access denied.',403);
  const {supabase,companyId}=ctx;
  const {data,error}=await supabase.from('website_products').select(columns.join(',')).eq('company_id',companyId).order('created_at',{ascending:false}).limit(5000);
  if(error)return jsonError(error.message,500);
  const header=columns.join(',');
  const body=(data||[]).map(row=>columns.map(k=>csvEscape(row[k])).join(',')).join('\n');
  return new Response(`${header}\n${body}`,{status:200,headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="pinkbox-products.csv"','Cache-Control':'no-store'}});
}

export async function POST(request){
  const ctx=await getWebsiteAdminContext(request);
  if(ctx.error)return jsonError('Access denied.',403);
  const {supabase,companyId,user}=ctx;
  const body=await request.json().catch(()=>null);
  if(!body||!Array.isArray(body.rows))return jsonError('rows array is required.');
  if(body.rows.length>MAX_ROWS)return jsonError(`Maximum ${MAX_ROWS} rows per import.`);
  const normalized=[];
  const deleteSkus=[];
  const seenSkus=new Set();
  try{
    for(const row of body.rows){
      const item=normalizeRow(row);
      const key=String(item.sku||'').trim().toLowerCase();
      if(seenSkus.has(key)) throw Error(`Duplicate SKU in import: ${item.sku}.`);
      seenSkus.add(key);
      if(item.delete===true) deleteSkus.push(item.sku);
      else {
        delete item.delete;
        normalized.push({...item,company_id:companyId});
      }
    }
  }catch(e){return jsonError(e.message||'Invalid CSV row.');}

  let deleted = [];
  let storageCleanupWarnings = [];
  if (deleteSkus.length) {
    const { data: productsToDelete, error: productsReadError } = await supabase
      .from('website_products')
      .select('id,sku')
      .eq('company_id', companyId)
      .in('sku', deleteSkus);
    if (productsReadError) return jsonError(productsReadError.message, 500);

    const productIds = (productsToDelete || []).map(product => product.id);
    let images = [];
    if (productIds.length) {
      const { data: imageRows, error: imagesError } = await supabase
        .from('website_product_images')
        .select('image_url')
        .eq('company_id', companyId)
        .in('product_id', productIds);
      if (imagesError) return jsonError(imagesError.message, 500);
      images = imageRows || [];
    }

    const { data, error } = await supabase
      .from('website_products')
      .delete()
      .eq('company_id', companyId)
      .in('sku', deleteSkus)
      .select('id,sku');
    if (error) return jsonError(error.message, 500);
    deleted = data || [];
    storageCleanupWarnings = await cleanupProductImageObjects(images, companyId);

    await audit(supabase, {
      companyId,
      userId: user.id,
      action: 'products.bulk_delete',
      entityType: 'website_products',
      entityId: null,
      newData: {
        count: deleted.length,
        skus: deleted.map(product => product.sku),
        storage_cleanup_failures: storageCleanupWarnings,
      },
    });
  }

  let imported=[];
  if(normalized.length){
    const {data,error}=await supabase.from('website_products').upsert(normalized,{onConflict:'company_id,sku'}).select('id,sku');
    if(error)return jsonError(error.message,500);
    imported=data||[];
    await audit(supabase,{
      companyId,userId:user.id,action:'products.bulk_import',entityType:'website_products',entityId:null,
      newData:{count:imported.length}
    });
  }

  const deletedSet = new Set(deleted.map(product => String(product.sku).toLowerCase()));
  const missingDeleteSkus = deleteSkus.filter(sku => !deletedSet.has(String(sku).toLowerCase()));
  const ignoredStockRows = body.rows.filter(row => row?.stock_quantity !== undefined && String(row.stock_quantity).trim() !== '').length;
  const warnings = [];
  if (ignoredStockRows) warnings.push(`${ignoredStockRows} row(s) contained stock values; stock was not imported. Use Inventory to adjust stock.`);
  if (storageCleanupWarnings.length) warnings.push('One or more deleted product image files could not be removed from storage.');

  return Response.json({
    count: imported.length + deleted.length,
    imported: imported.length,
    deleted: deleted.length,
    missing_delete_skus: missingDeleteSkus,
    warnings,
  });
}
