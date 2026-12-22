import {getWebsiteAdminContext,jsonError,audit} from '@/lib/website-admin';
import {createAdminClient} from '@/lib/supabase-admin';
import {legacyGa4Clicks} from '@/lib/legacy-ga4-clicks';
const tableMap={roles:'website_roles',automations:'website_automations'};
const allowedTriggers=new Set(['order_created','order_confirmed','order_shipped','order_delivered','low_stock','abandoned_cart']);
const allowedActions=new Set(['create_notification','update_order']);
const orderTriggers=new Set(['order_created','order_confirmed','order_shipped','order_delivered']);
const clean=(v,max=5000)=>typeof v==='string'?v.trim().slice(0,max):'';
const isDateOnly=(value)=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const parsed=new Date(value+'T00:00:00.000Z');
 return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
};
const getTrafficAnalytics=async(companyId,requestedStartDate,requestedEndDate)=>{
 const dateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'});
 const today=dateFormatter.format(new Date());
 const todayStart=new Date(today+'T00:00:00+05:30');
 const defaultStart=dateFormatter.format(new Date(todayStart.getTime()-29*86400000));
 let startDate=requestedStartDate||defaultStart;
 let endDate=requestedEndDate||today;
 if(requestedStartDate&&!requestedEndDate)endDate=requestedStartDate;
 if(requestedEndDate&&!requestedStartDate)startDate=requestedEndDate;
 if(!isDateOnly(startDate)||!isDateOnly(endDate))throw new Error('Select valid start and end dates.');
 if(startDate>endDate)throw new Error('Start date must be on or before end date.');
 if(endDate>today)throw new Error('Future dates are not available yet.');
 const rangeEndStart=new Date(endDate+'T00:00:00+05:30');
 rangeEndStart.setDate(rangeEndStart.getDate()+1);
 const exclusiveEndDate=dateFormatter.format(rangeEndStart);
 const rangeStartIso=startDate+'T00:00:00+05:30';
 const rangeEndIso=exclusiveEndDate+'T00:00:00+05:30';
 const admin=createAdminClient();
 const [summary,daily,eventResult]=await Promise.all([
  admin.rpc('get_website_traffic_summary',{p_company_id:companyId,p_start_date:startDate,p_end_date:endDate}),
  admin.rpc('get_website_traffic_daily',{p_company_id:companyId,p_start_date:startDate,p_end_date:endDate}),
  admin.from('website_traffic_events')
   .select('created_at,visitor_id,event_type,page_path,target_label,target_path,source,medium,referrer_host')
   .eq('company_id',companyId)
   .gte('created_at',rangeStartIso)
   .lt('created_at',rangeEndIso)
   .order('created_at',{ascending:false})
   .limit(10000)
 ]);
 if(summary.error||daily.error||eventResult.error)throw new Error((summary.error||daily.error||eventResult.error).message);
 const row=Array.isArray(summary.data)?summary.data[0]:summary.data;
 const events=eventResult.data||[];
 const historicalClicks=legacyGa4Clicks.filter(item=>item.date>=startDate&&item.date<=endDate);
 const pageMap=new Map();
 const clickMap=new Map();
 const sourceMap=new Map();
 for(const event of events){
  const eventDate=dateFormatter.format(new Date(event.created_at));
  const pagePath=event.page_path||'/';
  let page=pageMap.get(pagePath);
  if(!page){
   page={page_path:pagePath,page_views:0,uniqueVisitors:new Set(),clicks:0,link_clicks:0,button_clicks:0};
   pageMap.set(pagePath,page);
  }
  page.uniqueVisitors.add(event.visitor_id);
  if(event.event_type==='page_view')page.page_views+=1;
  if(event.event_type==='link_click'||event.event_type==='button_click'){
   page.clicks+=1;
   if(event.event_type==='link_click')page.link_clicks+=1;
   if(event.event_type==='button_click')page.button_clicks+=1;
   const label=event.target_label||'(Unlabelled click)';
   const targetPath=event.target_path||'(No destination)';
   const clickKey=[eventDate,pagePath,event.event_type,label,targetPath].join('::');
   let click=clickMap.get(clickKey);
   if(!click){
    click={date:eventDate,page_path:pagePath,click_type:event.event_type,target_label:label,target_path:targetPath,clicks:0};
    clickMap.set(clickKey,click);
   }
   click.clicks+=1;
  }
  const source=(event.source||'direct')+' / '+(event.medium||'(none)');
  let sourceRow=sourceMap.get(source);
  if(!sourceRow){sourceRow={source,visits:0,page_views:0,clicks:0,uniqueVisitors:new Set()};sourceMap.set(source,sourceRow);}
  sourceRow.uniqueVisitors.add(event.visitor_id);
  if(event.event_type==='page_view'){sourceRow.visits+=1;sourceRow.page_views+=1;}
  if(event.event_type==='link_click'||event.event_type==='button_click')sourceRow.clicks+=1;
 }
 for(const item of historicalClicks){
  let page=pageMap.get(item.page_path);
  if(!page){
   page={page_path:item.page_path,page_views:0,uniqueVisitors:new Set(),clicks:0,link_clicks:0,button_clicks:0,ga4_outbound_clicks:0};
   pageMap.set(item.page_path,page);
  }
  page.ga4_outbound_clicks=(page.ga4_outbound_clicks||0)+Number(item.clicks||0);
 }
 const pageBreakdown=Array.from(pageMap.values()).map(({uniqueVisitors,...page})=>({...page,unique_visitors:uniqueVisitors.size,ga4_outbound_clicks:Number(page.ga4_outbound_clicks||0)})).sort((a,b)=>(b.page_views+b.clicks+b.ga4_outbound_clicks)-(a.page_views+a.clicks+a.ga4_outbound_clicks));
 const firstPartyClickBreakdown=Array.from(clickMap.values()).map(item=>({...item,source:'First-party tracker'}));
 const ga4ClickBreakdown=historicalClicks.map(item=>({
  date:item.date,page_path:item.page_path,click_type:'outbound_click',target_label:item.target_label,
  target_path:item.target_path,clicks:Number(item.clicks||0),source:'Google Analytics 4 (historical)'
 }));
 const clickBreakdown=[...firstPartyClickBreakdown,...ga4ClickBreakdown].sort((a,b)=>b.date.localeCompare(a.date)||b.clicks-a.clicks||a.page_path.localeCompare(b.page_path));
 const sourceBreakdown=Array.from(sourceMap.values()).map(({uniqueVisitors,...source})=>({...source,unique_visitors:uniqueVisitors.size})).sort((a,b)=>b.visits-a.visits);
 const ga4DailyMap=new Map();
 for(const item of historicalClicks)ga4DailyMap.set(item.date,(ga4DailyMap.get(item.date)||0)+Number(item.clicks||0));
 const dailyMap=new Map((daily.data||[]).map(item=>[String(item.report_date).slice(0,10),{...item,ga4_outbound_clicks:0}]));
 for(const [date,clicks] of ga4DailyMap){
  const existing=dailyMap.get(date)||{report_date:date,page_views:0,unique_visitors:0,clicks:0,link_clicks:0,button_clicks:0,ga4_outbound_clicks:0};
  existing.ga4_outbound_clicks=clicks;
  dailyMap.set(date,existing);
 }
 const trafficDaily=Array.from(dailyMap.values()).sort((a,b)=>String(b.report_date).localeCompare(String(a.report_date)));
 const ga4OutboundClicks=historicalClicks.reduce((sum,item)=>sum+Number(item.clicks||0),0);
 return {
  traffic:{page_views:0,unique_visitors:0,clicks:0,link_clicks:0,button_clicks:0,...(row||{})},
  trafficDaily,
  trafficRange:{startDate,endDate},
  ga4OutboundClicks,
  ga4ClickCoverage:{startDate:'2026-11-23',endDate:'2026-12-19',events:historicalClicks.length},
  pageBreakdown,
  clickBreakdown,
  sourceBreakdown,
  detailRows:events.length,
  detailTruncated:events.length===10000
 };
};
const getAnalytics=async(supabase,companyId)=>{
 const{data,error}=await supabase.rpc('get_website_analytics',{p_company_id:companyId});
 if(error)throw new Error(error.message);

 const dateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'});
 const endDate=dateFormatter.format(new Date());
 const endDateStart=new Date(endDate+'T00:00:00+05:30');
 const startDate=dateFormatter.format(new Date(endDateStart.getTime()-29*86400000));
 const admin=createAdminClient();
 const [trafficSummary,trafficDaily]=await Promise.all([
  admin.rpc('get_website_traffic_summary',{
   p_company_id:companyId,p_start_date:startDate,p_end_date:endDate
  }),
  admin.rpc('get_website_traffic_daily',{
   p_company_id:companyId,p_start_date:startDate,p_end_date:endDate
  })
 ]);
 if(trafficSummary.error||trafficDaily.error){
  throw new Error((trafficSummary.error||trafficDaily.error).message);
 }
 const trafficRow=Array.isArray(trafficSummary.data)
  ? trafficSummary.data[0]
  : trafficSummary.data;
 return {
  ...(data||{}),
  traffic:{
   page_views:0,unique_visitors:0,clicks:0,link_clicks:0,button_clicks:0,
   ...(trafficRow||{})
  },
  trafficDaily:trafficDaily.data||[],
  trafficRange:{startDate,endDate}
 };
};
export async function GET(request){
 const params=new URL(request.url).searchParams;
 const r=params.get('resource'),ctx=await getWebsiteAdminContext(request);
 if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
 const{supabase,companyId}=ctx;
 if(r==='traffic'){
  const startDate=params.get('startDate')||params.get('start');
  const endDate=params.get('endDate')||params.get('end');
  try{return Response.json({data:await getTrafficAnalytics(companyId,startDate,endDate)});}catch(e){return jsonError(e.message,400);}
 }
 if(r==='analytics'){
  try{return Response.json({data:await getAnalytics(supabase,companyId)});}catch(e){return jsonError(e.message,500);}
 }
 if(r==='reports'){
  const summary=await getAnalytics(supabase,companyId).catch(e=>null);
  const testFlagProbe=await supabase.from('website_orders').select('is_test').eq('company_id',companyId).limit(1);
  const testFlagAvailable=!testFlagProbe.error;
  const missingTestFlag=testFlagProbe.error&&(
   testFlagProbe.error.code==='42703'
   ||testFlagProbe.error.code==='PGRST204'
   ||/is_test.*(does not exist|schema cache)|column .*is_test/i.test(testFlagProbe.error.message||'')
  );
  if(testFlagProbe.error&&!missingTestFlag)return jsonError(testFlagProbe.error.message,500);

  let testOrderRows=[];
  if(testFlagAvailable){
   const{data,error}=await supabase.from('website_orders').select('id').eq('company_id',companyId).eq('is_test',true).limit(10000);
   if(error)return jsonError(error.message,500);
   testOrderRows=data||[];
  }

  let ordersQuery=supabase.from('website_orders').select('*').eq('company_id',companyId).order('created_at',{ascending:false}).limit(5000);
  let itemsQuery=supabase.from('website_order_items').select('*').eq('company_id',companyId).order('id').limit(20000);
  if(testFlagAvailable){
   ordersQuery=ordersQuery.eq('is_test',false);
   if(testOrderRows.length)itemsQuery=itemsQuery.not('order_id','in',`(${testOrderRows.map(row=>row.id).join(',')})`);
  }
  const[o,i,p]=await Promise.all([ordersQuery,itemsQuery,supabase.from('website_products').select('*').eq('company_id',companyId).order('created_at',{ascending:false}).limit(2000)]);
  if(o.error||i.error||p.error)return jsonError((o.error||i.error||p.error).message,500);
  return Response.json({data:{summary,orders:o.data||[],items:i.data||[],products:p.data||[],testOrders:testOrderRows.length}});
 }
 if(r==='health'){
  const tables=['website_settings','website_products','website_categories','website_orders','website_order_items','customers','website_product_reviews','website_discounts'];
  const checks=await Promise.all(tables.map(async t=>{const{count,error}=await supabase.from(t).select('id',{count:'exact',head:true}).eq('company_id',companyId);return{table:t,ok:!error,count:count||0,error:error?.message||null}}));
  const status=checks.every(c=>c.ok)?'healthy':checks.some(c=>c.ok)?'degraded':'down';
  return Response.json({data:{status,checks,checkedAt:new Date().toISOString()}});
 }
 const t=tableMap[r];if(!t)return jsonError('Unknown Phase 6 resource.',404);
 const{data,error}=await supabase.from(t).select('*').eq('company_id',companyId).order('created_at',{ascending:false});
 if(error)return jsonError(error.message,500);
 if(r==='roles'){
  const [{data:profiles,error:profilesError},{data:assignments,error:assignmentsError}]=await Promise.all([
   supabase.from('profiles').select('id,display_name,role,active').eq('company_id',companyId).eq('active',true).order('display_name'),
   supabase.from('website_user_role_assignments').select('user_id,role_id').eq('company_id',companyId)
  ]);
  if(profilesError||assignmentsError)return jsonError((profilesError||assignmentsError).message,500);
  const assigned=new Map((assignments||[]).map(x=>[x.user_id,x.role_id]));
  const users=(profiles||[]).filter(p=>!['admin','super_admin'].includes(p.role)).map(p=>({...p,website_role_id:assigned.get(p.id)||''}));
  return Response.json({data:data||[],users});
 }
 return Response.json({data:data||[]});
}
export async function POST(request){
 const r=new URL(request.url).searchParams.get('resource'),ctx=await getWebsiteAdminContext(request);
 if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
 const{supabase,companyId,user}=ctx,b=await request.json().catch(()=>({})),t=tableMap[r];
 if(r==='staff-invite'){
  if(!['admin','super_admin'].includes(ctx.profile?.role))return jsonError('Only company admins can invite staff.',403);
  const email=clean(b.email,254).toLowerCase();
  const displayName=clean(b.display_name,120);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return jsonError('Enter a valid staff email address.');
  if(!displayName)return jsonError('Staff name is required.');
  const admin=createAdminClient();
  const {data,error}=await admin.auth.admin.inviteUserByEmail(email,{
    data:{company_id:companyId,display_name:displayName,role:'staff'}
  });
  if(error)return jsonError(error.message,400);
  const invitedUser=data?.user;
  if(!invitedUser?.id)return jsonError('The invitation service did not return a user.',500);
  const {error:profileError}=await admin.from('profiles').upsert({
    id:invitedUser.id,company_id:companyId,display_name:displayName,role:'staff',active:true
  },{onConflict:'id'});
  if(profileError){
    await admin.auth.admin.deleteUser(invitedUser.id);
    return jsonError('Invitation could not be linked to a staff profile: '+profileError.message,500);
  }
  await audit(supabase,{companyId,userId:user.id,action:'staff.invite',entityType:'profile',entityId:invitedUser.id,newData:{email,display_name:displayName,role:'staff'}});
  return Response.json({data:{id:invitedUser.id,email,display_name:displayName},message:'Invitation email sent. Assign a website role below.'},{status:201});
 }
 if(r==='role-assignment'){
  const userId=clean(b.user_id,80),roleId=b.role_id?clean(b.role_id,80):null;
  if(!userId)return jsonError('Staff user is required.');
  const {data,error}=await supabase.rpc('assign_website_user_role',{p_company_id:companyId,p_user_id:userId,p_role_id:roleId});
  if(error)return jsonError(error.message,error.code==='42501'?403:400);
  await audit(supabase,{companyId,userId:user.id,action:'roles.assign',entityType:'profile',entityId:userId,newData:data});
  return Response.json({data});
 }
 if(!t)return jsonError('Unknown Phase 6 resource.',404);
 if(r==='automations'){
  const trigger=clean(b.trigger_type,80),action=clean(b.action_type,80);
  if(!allowedTriggers.has(trigger)||!allowedActions.has(action))return jsonError('Invalid automation trigger or action.');
  if(action==='update_order'&&!orderTriggers.has(trigger))return jsonError('Update order is only available for order-related triggers.');
  if(!clean(b.name,120))return jsonError('Automation name is required.');
 }
 if(r==='roles'){
  const name=clean(b.name,80);if(!name)return jsonError('Role name is required.');
  const incoming=b.permissions?.modules&&typeof b.permissions.modules==='object'?b.permissions.modules:{};
  const allowedModules=["dashboard","orders","abandoned_carts","customers","b2b_enquiries","products","import_export","images","categories","brands","collections","variants","inventory","reviews","discounts","campaigns","notifications","homepage","banners","pages","navigation","theme","seo","blog","footer","shipping","payments","automations","analytics","reports","system_health","audit_log","settings"];
  const permissions={modules:Object.fromEntries(allowedModules.map(module=>{const view=incoming[module]?.view===true;return [module,{view,create:view&&incoming[module]?.create===true,update:view&&incoming[module]?.update===true,delete:view&&incoming[module]?.delete===true}]}))};
  if(!permissions.modules.dashboard.view)return jsonError('Dashboard view permission is required for admin access.');
  b.name=name;b.description=clean(b.description,500)||null;b.permissions=permissions;
 }
 const p={...b,company_id:companyId};delete p.resource;delete p.id;delete p.company_id;
 if(r==='automations'){
  p.name=clean(p.name,120);p.trigger_type=clean(p.trigger_type,80);p.action_type=clean(p.action_type,80);p.config=p.config&&typeof p.config==='object'?p.config:{};p.is_active=p.is_active!==false;
 }
 const{data,error}=await supabase.from(t).insert({...p,company_id:companyId}).select().single();if(error)return jsonError(error.message,500);
 await audit(supabase,{companyId,userId:user.id,action:`phase6.${r}.create`,entityType:t,entityId:data.id,newData:data});return Response.json({data},{status:201});
}
export async function DELETE(request){const r=new URL(request.url).searchParams.get('resource'),ctx=await getWebsiteAdminContext(request);if(ctx.error)return jsonError('Access denied.',403);const{supabase,companyId,user}=ctx,b=await request.json().catch(()=>({})),t=tableMap[r];if(!t||!b.id)return jsonError('Resource and id required.');const{data:oldData}=await supabase.from(t).select('*').eq('company_id',companyId).eq('id',b.id).maybeSingle();if(!oldData)return jsonError('Record not found.',404);const{error}=await supabase.from(t).delete().eq('company_id',companyId).eq('id',b.id);if(error)return jsonError(error.message,500);await audit(supabase,{companyId,userId:user.id,action:`phase6.${r}.delete`,entityType:t,entityId:b.id,oldData});return Response.json({ok:true})}

