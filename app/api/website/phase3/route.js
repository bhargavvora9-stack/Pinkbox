import { getWebsiteAdminContext, cleanString, audit, jsonError } from '@/lib/website-admin';
import { createAdminClient } from '@/lib/supabase-admin';
import { runWebsiteAutomations } from '@/lib/website-automation';
import { sanitizePaymentAuditSnapshot } from '@/lib/sanitize-payment-audit';

const tables = { orders:'website_orders', 'shipping-methods':'website_shipping_methods', 'shipping-zones':'website_shipping_zones', 'shipping-rules':'website_shipping_rules', payments:'website_payment_methods', 'abandoned-carts':'website_abandoned_carts' };
const ORDER_STATUSES = ['pending','confirmed','processing','packed','shipped','delivered','cancelled','returned'];
const ORDER_ADMIN_SELECT = 'id,company_id,order_number,customer_id,customer_name,customer_phone,customer_email,shipping_address,billing_address,subtotal,discount_amount,shipping_amount,cod_fee,tax_amount,total_amount,payment_method,payment_status,order_status,notes,created_at,updated_at,coupon_code,shiprocket_order_id,shiprocket_shipment_id,shiprocket_awb_code,shiprocket_courier_name,shiprocket_status,shiprocket_pickup_location,shiprocket_pickup_requested_at,shiprocket_tracking_data,shiprocket_synced_at,shiprocket_error';
const sanitizeOrder = (row) => {
  if (!row) return row;
  const safe = { ...row };
  delete safe.tracking_token;
  delete safe.razorpay_signature;
  delete safe.razorpay_order_id;
  delete safe.razorpay_payment_id;
  return safe;
};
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
  const db = resource === 'payments' ? createAdminClient() : supabase;
  if (resource === 'order') {
    const id = u.searchParams.get('id'); if (!id) return jsonError('Order id is required.');
    const admin = createAdminClient();
    const [order, items, history, contactHistory] = await Promise.all([
      supabase.from('website_orders').select(`${ORDER_ADMIN_SELECT},is_test`).eq('company_id',companyId).eq('id',id).maybeSingle(),
      supabase.from('website_order_items').select('*').eq('company_id',companyId).eq('order_id',id).order('id'),
      supabase.from('website_order_status_history').select('*').eq('company_id',companyId).eq('order_id',id).order('created_at'),
      admin.from('website_audit_logs').select('id,old_data,new_data,created_at').eq('company_id',companyId).eq('entity_type','website_order').eq('entity_id',id).eq('action','order.customer_details').order('created_at',{ascending:false}).limit(20)
    ]);
    if (order.error || items.error || history.error || contactHistory.error) {
      return jsonError(order.error?.message || items.error?.message || history.error?.message || contactHistory.error?.message || 'Unable to load order details.',500);
    }
    return Response.json({order:order.data,items:items.data||[],history:history.data||[],contactHistory:contactHistory.data||[]});
  }
  const table = tables[resource]; if (!table) return jsonError('Unknown Phase 3 resource.',404);
  if (resource === 'orders') {
    const page = Math.max(1, Math.min(10000, Number.parseInt(u.searchParams.get('page') || '1', 10) || 1));
    const pageSize = Math.max(10, Math.min(100, Number.parseInt(u.searchParams.get('page_size') || '50', 10) || 50));
    const status = u.searchParams.get('status') || 'all';
    const kind = u.searchParams.get('kind') || 'real';
    if (!['real', 'test', 'all'].includes(kind)) return jsonError('Invalid order type filter.');
    const testFlagProbe = await db.from(table).select('is_test').eq('company_id', companyId).limit(1);
    const testFlagAvailable = !testFlagProbe.error;
    const missingTestFlag = testFlagProbe.error && (
      testFlagProbe.error.code === '42703'
      || testFlagProbe.error.code === 'PGRST204'
      || /is_test.*(does not exist|schema cache)|column .*is_test/i.test(testFlagProbe.error.message || '')
    );
    if (testFlagProbe.error && !missingTestFlag) return jsonError(testFlagProbe.error.message, 500);
    if (!testFlagAvailable && kind !== 'real') return jsonError('Test-order separation is not active until the database migration is applied.', 503);
    const orderSelect = testFlagAvailable ? `${ORDER_ADMIN_SELECT},is_test` : ORDER_ADMIN_SELECT;
    let q = db.from(table).select(orderSelect, { count: 'exact' }).eq('company_id', companyId);
    if (status !== 'all') q = q.eq('order_status', status);
    if (testFlagAvailable && kind === 'real') q = q.eq('is_test', false);
    if (testFlagAvailable && kind === 'test') q = q.eq('is_test', true);
    const customerId = u.searchParams.get('customer_id');
    if (customerId) q = q.eq('customer_id', customerId);
    const from = (page - 1) * pageSize;
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(from, from + pageSize - 1);
    if (error) return jsonError(error.message, 500);
    const counts = await Promise.all([
      ...ORDER_STATUSES.map((status) => {
        let countQuery = supabase.from('website_orders').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('order_status', status);
        if (testFlagAvailable) countQuery = countQuery.eq('is_test', false);
        return countQuery;
      }),
      (() => {
        let countQuery = supabase.from('website_orders').select('id', { count: 'exact', head: true }).eq('company_id', companyId).ilike('payment_method', 'cod').eq('payment_status', 'pending');
        if (testFlagAvailable) countQuery = countQuery.eq('is_test', false);
        return countQuery;
      })(),
      testFlagAvailable
        ? supabase.from('website_orders').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('is_test', true)
        : Promise.resolve({ count: 0, error: null })
    ]);
    const countError = counts.find((result) => result.error);
    if (countError) return jsonError(countError.error.message, 500);
    const stats = Object.fromEntries(ORDER_STATUSES.map((status, index) => [status, counts[index].count || 0]));
    stats.cod_pending = counts[ORDER_STATUSES.length].count || 0;
    stats.test_count = counts[ORDER_STATUSES.length + 1].count || 0;
    return Response.json({ data: data || [], total: count || 0, page, pageSize, totalPages: Math.max(1, Math.ceil((count || 0) / pageSize)), stats, kind, test_flag_available: testFlagAvailable });
  }
  const {data,error}=await db.from(table).select('*').eq('company_id',companyId).order('created_at',{ascending:false}).limit(500);
  if(error)return jsonError(error.message,500);
  const rows=data||[];
  return Response.json({data:resource==='payments'?rows.map(sanitizePayment):rows});
}

