import { getWebsiteAdminContext, cleanString, audit, jsonError } from '@/lib/website-admin';
import { createAdminClient } from '@/lib/supabase-admin';
import { runWebsiteAutomations } from '@/lib/website-automation';

const tables = { orders:'website_orders', 'shipping-methods':'website_shipping_methods', 'shipping-zones':'website_shipping_zones', 'shipping-rules':'website_shipping_rules', payments:'website_payment_methods', 'abandoned-carts':'website_abandoned_carts' };
const ORDER_STATUSES = ['pending','confirmed','processing','packed','shipped','delivered','cancelled','returned'];
const ORDER_ADMIN_SELECT = 'id,company_id,order_number,customer_id,customer_name,customer_phone,customer_email,shipping_address,billing_address,subtotal,discount_amount,shipping_amount,tax_amount,total_amount,payment_method,payment_status,order_status,notes,created_at,updated_at,coupon_code,shiprocket_order_id,shiprocket_shipment_id,shiprocket_awb_code,shiprocket_courier_name,shiprocket_status,shiprocket_pickup_location,shiprocket_pickup_requested_at,shiprocket_tracking_data,shiprocket_synced_at,shiprocket_error,is_test';
const ctxOrError = async (request, override) => { const c = await getWebsiteAdminContext(request, override); return c; };

const sanitizePayment = (row) => {
  if (!row || row.provider !== 'razorpay') return row;
  const c = row.config && typeof row.config === 'object' ? row.config : {};
  return { ...row, config: {
    key_id: c.key_id || c.razorpay_key_id || '',
    key_secret: c.key_secret || c.razorpay_key_secret ? '***configured***' : '',
    webhook_secret: c.webhook_secret || c.razorpay_webhook_secret ? '***configured***' : '',
  }};
};

export async function GET(request) {
  const u = new URL(request.url); const resource = u.searchParams.get('resource'); const ctx = await ctxOrError(request);
  if (ctx.error) return jsonError(ctx.error === 'UNAUTHENTICATED' ? 'Please login.' : 'Access denied.', ctx.error === 'UNAUTHENTICATED' ? 401 : 403);
  const { supabase, companyId } = ctx;
  if (resource === 'order') {
    const id = u.searchParams.get('id'); if (!id) return jsonError('Order id is required.');
    const [order, items, history] = await Promise.all([
      supabase.from('website_orders').select(ORDER_ADMIN_SELECT).eq('company_id',companyId).eq('id',id).maybeSingle(),
      supabase.from('website_order_items').select('*').eq('company_id',companyId).eq('order_id',id).order('id'),
      supabase.from('website_order_status_history').select('*').eq('company_id',companyId).eq('order_id',id).order('created_at')
    ]);
    if (order.error || items.error || history.error) return jsonError(order.error?.message || items.error?.message || history.error?.message || 'Unable to load order details.',500); return Response.json({order:order.data,items:items.data||[],history:history.data||[]});
  }
  const table = tables[resource]; if (!table) return jsonError('Unknown Phase 3 resource.',404);
  if (resource === 'orders') {
    const page = Math.max(1, Math.min(10000, Number.parseInt(u.searchParams.get('page') || '1', 10) || 1));
    const pageSize = Math.max(10, Math.min(100, Number.parseInt(u.searchParams.get('page_size') || '50', 10) || 50));
    const status = u.searchParams.get('status') || 'all';
    let q = supabase.from(table).select(ORDER_ADMIN_SELECT, { count: 'exact' }).eq('company_id', companyId);
    if (status !== 'all') q = q.eq('order_status', status);
    const customerId = u.searchParams.get('customer_id');
    if (customerId) q = q.eq('customer_id', customerId);
    const from = (page - 1) * pageSize;
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(from, from + pageSize - 1);
    if (error) return jsonError(error.message, 500);
    const counts = await Promise.all([
      ...ORDER_STATUSES.map((status) => supabase.from('website_orders').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('order_status', status)),
      supabase.from('website_orders').select('id', { count: 'exact', head: true }).eq('company_id', companyId).ilike('payment_method', 'cod').eq('payment_status', 'pending')
    ]);
    const countError = counts.find((result) => result.error);
    if (countError) return jsonError(countError.error.message, 500);
    const stats = Object.fromEntries(ORDER_STATUSES.map((status, index) => [status, counts[index].count || 0]));
    stats.cod_pending = counts[ORDER_STATUSES.length].count || 0;
    return Response.json({ data: data || [], total: count || 0, page, pageSize, totalPages: Math.max(1, Math.ceil((count || 0) / pageSize)), stats });
  }
  const {data,error}=await supabase.from(table).select('*').eq('company_id',companyId).order('created_at',{ascending:false}).limit(500);
  if(error)return jsonError(error.message,500);
  const rows=data||[];
  return Response.json({data:resource==='payments'?rows.map(sanitizePayment):rows});
}