export async function PATCH(request){
 const r=new URL(request.url).searchParams.get('resource');
 const ctx=await getWebsiteAdminContext(request);
 if(ctx.error)return jsonError(ctx.error==='UNAUTHENTICATED'?'Please login.':'Access denied.',ctx.error==='UNAUTHENTICATED'?401:403);
 const{supabase,companyId,user}=ctx;
 const b=await request.json().catch(()=>null);
 const t=tableMap[r];
 if(!t||!b?.id)return jsonError('Resource and record id are required.');
 const{data:oldData,error:readError}=await supabase.from(t).select('*').eq('company_id',companyId).eq('id',b.id).maybeSingle();
 if(readError)return jsonError(readError.message,500);
 if(!oldData)return jsonError('Record not found.',404);
 const nextTrigger=b.trigger_type!==undefined?clean(b.trigger_type,80):oldData.trigger_type;
 const nextAction=b.action_type!==undefined?clean(b.action_type,80):oldData.action_type;
 if(nextAction==='update_order'&&!orderTriggers.has(nextTrigger))return jsonError('Update order is only available for order-related triggers.');
 const p={};
 if(r==='automations'){
  if(b.name!==undefined){const name=clean(b.name,120);if(!name)return jsonError('Automation name is required.');p.name=name;}
  if(b.trigger_type!==undefined){const trigger=clean(b.trigger_type,80);if(!allowedTriggers.has(trigger))return jsonError('Invalid automation trigger.');p.trigger_type=trigger;}
  if(b.action_type!==undefined){const action=clean(b.action_type,80);if(!allowedActions.has(action))return jsonError('Invalid automation action.');p.action_type=action;}
  if(b.config!==undefined){if(!b.config||typeof b.config!=='object'||Array.isArray(b.config))return jsonError('Automation config must be an object.');p.config=b.config;}
  if(b.is_active!==undefined){if(typeof b.is_active!=='boolean')return jsonError('is_active must be boolean.');p.is_active=b.is_active;}
 }else{
  return jsonError('This resource does not support updates.',405);
 }
 if(!Object.keys(p).length)return jsonError('No changes supplied.');
 const{data,error}=await supabase.from(t).update(p).eq('company_id',companyId).eq('id',b.id).select().single();
 if(error)return jsonError(error.message,500);
 await audit(supabase,{companyId,userId:user.id,action:`phase6.${r}.update`,entityType:t,entityId:b.id,oldData,newData:data});
 return Response.json({data});
}