export async function POST(request) {
  const b=await request.json().catch(()=>({}));
  if (b.resource === 'orders') return jsonError('Orders can only be created through the validated checkout flow.', 405);
  const resourceModule = ['order-status','order-contact'].includes(b.resource) ? 'orders' : b.resource === 'payments' ? 'payments' : ['shipping-methods','shipping-zones','shipping-rules'].includes(b.resource) ? 'shipping' : b.resource === 'orders' ? 'orders' : '__invalid__';
  const permissionAction = ['order-status','order-contact'].includes(b.resource) ? 'update' : 'create';
  const ctx = await ctxOrError(request,{resource:resourceModule,action:permissionAction}); if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
  const {supabase,companyId,user}=ctx;
  const db=b.resource==='payments'?createAdminClient():supabase;
  if (b.resource === 'order-contact') {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(b.id || ''));
    if (!isUuid) return jsonError('A valid order ID is required.');
    const customerName = cleanString(b.customer_name, 180);
    const customerPhone = cleanString(b.customer_phone, 30);
    const customerEmail = cleanString(b.customer_email, 254);
    const address = cleanString(b.address, 1000);
    const landmark = cleanString(b.landmark, 240);
    const city = cleanString(b.city, 120);
    const state = cleanString(b.state, 120);
    const pincode = cleanString(b.pincode, 20);
    if (!customerName) return jsonError('Customer name is required.');
    if (!address) return jsonError('Delivery address is required.');
    const { data: result, error: editError } = await supabase.rpc('update_website_order_contact_details', {
      p_company_id: companyId,
      p_order_id: b.id,
      p_payload: {
        customer_name: customerName,
        customer_phone: customerPhone || null,
        customer_email: customerEmail || null,
        shipping_address: {
          name: customerName,
          phone: customerPhone,
          address,
          landmark,
          city,
          state,
          pincode,
        },
      },
    });
    if (editError) return jsonError(editError.message, editError.code === '42501' ? 403 : editError.code === 'P0002' ? 404 : 400);
    const data = sanitizeOrder(result?.data);
    if (!data) return jsonError('Order contact update returned no order.', 500);
    return Response.json({ data, changed: result?.changed === true });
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
  const {data,error}=await db.from(table).insert(payload).select().single(); if(error)return jsonError(error.message,500);
  await audit(supabase,{companyId,userId:user.id,action:`phase3.${resource}.create`,entityType:table,entityId:data.id,newData:resource==='payments'?sanitizePaymentAuditSnapshot(data):data});
  return Response.json({data:resource==='payments'?sanitizePayment(data):data},{status:201});
}