export async function POST(request) {
  const b=await request.json().catch(()=>({}));
  if (b.resource === 'orders') return jsonError('Orders can only be created through the validated checkout flow.',405);
  const resourceModule = ['order-status','cod-collection'].includes(b.resource) ? 'orders' : b.resource === 'payments' ? 'payments' : ['shipping-methods','shipping-zones','shipping-rules'].includes(b.resource) ? 'shipping' : b.resource === 'orders' ? 'orders' : '__invalid__';
  const permissionAction = ['order-status','cod-collection'].includes(b.resource) ? 'update' : 'create';
  const ctx = await ctxOrError(request,{resource:resourceModule,action:permissionAction}); if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
  const {supabase,companyId,user}=ctx;
  if(b.resource==='cod-collection'){
    if(!b.id)return jsonError('Order id is required.');
    const {data:order,error:orderError}=await supabase
      .from('website_orders')
      .select(ORDER_ADMIN_SELECT)
      .eq('company_id',companyId)
      .eq('id',b.id)
      .maybeSingle();
    if(orderError)return jsonError(orderError.message,500);
    if(!order)return jsonError('Order not found.',404);
    if(order.is_test===true)return jsonError('Test orders cannot be marked as collected.',409);
    if(String(order.payment_method||'').toUpperCase()!=='COD')return jsonError('Only Cash on Delivery orders can be marked as collected here.',409);
    if(String(order.order_status||'').toLowerCase()==='cancelled'||['returned','refunded'].includes(String(order.order_status||'').toLowerCase()))return jsonError('Cancelled, returned or refunded orders cannot be marked as collected.',409);
    const currentPaymentStatus=String(order.payment_status||'').toLowerCase();
    if(currentPaymentStatus==='paid')return Response.json({data:order,already_collected:true});
    if(['refunded','reversed'].includes(currentPaymentStatus))return jsonError('A refunded or reversed COD order cannot be marked as collected.',409);
    // The authenticated client cannot update payment_status by design.
    // Use the server-only service client only after getWebsiteAdminContext has
    // verified this user can update orders; keep the write fully company-scoped
    // and repeat every safety predicate atomically to prevent stale-order races.
    const adminDb=createAdminClient();
    const {data:updated,error:updateError}=await adminDb
      .from('website_orders')
      .update({payment_status:'paid',updated_at:new Date().toISOString()})
      .eq('company_id',companyId)
      .eq('id',b.id)
      .eq('payment_method','COD')
      .or('is_test.eq.false,is_test.is.null')
      .in('order_status',['pending','confirmed','processing','packed','shipped','delivered'])
      .neq('payment_status','paid')
      .neq('payment_status','refunded')
      .neq('payment_status','reversed')
      .select(ORDER_ADMIN_SELECT)
      .maybeSingle();
    if(updateError)return jsonError(updateError.message,updateError.code==='42501'?403:500);
    if(!updated)return jsonError('Payment status changed while this order was open. Refresh the order and check it again.',409);
    await audit(adminDb,{companyId,userId:user.id,action:'order.payment_collected',entityType:'website_order',entityId:b.id,oldData:order,newData:updated});
    return Response.json({data:updated,already_collected:false});
  }
  if(b.resource==='order-status'){
    if(!b.id||!b.order_status)return jsonError('Order and status are required.');
    const nextStatus=cleanString(b.order_status,40).toLowerCase(); if(!ORDER_STATUSES.includes(nextStatus))return jsonError('Invalid order status.');
    const {data:result,error:statusError}=await supabase.rpc('update_website_order_status',{
      p_company_id:companyId,
      p_order_id:b.id,
      p_status:nextStatus,
      p_note:cleanString(b.note,1000)||null,
    });
    if(statusError)return jsonError(statusError.message,statusError.code==='42501'?403:statusError.code==='P0002'?404:400);
    const sanitizeOrder = (row) => {
      if (!row) return row;
      const safe = { ...row };
      delete safe.tracking_token;
      delete safe.razorpay_signature;
      delete safe.razorpay_order_id;
      delete safe.razorpay_payment_id;
      return safe;
    };
    const before=sanitizeOrder(result?.before);
    const data=sanitizeOrder(result?.data);
    if(!data)return jsonError('Order status update returned no order.',500);
    const changed=result?.changed===true || before?.order_status!==data.order_status;
    if(changed){
      await audit(supabase,{companyId,userId:user.id,action:'order.status',entityType:'website_order',entityId:b.id,oldData:before,newData:data});
      try{await runWebsiteAutomations({companyId,trigger:data.order_status,order:data});}catch(e){console.error('Order automation failed:',e)}
    }
    return Response.json({data,changed});
  }
  const resource=b.resource,table=tables[resource]; if(!table)return jsonError('Unknown Phase 3 resource.',404); delete b.resource; delete b.id;
  const payload={...b,company_id:companyId};
  if(resource==='payments' && payload.config && typeof payload.config==='string'){try{payload.config=JSON.parse(payload.config)}catch{return jsonError('Payment configuration must be valid JSON.')}}
  if(resource==='shipping-zones'){if(typeof payload.states==='string')try{payload.states=JSON.parse(payload.states)}catch{return jsonError('States must be valid JSON.')};if(typeof payload.pincodes==='string')try{payload.pincodes=JSON.parse(payload.pincodes)}catch{return jsonError('Pincodes must be valid JSON.')}}
  if(resource==='shipping-rules'){for(const k of ['zone_id','method_id'])if(payload[k]==='')payload[k]=null;}
  const {data,error}=await supabase.from(table).insert(payload).select().single(); if(error)return jsonError(error.message,500);
  await audit(supabase,{companyId,userId:user.id,action:`phase3.${resource}.create`,entityType:table,entityId:data.id,newData:data});
  return Response.json({data:resource==='payments'?sanitizePayment(data):data},{status:201});
}

