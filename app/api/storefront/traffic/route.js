import {createAdminClient} from '@/lib/supabase-admin';

const UUID_PATTERN=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_TYPES=new Set(['page_view','link_click','button_click']);
function cleanText(value,max=160){
 if(typeof value!=='string')return null;
 const text=value.replace(/[\\u0000-\\u001f\\u007f]/g,' ').replace(/\\s+/g,' ').trim().slice(0,max);
 return text||null;
}
function publicPath(value){
 const path=cleanText(value,300)?.split(/[?#]/)[0];
 if(!path||!path.startsWith('/')||path.startsWith('//'))return null;
 if(/^\\/(admin|website|login|account|checkout|order-confirmation|order-tracking)(\\/|$)/i.test(path))return null;
 return path;
}
export async function POST(request){
 if(process.env.VERCEL_ENV!=='production')return Response.json({error:'Traffic tracking is production-only.'},{status:403});
 let expectedOrigin='https://mypinkbox.vercel.app';
 try{expectedOrigin=new URL(process.env.NEXT_PUBLIC_SITE_URL||expectedOrigin).origin}catch{}
 const origin=request.headers.get('origin');
 if(!origin||origin!==expectedOrigin)return Response.json({error:'Invalid request origin.'},{status:403});
 const body=await request.json().catch(()=>null);
 if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'Invalid event payload.'},{status:400});
 const eventType=cleanText(body.event_type,30),visitorId=cleanText(body.visitor_id,36),sessionId=cleanText(body.session_id,36),pagePath=publicPath(body.page_path);
 if(!EVENT_TYPES.has(eventType)||!UUID_PATTERN.test(visitorId||'')||!UUID_PATTERN.test(sessionId||'')||!pagePath)return Response.json({error:'Invalid traffic event.'},{status:400});
 const db=createAdminClient();
 const {data:settings,error:settingsError}=await db.from('website_settings').select('company_id').eq('slug','pinkbox').eq('status','active').maybeSingle();
 if(settingsError||!settings?.company_id)return Response.json({error:'Store analytics is unavailable.'},{status:503});
 const {error}=await db.from('website_traffic_events').insert({
  company_id:settings.company_id,visitor_id:visitorId,session_id:sessionId,event_type:eventType,page_path:pagePath,
  target_label:eventType==='page_view'?null:cleanText(body.target_label,120),
  target_path:eventType==='page_view'?null:cleanText(body.target_path,300),
  referrer_host:cleanText(body.referrer_host,253)?.toLowerCase()||null,
  source:cleanText(body.source,120)||'direct',medium:cleanText(body.medium,120)||'(none)'
 });
 if(error){console.error('Website traffic event insert failed:',error.message);return Response.json({error:'Unable to record website activity.'},{status:503})}
 return Response.json({ok:true},{status:202});
}
