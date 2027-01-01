import {getWebsiteAdminContext,jsonError,audit} from '@/lib/website-admin';
import {createAdminClient} from '@/lib/supabase-admin';
const tables={brands:'website_brands',collections:'website_collections',variants:'website_product_variants',reviews:'website_product_reviews','product-collections':'website_product_collections'};
export async function GET(request){const{supabase,companyId,error}=await getWebsiteAdminContext(request);if(error)return jsonError(error==='UNAUTHENTICATED'?'Please login.':'Access denied.',error==='UNAUTHENTICATED'?401:403);const{searchParams}=new URL(request.url),resource=searchParams.get('resource'),table=tables[resource];if(!table)return jsonError('Unknown phase2 resource.',404);let q=supabase.from(table).select('*').eq('company_id',companyId).limit(200);if(resource!=='product-collections')q=q.order('created_at',{ascending:false});const{data,error:dbError}=await q;if(dbError)return jsonError(dbError.message,500);return Response.json({data:data||[]})}
export async function POST(request){return write(request,false)}
export async function PATCH(request){return write(request,true)}
export async function DELETE(request){const{supabase,companyId,user,error}=await getWebsiteAdminContext(request);if(error)return jsonError(error==='UNAUTHENTICATED'?'Please login.':'Access denied.',error==='UNAUTHENTICATED'?401:403);const{searchParams}=new URL(request.url),resource=searchParams.get('resource'),id=searchParams.get('id'),table=tables[resource];if(!table||!id)return jsonError('Resource and id are required.');const{data:oldData}=await supabase.from(table).select('*').eq('company_id',companyId).eq('id',id).maybeSingle();if(!oldData)return jsonError('Record not found.',404);const{error:dbError}=await supabase.from(table).delete().eq('company_id',companyId).eq('id',id);if(dbError)return jsonError(dbError.message,500);await audit(supabase,{companyId,userId:user.id,action:`${resource}.delete`,entityType:table,entityId:id,oldData});return Response.json({ok:true})}
async function write(request,partial){const{supabase,companyId,user,error}=await getWebsiteAdminContext(request);if(error)return jsonError(error==='UNAUTHENTICATED'?'Please login.':'Access denied.',error==='UNAUTHENTICATED'?401:403);const admin=createAdminClient();const{searchParams}=new URL(request.url),resource=searchParams.get('resource'),table=tables[resource];if(!table)return jsonError('Unknown phase2 resource.',404);const body=await request.json().catch(()=>({}));
if(resource==='reviews'){
  if(!partial)return jsonError('Reviews can only be submitted through a verified delivered-order link.',403);
  if(!body.id||Object.keys(body).some(key=>!['id','is_approved','is_featured'].includes(key)))return jsonError('Only review moderation settings can be changed.',400);
  if(typeof body.is_approved!=='boolean'||typeof body.is_featured!=='boolean')return jsonError('Review moderation settings must be boolean.',400);
  const {data:existing,error:existingError}=await supabase.from(table).select('is_verified_purchase,verified_order_id').eq('company_id',companyId).eq('id',body.id).maybeSingle();
  if(existingError)return jsonError(existingError.message,500);
  if(!existing)return jsonError('Review not found.',404);
  if((body.is_approved||body.is_featured)&&(!existing.is_verified_purchase||!existing.verified_order_id))return jsonError('Only reviews linked to a genuine delivered order can be approved or featured.',409);
  const {data,error:updateError}=await supabase.from(table).update({is_approved:body.is_approved,is_featured:body.is_featured}).eq('company_id',companyId).eq('id',body.id).select().single();
  if(updateError)return jsonError(updateError.message,updateError.code==='42501'?403:400);
  await audit(supabase,{companyId,userId:user.id,action:'reviews.update',entityType:table,entityId:body.id,newData:data});
  return Response.json({data});
}
if(resource==='product-collections' && Array.isArray(body.collection_ids)){
  if(!body.product_id)return jsonError('Product is required.');
  const ids=[...new Set(body.collection_ids.map(String))];
  if(ids.length!==body.collection_ids.length)return jsonError('Duplicate collection ids are not allowed.');
  const [{data:product,error:productError},{data:collections,error:collectionError},{data:before,error:beforeError}]=await Promise.all([
    admin.from('website_products').select('id').eq('company_id',companyId).eq('id',body.product_id).maybeSingle(),
    ids.length?supabase.from('website_collections').select('id').eq('company_id',companyId).in('id',ids):Promise.resolve({data:[],error:null}),
    supabase.from(table).select('collection_id').eq('company_id',companyId).eq('product_id',body.product_id)
  ]);
  if(productError||collectionError||beforeError)return jsonError(productError?.message||collectionError?.message||beforeError?.message||'Unable to validate collection mapping.',500);
  if(!product)return jsonError('Product not found.',404);
  if((collections||[]).length!==ids.length)return jsonError('One or more collections were not found for this company.',400);
  const {error:replaceError}=await supabase.rpc('replace_website_product_links',{
    p_company_id:companyId,
    p_product_id:body.product_id,
    p_relation:'collections',
    p_related_ids:ids
  });
  if(replaceError)return jsonError(replaceError.message,replaceError.code==='42501'?403:400);
  await audit(supabase,{companyId,userId:user.id,action:'product.collections.replace',entityType:table,entityId:body.product_id,oldData:before||[],newData:ids.map(collection_id=>({collection_id}))});
  return Response.json({ok:true});
}if(resource==='variants'){if(Object.prototype.hasOwnProperty.call(body,'stock_quantity'))return jsonError('Use Inventory to adjust variant stock so every change is recorded.');let productId=body.product_id;if(partial){const {data:existing,error:existingError}=await supabase.from(table).select('product_id').eq('company_id',companyId).eq('id',body.id).maybeSingle();if(existingError)return jsonError(existingError.message,500);if(!existing)return jsonError('Variant not found.',404);productId=productId||existing.product_id;}if(!productId)return jsonError('Product is required for this variant.');const {data:product,error:productError}=await admin.from('website_products').select('id').eq('company_id',companyId).eq('id',productId).maybeSingle();if(productError)return jsonError(productError.message,500);if(!product)return jsonError('Product not found for this company.',404);}if(resource==='brands'||resource==='collections'||resource==='variants'||resource==='reviews'){if(body.option_values&&typeof body.option_values==='string')body.option_values=JSON.parse(body.option_values||'{}')}const payload={...body,company_id:companyId};delete payload.resource;delete payload.id;delete payload.created_at;let result;if(partial){result=await supabase.from(table).update(payload).eq('company_id',companyId).eq('id',body.id).select().single()}else{result=await supabase.from(table).insert(payload).select().single()}if(result.error)return jsonError(result.error.message,500);await audit(supabase,{companyId,userId:user.id,action:`${resource}.${partial?'update':'create'}`,entityType:table,entityId:result.data.id,newData:result.data});return Response.json({data:result.data},{status:partial?200:201})}