export async function PATCH(request) {
  const ctx=await ctxOrError(request);if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
  const{supabase,companyId,user}=ctx;const b=await request.json().catch(()=>null);
  if (b?.resource === 'orders') return jsonError('Use the order-status action to update an order.',405);
  if(!b?.id||!b.resource)return jsonError('Resource and record id are required.');
  if(b.resource==='orders'&&b.order_status&&!ORDER_STATUSES.includes(cleanString(b.order_status,40).toLowerCase()))return jsonError('Invalid order status.');
  const table=tables[b.resource];if(!table)return jsonError('Unknown Phase 3 resource.',404);
  const{data:oldData}=await supabase.from(table).select('*').eq('company_id',companyId).eq('id',b.id).maybeSingle();
  if(!oldData)return jsonError('Record not found.',404);
  const p={...b,company_id:companyId};delete p.id;delete p.resource;delete p.created_at;p.updated_at=new Date().toISOString();
  if(p.config&&typeof p.config==='string')try{p.config=JSON.parse(p.config)}catch{return jsonError('Configuration must be valid JSON.')};
  if(b.resource==='payments' && String(p.provider||oldData.provider||'').toLowerCase()==='razorpay'){
    const incoming=p.config && typeof p.config==='object'?p.config:{};const previous=oldData.config && typeof oldData.config==='object'?oldData.config:{};
    p.provider='razorpay';p.config={...previous,...incoming};
    for(const key of ['key_secret','webhook_secret','razorpay_key_secret','razorpay_webhook_secret']) if(!String(incoming[key]??'').trim()) p.config[key]=previous[key];
  }
  let statusUpdate=null;
  if(b.resource==='orders'&&b.order_status&&b.order_status!==oldData.order_status){
    const {data:statusResult,error:statusError}=await supabase.rpc('update_website_order_status',{
      p_company_id:companyId,p_order_id:b.id,p_status:cleanString(b.order_status,40).toLowerCase(),
      p_note:cleanString(b.status_note,1000)||null
    });
    if(statusError)return jsonError(statusError.message,statusError.code==='42501'?403:statusError.code==='P0002'?404:400);
    statusUpdate=statusResult?.data||null;
    delete p.order_status;
    delete p.status_note;
  }
  if(b.resource==='orders')delete p.status_note;
  const{data,error}=await supabase.from(table).update(p).eq('company_id',companyId).eq('id',b.id).select().single();
  if(error)return jsonError(error.message,500);
  const finalData=data||statusUpdate;
  await audit(supabase,{companyId,userId:user.id,action:`phase3.${b.resource}.update`,entityType:table,entityId:b.id,oldData,newData:finalData});
  if(statusUpdate){try{await runWebsiteAutomations({companyId,trigger:statusUpdate.order_status,order:statusUpdate})}catch(e){console.error('Order automation failed:',e)}}
  return Response.json({data:b.resource==='payments'?sanitizePayment(finalData):finalData});
}

export async function DELETE(request) { const u=new URL(request.url);const resource=u.searchParams.get('resource');const id=u.searchParams.get('id');if(resource==='orders')return jsonError('Orders cannot be deleted. Use Cancelled or Returned status.',405);const ctx=await ctxOrError(request);if(ctx.error)return jsonError('Access denied.',403);const{supabase,companyId,user}=ctx;const table=tables[resource];if(!table||!id)return jsonError('Resource and id are required.');const{data:oldData}=await supabase.from(table).select('*').eq('company_id',companyId).eq('id',id).maybeSingle();if(!oldData)return jsonError('Record not found.',404);const{error}=await supabase.from(table).delete().eq('company_id',companyId).eq('id',id);if(error)return jsonError(error.message,500);await audit(supabase,{companyId,userId:user.id,action:`phase3.${resource}.delete`,entityType:table,entityId:id,oldData});return Response.json({ok:true}); }