export async function PATCH(request) {
  const b=await request.json().catch(()=>null);
  if(!b?.id||!b.resource)return jsonError('Resource and record id are required.');
  const table=tables[b.resource];if(!table)return jsonError('Unknown Phase 3 resource.',404);
  if (b.resource === 'orders' && (
    typeof b.is_test !== 'boolean' ||
    Object.keys(b).some((key) => !['resource', 'id', 'is_test'].includes(key))
  )) return jsonError('Order records can only be changed through order-status or test-order controls.', 405);
  const permissionModule=b.resource==='orders'?'orders':b.resource==='payments'?'payments':'shipping';
  const ctx=await ctxOrError(request,{resource:permissionModule,action:'update'});
  if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
  const{supabase,companyId,user}=ctx;
  const db=b.resource==='payments'?createAdminClient():supabase;
  if(b.resource==='orders'&&b.order_status&&!ORDER_STATUSES.includes(cleanString(b.order_status,40).toLowerCase()))return jsonError('Invalid order status.');
  const oldSelect = b.resource === 'orders' ? 'id,company_id,order_number,is_test' : '*';
  const{data:oldData}=await db.from(table).select(oldSelect).eq('company_id',companyId).eq('id',b.id).maybeSingle();
  if(!oldData)return jsonError('Record not found.',404);
  // The order PATCH endpoint only accepts the test flag. Do not include
  // company_id in the UPDATE payload: the WHERE clause already scopes the row,
  // and authenticated users receive column-level permission only for is_test.
  const p=b.resource==='orders'
    ? {is_test:b.is_test,updated_at:new Date().toISOString()}
    : {...b,company_id:companyId};
  delete p.id;delete p.resource;delete p.created_at;p.updated_at=new Date().toISOString();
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
  const updateSelect = b.resource === 'orders' ? 'id,company_id,order_number,is_test' : '*';
  const{data,error}=await db.from(table).update(p).eq('company_id',companyId).eq('id',b.id).select(updateSelect).single();
  if(error)return jsonError(error.message,500);
  const finalData=data||statusUpdate;
  await audit(supabase,{companyId,userId:user.id,action:b.resource==='orders'&&b.is_test!==undefined?'order.test_flag':`phase3.${b.resource}.update`,entityType:table,entityId:b.id,oldData:b.resource==='payments'?sanitizePaymentAuditSnapshot(oldData):oldData,newData:b.resource==='payments'?sanitizePaymentAuditSnapshot(finalData):finalData});
  if(statusUpdate){try{await runWebsiteAutomations({companyId,trigger:statusUpdate.order_status,order:statusUpdate})}catch(e){console.error('Order automation failed:',e)}}
  return Response.json({data:b.resource==='payments'?sanitizePayment(finalData):finalData});
}

export async function DELETE(request) { const u=new URL(request.url);const resource=u.searchParams.get('resource');const id=u.searchParams.get('id');if(resource==='orders')return jsonError('Orders cannot be deleted. Use Cancelled or Returned status.',405);const ctx=await ctxOrError(request);if(ctx.error)return jsonError('Access denied.',403);const{supabase,companyId,user}=ctx;const table=tables[resource];if(!table||!id)return jsonError('Resource and id are required.');const db=resource==='payments'?createAdminClient():supabase;const{data:oldData}=await db.from(table).select('*').eq('company_id',companyId).eq('id',id).maybeSingle();if(!oldData)return jsonError('Record not found.',404);const{error}=await db.from(table).delete().eq('company_id',companyId).eq('id',id);if(error)return jsonError(error.message,500);await audit(supabase,{companyId,userId:user.id,action:`phase3.${resource}.delete`,entityType:table,entityId:id,oldData:resource==='payments'?sanitizePaymentAuditSnapshot(oldData):oldData});return Response.json({ok:true}); }
