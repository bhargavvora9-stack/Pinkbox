'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {RefreshCw,BarChart3,Shield,Workflow,HeartPulse,Trash2,Plus,CalendarDays} from 'lucide-react';
const money=n=>`₹${Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
const istDateValue=(date=new Date())=>{
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const part=type=>parts.find(item=>item.type===type)?.value||'';
 return part('year')+'-'+part('month')+'-'+part('day');
};
const shiftTrafficDate=(value,days)=>{
 const [year,month,day]=value.split('-').map(Number);
 return new Date(Date.UTC(year,month-1,day+days)).toISOString().slice(0,10);
};
const getTrafficRangeForDays=(days)=>{const end=istDateValue();return{startDate:shiftTrafficDate(end,-(days-1)),endDate:end}};
const getDefaultTrafficRange=()=>getTrafficRangeForDays(30);
const buildTrafficRows=(start,end,source)=>{
 if(!start||!end||start>end)return [];
 const map=new Map((source||[]).map(row=>[String(row.report_date).slice(0,10),row]));
 const rows=[],cursor=new Date(start+'T00:00:00Z'),stop=new Date(end+'T00:00:00Z');
 while(cursor<=stop&&rows.length<367){
  const key=cursor.toISOString().slice(0,10),item=map.get(key)||{};
  rows.push({report_date:key,page_views:Number(item.page_views||0),unique_visitors:Number(item.unique_visitors||0),clicks:Number(item.clicks||0),link_clicks:Number(item.link_clicks||0),button_clicks:Number(item.button_clicks||0),ga4_outbound_clicks:Number(item.ga4_outbound_clicks||0)});
  cursor.setUTCDate(cursor.getUTCDate()+1);
 }
 return rows.reverse();
};
const api=async(resource,options={},query={})=>{const params=new URLSearchParams({resource,...query});const r=await fetch(`/api/website/phase6?${params.toString()}`,{cache:'no-store',...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Request failed');return resource==='roles'?{data:j.data||[],users:j.users||[]}:resource==='staff-invite'?{data:j.data,message:j.message}:j.data};
function Shell({title,icon:Icon,children,onRefresh}){return <div className="space-y-5"><div className="flex items-center justify-between"><div className="flex items-center gap-3"><div className="rounded-xl bg-gray-900 p-2.5 text-white"><Icon size={18}/></div><div><h1 className="text-2xl font-semibold">{title}</h1><p className="text-sm text-gray-500"></p></div></div>{onRefresh&&<button onClick={onRefresh} className="rounded-xl border bg-white p-2.5"><RefreshCw size={17}/></button>}</div>{children}</div>}
function Card({label,value}){return <div className="rounded-2xl border bg-white p-5"><div className="text-sm text-gray-500">{label}</div><div className="mt-2 text-2xl font-semibold">{value}</div></div>}
function Panel({title,children}){return <div className="rounded-2xl border bg-white p-5"><div className="mb-4 font-semibold">{title}</div>{children}</div>}
function SummaryCards({stats}){const cards=[['Gross Order Value',money(stats.grossOrderValue)],['Net Sales',money(stats.sales)],['Valid Orders',stats.orders],...(Number.isFinite(Number(stats.testOrders))?[['Test Orders',stats.testOrders]]:[]),['AOV',money(stats.aov)],['Paid Sales',money(stats.paidSales)],['Outstanding',money(stats.outstandingSales)],['Discounts',money(stats.discounts)],['Shipping',money(stats.shipping)],['Tax',money(stats.tax)],['Customers',stats.customers],['Products',stats.products],['Low Stock',stats.lowStock],['Out of Stock',stats.outOfStock]];return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([k,v])=><Card key={k} label={k} value={v}/>)}</div>}
function TrafficCards({traffic,daily=[],range,pageBreakdown=[],clickBreakdown=[],sourceBreakdown=[],detailTruncated=false,ga4OutboundClicks=0,ga4ClickCoverage=null,fromDate,toDate,onFromDateChange,onToDateChange,onPresetChange,loading=false}) {
 const today=istDateValue();
 const items=[['Page Views',traffic?.page_views,'Total pages viewed'],['Unique Visitors',traffic?.unique_visitors,'Unique visitors'],['Total Clicks',traffic?.clicks,'First-party links + buttons'],['Link Clicks',traffic?.link_clicks,'First-party links selected'],['Button Clicks',traffic?.button_clicks,'First-party buttons selected'],['GA4 Outbound Clicks',ga4OutboundClicks,'Historical Google Analytics links']];
 const dailyRows=buildTrafficRows(range?.startDate||fromDate,range?.endDate||toDate,daily);
 const maxViews=Math.max(1,...dailyRows.map(row=>Number(row.page_views||0)));
 const exportClicks=()=>{
  if(!clickBreakdown.length)return;
  const columns=['date','page_path','target_label','target_path','click_type','source','clicks'];
  const escape=value=>'"'+String(value??'').replaceAll('"','""')+'"';
  const csv=[columns.map(escape).join(','),...clickBreakdown.map(row=>columns.map(key=>escape(row[key])).join(','))].join('\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='pinkbox-traffic-click-details.csv';anchor.click();URL.revokeObjectURL(url);
 };
 return <div className="space-y-5">
  <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
   <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
    <div><h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900"><CalendarDays size={18}/>Website Traffic &amp; Clicks</h2><p className="mt-1 text-sm text-gray-500">Public PinkBox website activity, grouped by India date (IST).</p></div>
    <div className="flex flex-wrap items-end gap-2">
     <label className="text-xs font-medium text-gray-600">From<input aria-label="Traffic start date" type="date" value={fromDate} max={toDate} onChange={e=>onFromDateChange(e.target.value)} className="mt-1 block rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900"/></label>
     <label className="text-xs font-medium text-gray-600">To<input aria-label="Traffic end date" type="date" value={toDate} min={fromDate} max={today} onChange={e=>onToDateChange(e.target.value)} className="mt-1 block rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900"/></label>
     <div className="flex gap-1 rounded-lg bg-gray-100 p-1">{[7,30,90].map(days=><button key={days} type="button" onClick={()=>onPresetChange(days)} disabled={loading} className="rounded-md px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-white disabled:opacity-50">{days}D</button>)}</div>
    </div>
   </div>
   <p className="text-xs text-gray-500">Showing {range?.startDate||fromDate} to {range?.endDate||toDate}</p>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
    {items.map(([label,value,detail])=><div key={label} className="rounded-xl border border-gray-200 bg-gray-50 p-4"><div className="text-xs font-medium text-gray-500">{label}</div><div className="mt-2 text-2xl font-semibold tabular-nums text-gray-900">{loading?'…':Number(value||0).toLocaleString('en-IN')}</div><div className="mt-1 text-xs text-gray-500">{detail}</div></div>)}
   </div>
   <div className="rounded-xl border border-gray-200">
    <div className="border-b border-gray-200 px-4 py-3"><h3 className="font-semibold text-gray-900">Daily Website Activity</h3><p className="mt-1 text-xs text-gray-500">Page Views count page loads/navigation. Clicks count public website links and buttons.</p></div>
    <div className="overflow-x-auto"><table className="min-w-[850px] w-full text-left text-sm">
     <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500"><tr>{['Date','Page Views','Daily Visitors','Total Clicks','Link Clicks','Button Clicks','GA4 Outbound'].map(x=><th key={x} className="px-4 py-3">{x}</th>)}</tr></thead>
     <tbody className="divide-y divide-gray-100">
      {dailyRows.map((row,i)=><tr key={row.report_date||i} className="hover:bg-gray-50"><td className="whitespace-nowrap px-4 py-3 font-medium text-gray-800">{new Date((row.report_date||'')+'T00:00:00+05:30').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})}</td><td className="px-4 py-3 tabular-nums">{Number(row.page_views||0).toLocaleString('en-IN')}<div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-pink-500" style={{width:(Math.min(100,(Number(row.page_views||0)/maxViews)*100))+'%'}}/></div></td><td className="px-4 py-3 tabular-nums">{Number(row.unique_visitors||0).toLocaleString('en-IN')}</td><td className="px-4 py-3 tabular-nums font-semibold">{Number(row.clicks||0).toLocaleString('en-IN')}</td><td className="px-4 py-3 tabular-nums">{Number(row.link_clicks||0).toLocaleString('en-IN')}</td><td className="px-4 py-3 tabular-nums">{Number(row.button_clicks||0).toLocaleString('en-IN')}</td><td className="px-4 py-3 tabular-nums font-semibold">{Number(row.ga4_outbound_clicks||0).toLocaleString('en-IN')}</td></tr>)}
      {!loading&&!dailyRows.length&&<tr><td colSpan={7} className="p-8 text-center text-gray-500">No website activity in this date range.</td></tr>}
      {loading&&<tr><td colSpan={7} className="p-8 text-center text-gray-500">Loading website activity…</td></tr>}
     </tbody>
    </table></div>
   </div>
   <p className="text-xs text-gray-500">Only public storefront pages are tracked. Admin/account pages and Preview deployments are excluded. Anonymous random visitor IDs are used; names, phone numbers and IP addresses are not stored.</p>
  </section>
  <div className="overflow-hidden rounded-2xl border bg-white">
   <div className="border-b p-5"><h3 className="font-semibold">Page-wise Activity</h3><p className="mt-1 text-xs text-gray-500">Which PinkBox pages visitors opened and where clicks happened.</p></div>
   <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr>{['Page','Unique Visitors','Page Views','Total Clicks','Link Clicks','Button Clicks','GA4 Outbound'].map(x=><th key={x} className="whitespace-nowrap px-4 py-3">{x}</th>)}</tr></thead><tbody className="divide-y">{pageBreakdown.map((page,i)=><tr key={page.page_path||i}><td className="max-w-[280px] break-all px-4 py-3 font-medium">{page.page_path}</td><td className="px-4 py-3">{page.unique_visitors}</td><td className="px-4 py-3">{page.page_views}</td><td className="px-4 py-3">{page.clicks}</td><td className="px-4 py-3">{page.link_clicks}</td><td className="px-4 py-3">{page.button_clicks}</td><td className="px-4 py-3 font-semibold">{Number(page.ga4_outbound_clicks||0)}</td></tr>)}{!pageBreakdown.length&&<tr><td colSpan={7} className="p-8 text-center text-gray-500">No page activity recorded for this date range.</td></tr>}</tbody></table></div>
  </div>
  <div className="overflow-hidden rounded-2xl border bg-white">
   <div className="flex flex-wrap items-center justify-between gap-2 border-b p-5"><div><h3 className="font-semibold">Click Details</h3><p className="mt-1 text-xs text-gray-500">Date, page where the click happened, clicked item and destination.</p></div><button type="button" onClick={exportClicks} disabled={!clickBreakdown.length} className="rounded-xl border px-3 py-2 text-sm font-medium disabled:opacity-40">Export Click CSV</button></div>
   <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr>{['Date','Page','Clicked Item','Destination','Click Type','Data Source','Count'].map(x=><th key={x} className="whitespace-nowrap px-4 py-3">{x}</th>)}</tr></thead><tbody className="divide-y">{clickBreakdown.map((click,i)=><tr key={[click.date,click.page_path,click.target_label,click.target_path,click.click_type,i].join('-')}><td className="whitespace-nowrap px-4 py-3">{click.date}</td><td className="max-w-[220px] break-all px-4 py-3">{click.page_path}</td><td className="max-w-[260px] px-4 py-3 font-medium">{click.target_label}</td><td className="max-w-[260px] break-all px-4 py-3 text-gray-600">{click.target_path}</td><td className="whitespace-nowrap px-4 py-3 capitalize">{click.click_type?.replaceAll('_',' ')}</td><td className="whitespace-nowrap px-4 py-3 text-xs">{click.source||'First-party tracker'}</td><td className="px-4 py-3 font-semibold">{click.clicks}</td></tr>)}{!clickBreakdown.length&&<tr><td colSpan={7} className="p-8 text-center text-gray-500">No click details recorded for this date range.</td></tr>}</tbody></table></div>
   {ga4ClickCoverage&&<p className="border-t px-5 py-3 text-xs text-gray-500">Historical GA4 outbound click snapshot: {ga4ClickCoverage.startDate} to {ga4ClickCoverage.endDate}. GA4 link text was not supplied in the export; labels are identified from the saved destination URL. GA4 clicks are separate from first-party totals to avoid double counting.</p>}
   {detailTruncated&&<p className="border-t px-5 py-3 text-xs text-amber-700">Click detail list is limited to the latest 10,000 events. Summary cards and daily totals use database aggregates.</p>}
  </div>
  <div className="overflow-hidden rounded-2xl border bg-white">
   <div className="border-b p-5"><h3 className="font-semibold">First-Party Traffic Sources</h3><p className="mt-1 text-xs text-gray-500">Visitors and activity recorded by PinkBox&apos;s first-party tracker.</p></div>
   <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr>{['Source / Medium','Unique Visitors','Page Views','Clicks'].map(x=><th key={x} className="px-4 py-3">{x}</th>)}</tr></thead><tbody className="divide-y">{sourceBreakdown.map((source,i)=><tr key={source.source||i}><td className="px-4 py-3 font-medium">{source.source}</td><td className="px-4 py-3">{source.unique_visitors}</td><td className="px-4 py-3">{source.page_views}</td><td className="px-4 py-3">{source.clicks}</td></tr>)}{!sourceBreakdown.length&&<tr><td colSpan={4} className="p-8 text-center text-gray-500">No source data recorded for this date range.</td></tr>}</tbody></table></div>
  </div>
 </div>;
}
export function Phase6Analytics(){
 const[d,setD]=useState(null),[traffic,setTraffic]=useState(null),[trafficDaily,setTrafficDaily]=useState([]),[trafficRange,setTrafficRange]=useState(null),[pageBreakdown,setPageBreakdown]=useState([]),[clickBreakdown,setClickBreakdown]=useState([]),[sourceBreakdown,setSourceBreakdown]=useState([]),[detailTruncated,setDetailTruncated]=useState(false),[ga4OutboundClicks,setGa4OutboundClicks]=useState(0),[ga4ClickCoverage,setGa4ClickCoverage]=useState(null),[preset,setPreset]=useState('30d'),[err,setErr]=useState(''),[trafficLoading,setTrafficLoading]=useState(false);
 const[dateDefaults]=useState(getDefaultTrafficRange),[fromDate,setFromDate]=useState(dateDefaults.startDate),[toDate,setToDate]=useState(dateDefaults.endDate);
 const dateRangeRef=useRef({fromDate,toDate});useEffect(()=>{dateRangeRef.current={fromDate,toDate}},[fromDate,toDate]);
 const applyTrafficResult=useCallback(result=>{setTraffic(result.traffic||null);setTrafficDaily(result.trafficDaily||[]);setTrafficRange(result.trafficRange||null);setPageBreakdown(result.pageBreakdown||[]);setClickBreakdown(result.clickBreakdown||[]);setSourceBreakdown(result.sourceBreakdown||[]);setDetailTruncated(!!result.detailTruncated);setGa4OutboundClicks(Number(result.ga4OutboundClicks||0));setGa4ClickCoverage(result.ga4ClickCoverage||null);},[]);
 const loadTraffic=async(start=fromDate,end=toDate)=>{
  if(!start||!end||start>end){setErr('Please select a valid date range.');return;}
  setTrafficLoading(true);setErr('');
  try{applyTrafficResult(await api('traffic',{}, {startDate:start,endDate:end}));}
  catch(e){setErr(e.message||'Traffic report could not be loaded.');}
  finally{setTrafficLoading(false);}
 };
 const load=useCallback(async()=>{
  setErr('');
  const {fromDate:currentFromDate,toDate:currentToDate}=dateRangeRef.current;
  const [trafficResult,analyticsResult]=await Promise.allSettled([api('traffic',{}, {startDate:currentFromDate,endDate:currentToDate}),api('analytics')]);
  if(trafficResult.status==='fulfilled')applyTrafficResult(trafficResult.value);
  if(analyticsResult.status==='fulfilled')setD(analyticsResult.value);
  const failures=[trafficResult,analyticsResult].filter(x=>x.status==='rejected').map(x=>x.reason?.message||'Request failed');
  setErr(failures.join(' · '));
 },[applyTrafficResult]);
 const handleFromDateChange=value=>{
  setPreset('custom');setFromDate(value);
  if(value&&toDate&&value<=toDate)loadTraffic(value,toDate);
 };
 const handleToDateChange=value=>{
  setPreset('custom');setToDate(value);
  if(fromDate&&value&&fromDate<=value)loadTraffic(fromDate,value);
 };
 const handlePresetChange=days=>{
  const nextRange=getTrafficRangeForDays(days);
  setPreset(days+'d');
  setFromDate(nextRange.startDate);setToDate(nextRange.endDate);
  loadTraffic(nextRange.startDate,nextRange.endDate);
 };
 const resetTraffic=()=>handlePresetChange(30);
 useEffect(()=>{load()},[load]);
 if(!d&&!traffic)return <div className="p-12 text-center text-gray-500">{err||'Loading analytics…'}</div>;
 return <Shell title="Analytics & Reports" icon={BarChart3} onRefresh={load}>
  {err&&<div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{err}</div>}
  {traffic&&<TrafficCards traffic={traffic} daily={trafficDaily} range={trafficRange} pageBreakdown={pageBreakdown} clickBreakdown={clickBreakdown} sourceBreakdown={sourceBreakdown} detailTruncated={detailTruncated} ga4OutboundClicks={ga4OutboundClicks} ga4ClickCoverage={ga4ClickCoverage} preset={preset} fromDate={fromDate} toDate={toDate} onPresetChange={handlePresetChange} onFromDateChange={handleFromDateChange} onToDateChange={handleToDateChange} onReset={resetTraffic} loading={trafficLoading}/>}
  {d?.stats&&<SummaryCards stats={d.stats}/>}
  {!d?.stats&&<div className="rounded-xl border bg-white p-4 text-sm text-gray-600">Order analytics are temporarily unavailable. Website traffic above is loaded separately.</div>}
  {d?.stats&&<><div className="rounded-2xl border bg-blue-50 p-4 text-sm text-blue-800">Net Sales, Paid Sales, AOV, Daily Sales and Top Products exclude test, cancelled, returned and refunded orders. Gross Order Value includes real orders only; test orders are shown separately.</div><div className="grid gap-5 lg:grid-cols-2"><Panel title="Daily Sales (last 90 days)">{(d.daily||[]).map(x=><div key={x.date} className="flex justify-between border-b py-2 text-sm"><span>{x.date}</span><b>{money(x.total)}</b></div>)}</Panel><Panel title="Top Products (valid orders)">{(d.topProducts||[]).map(x=><div key={x.product_id||x.product_name} className="flex justify-between border-b py-2 text-sm"><span>{x.product_name}</span><b>{x.quantity} · {money(x.sales)}</b></div>)}</Panel><Panel title="Order Status"><pre className="whitespace-pre-wrap text-sm">{JSON.stringify(d.orderStatus,null,2)}</pre></Panel><Panel title="Payment Status"><pre className="whitespace-pre-wrap text-sm">{JSON.stringify(d.paymentStatus,null,2)}</pre></Panel></div></>}
 </Shell>;
}
export function Phase6Reports(){
 const[d,setD]=useState(null),[traffic,setTraffic]=useState(null),[trafficDaily,setTrafficDaily]=useState([]),[trafficRange,setTrafficRange]=useState(null),[pageBreakdown,setPageBreakdown]=useState([]),[clickBreakdown,setClickBreakdown]=useState([]),[sourceBreakdown,setSourceBreakdown]=useState([]),[detailTruncated,setDetailTruncated]=useState(false),[ga4OutboundClicks,setGa4OutboundClicks]=useState(0),[ga4ClickCoverage,setGa4ClickCoverage]=useState(null),[preset,setPreset]=useState('30d'),[q,setQ]=useState(''),[type,setType]=useState('orders'),[err,setErr]=useState(''),[trafficLoading,setTrafficLoading]=useState(false);
 const[dateDefaults]=useState(getDefaultTrafficRange),[fromDate,setFromDate]=useState(dateDefaults.startDate),[toDate,setToDate]=useState(dateDefaults.endDate);
 const dateRangeRef=useRef({fromDate,toDate});useEffect(()=>{dateRangeRef.current={fromDate,toDate}},[fromDate,toDate]);
 const applyTrafficResult=useCallback(result=>{setTraffic(result.traffic||null);setTrafficDaily(result.trafficDaily||[]);setTrafficRange(result.trafficRange||null);setPageBreakdown(result.pageBreakdown||[]);setClickBreakdown(result.clickBreakdown||[]);setSourceBreakdown(result.sourceBreakdown||[]);setDetailTruncated(!!result.detailTruncated);setGa4OutboundClicks(Number(result.ga4OutboundClicks||0));setGa4ClickCoverage(result.ga4ClickCoverage||null);},[]);
 const loadTraffic=async(start=fromDate,end=toDate)=>{
  if(!start||!end||start>end){setErr('Please select a valid date range.');return;}
  setTrafficLoading(true);setErr('');
  try{applyTrafficResult(await api('traffic',{}, {startDate:start,endDate:end}));}
  catch(e){setErr(e.message||'Traffic report could not be loaded.');}
  finally{setTrafficLoading(false);}
 };
 const load=useCallback(async()=>{
  setErr('');
  const {fromDate:currentFromDate,toDate:currentToDate}=dateRangeRef.current;
  const [trafficResult,reportResult]=await Promise.allSettled([api('traffic',{}, {startDate:currentFromDate,endDate:currentToDate}),api('reports')]);
  if(trafficResult.status==='fulfilled')applyTrafficResult(trafficResult.value);
  if(reportResult.status==='fulfilled')setD(reportResult.value);
  const failures=[trafficResult,reportResult].filter(x=>x.status==='rejected').map(x=>x.reason?.message||'Request failed');
  setErr(failures.join(' · '));
 },[applyTrafficResult]);
 const handleFromDateChange=value=>{
  setPreset('custom');setFromDate(value);
  if(value&&toDate&&value<=toDate)loadTraffic(value,toDate);
 };
 const handleToDateChange=value=>{
  setPreset('custom');setToDate(value);
  if(fromDate&&value&&fromDate<=value)loadTraffic(fromDate,value);
 };
 const handlePresetChange=days=>{
  const nextRange=getTrafficRangeForDays(days);
  setPreset(days+'d');
  setFromDate(nextRange.startDate);setToDate(nextRange.endDate);
  loadTraffic(nextRange.startDate,nextRange.endDate);
 };
 const resetTraffic=()=>handlePresetChange(30);
 useEffect(()=>{load()},[load]);
 const rows=d?.[type]||[],filtered=rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
 const exportCsv=()=>{if(!rows.length)return;const keys=Object.keys(rows[0]);const esc=v=>`"${String(v??'').replaceAll('"','""')}"`;const csv=[keys.map(esc).join(','),...rows.map(r=>keys.map(k=>esc(r[k])).join(','))].join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=`pinkbox-${type}-report.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
 return <Shell title="Reports" icon={BarChart3} onRefresh={load}>
  {err&&<div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{err}</div>}
  {traffic&&<TrafficCards traffic={traffic} daily={trafficDaily} range={trafficRange} pageBreakdown={pageBreakdown} clickBreakdown={clickBreakdown} sourceBreakdown={sourceBreakdown} detailTruncated={detailTruncated} ga4OutboundClicks={ga4OutboundClicks} ga4ClickCoverage={ga4ClickCoverage} preset={preset} fromDate={fromDate} toDate={toDate} onPresetChange={handlePresetChange} onFromDateChange={handleFromDateChange} onToDateChange={handleToDateChange} onReset={resetTraffic} loading={trafficLoading}/>}
  {d?.summary?.stats&&<><SummaryCards stats={d.summary.stats}/><div className="mb-4 rounded-2xl border bg-blue-50 p-4 text-sm text-blue-800">Reconciliation rule: report totals use the same real-order definition as Analytics and Dashboard. Test, cancelled, returned and refunded orders are excluded from sales and product totals. Test orders are counted separately.</div></>}
  <div><div className="mb-4 flex flex-wrap gap-3"><select value={type} onChange={e=>setType(e.target.value)} className="rounded-xl border bg-white px-3 py-2.5"><option value="orders">Orders</option><option value="items">Products / Sales</option><option value="products">Inventory</option></select><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search report…" className="min-w-[220px] flex-1 rounded-xl border bg-white px-3 py-2.5"/><button onClick={exportCsv} className="rounded-xl bg-gray-900 px-4 py-2.5 font-semibold text-white">Export CSV</button></div></div>
  <div className="overflow-x-auto rounded-2xl border bg-white"><table className="min-w-full text-sm"><thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr>{rows[0]&&Object.keys(rows[0]).slice(0,8).map(k=><th key={k} className="px-4 py-3">{k}</th>)}</tr></thead><tbody className="divide-y">{filtered.slice(0,500).map((r,i)=><tr key={r.id||i}>{Object.keys(rows[0]||{}).slice(0,8).map(k=><td key={k} className="max-w-[320px] truncate px-4 py-3">{typeof r[k]==='object'?JSON.stringify(r[k]):String(r[k]??'')}</td>)}</tr>)}</tbody></table>{!filtered.length&&<div className="p-10 text-center text-gray-500">No records.</div>}</div>
 </Shell>;
}
const permKeys=['view','create','update','delete'];
const roleModuleGroups=[
 ['Overview',[['dashboard','Dashboard']]],
 ['Sales & Customers',[['orders','Orders'],['abandoned_carts','Abandoned carts'],['customers','Customers'],['b2b_enquiries','B2B enquiries']]],
 ['Product Catalog',[['products','Products'],['import_export','Import / Export'],['images','Product images'],['categories','Categories & mappings'],['brands','Brands'],['collections','Collections'],['variants','Variants'],['inventory','Inventory'],['reviews','Reviews']]],
 ['Marketing',[['discounts','Discounts'],['campaigns','Campaigns'],['notifications','Notifications']]],
 ['Website Content',[['homepage','Homepage'],['banners','Banners'],['pages','Pages'],['navigation','Navigation'],['theme','Theme & Design Studio'],['seo','SEO'],['blog','Blog'],['footer','Footer']]],
 ['Fulfilment & Payments',[['shipping','Shipping'],['payments','Payments'],['automations','Automations']]],
 ['Reports & System',[['analytics','Analytics'],['reports','Reports'],['system_health','System health'],['audit_log','Activity log']]],
 ['Store Settings',[['settings','Store settings']]]
];
const makeRolePermissions=()=>({modules:Object.fromEntries(roleModuleGroups.flatMap(([,items])=>items).map(([key])=>[key,{view:key==='dashboard',create:false,update:false,delete:false}]))});
export function Phase6Roles(){
 const[d,setD]=useState({data:[],users:[]}),[form,setForm]=useState({name:'',description:'',permissions:makeRolePermissions()}),[invite,setInvite]=useState({display_name:'',email:''}),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[inviteBusy,setInviteBusy]=useState(false);
 const load=()=>api('roles').then(setD).catch(e=>setErr(e.message));
 useEffect(()=>{load()},[]);
 const updatePermission=(module,action,value)=>setForm(current=>{
  const next={...current.permissions.modules[module],[action]:value};
  if(action==='view'&&!value){next.create=false;next.update=false;next.delete=false;}
  return {...current,permissions:{modules:{...current.permissions.modules,[module]:next}}};
 });
 const add=async e=>{e.preventDefault();setBusy(true);setErr('');setMsg('');try{await api('roles',{method:'POST',body:JSON.stringify({resource:'roles',name:form.name,description:form.description,permissions:form.permissions})});setForm({name:'',description:'',permissions:makeRolePermissions()});setMsg('Role created. Assign it to an active staff member below.');await load()}catch(e){setErr(e.message)}finally{setBusy(false)}};
 const inviteStaff=async e=>{e.preventDefault();setInviteBusy(true);setErr('');setMsg('');try{const result=await api('staff-invite',{method:'POST',body:JSON.stringify({display_name:invite.display_name,email:invite.email})});setMsg(result.message||'Staff invitation sent.');setInvite({display_name:'',email:''});await load()}catch(e){setErr(e.message)}finally{setInviteBusy(false)}};
 const del=async id=>{if(!window.confirm('Delete this role? Staff assigned to it will lose admin access until another role is assigned.'))return;try{await api('roles',{method:'DELETE',body:JSON.stringify({resource:'roles',id})});setMsg('Role deleted.');await load()}catch(e){setErr(e.message)}};
 const assign=async(userId,roleId)=>{try{await api('role-assignment',{method:'POST',body:JSON.stringify({resource:'role-assignment',user_id:userId,role_id:roleId||null})});setMsg('Staff role assignment updated.');setErr('');await load()}catch(e){setErr(e.message)}};
 return <Shell title="Roles & Permissions" icon={Shield} onRefresh={load}><div className="space-y-5">
  {(err||msg)&&<div className={`rounded-xl p-4 text-sm ${err?'bg-red-50 text-red-700':'bg-green-50 text-green-700'}`}>{err||msg}</div>}
  <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">Permissions are enforced on the server for staff accounts. Administrators retain full access. Each role controls which admin sections staff can view and which actions they can perform.</div>
  <Panel title="Invite Staff Member"><p className="mb-3 text-sm text-gray-500">Send a secure sign-up invitation. The staff account will be linked to this company and can receive a website role below.</p><form onSubmit={inviteStaff} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><input required maxLength={120} value={invite.display_name} onChange={e=>setInvite({...invite,display_name:e.target.value})} placeholder="Staff name" className="rounded-xl border px-3 py-2.5"/><input required maxLength={254} type="email" value={invite.email} onChange={e=>setInvite({...invite,email:e.target.value})} placeholder="Staff email address" className="rounded-xl border px-3 py-2.5"/><button disabled={inviteBusy} className="rounded-xl bg-gray-900 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{inviteBusy?'Sending…':'Send Invitation'}</button></form><p className="mt-2 text-xs text-gray-500">Invitation delivery depends on the Supabase Auth email settings and allowed redirect URL.</p></Panel>
  <form onSubmit={add} className="space-y-4 rounded-2xl border bg-white p-5">
   <div className="flex flex-wrap gap-3"><input required maxLength={80} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Role name" className="rounded-xl border px-3 py-2.5"/><input maxLength={500} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Description" className="min-w-[240px] flex-1 rounded-xl border px-3 py-2.5"/></div>
   <div className="space-y-4">{roleModuleGroups.map(([group,items])=><div key={group}><h3 className="mb-2 font-semibold text-sm">{group}</h3><div className="overflow-x-auto rounded-xl border"><table className="min-w-full text-sm"><thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr><th className="px-3 py-2 text-left">Section</th>{permKeys.map(k=><th key={k} className="px-3 py-2 text-center capitalize">{k}</th>)}</tr></thead><tbody className="divide-y">{items.map(([module,label])=><tr key={module}><td className="px-3 py-2 font-medium">{label}</td>{permKeys.map(action=><td key={action} className="px-3 py-2 text-center"><input aria-label={label+' '+action} type="checkbox" checked={!!form.permissions.modules[module]?.[action]} disabled={(module==='dashboard'&&action==='view')||(action!=='view'&&!form.permissions.modules[module]?.view)} onChange={e=>updatePermission(module,action,e.target.checked)}/></td>)}</tr>)}</tbody></table></div></div>)}</div>
   <button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-gray-900 px-4 py-2.5 font-semibold text-white disabled:opacity-50"><Plus size={17}/>{busy?'Saving…':'Create Role'}</button>
  </form>
  <Panel title="Staff Role Assignments"><p className="mb-3 text-sm text-gray-500">Assign a permission role to an active staff account. Admin and Super Admin accounts are not changed here.</p><div className="overflow-x-auto"><table className="min-w-full text-sm"><thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr><th className="px-3 py-3">Staff member</th><th className="px-3 py-3">Account role</th><th className="px-3 py-3">Website admin role</th></tr></thead><tbody className="divide-y">{d.users.map(u=><tr key={u.id}><td className="px-3 py-3 font-medium">{u.display_name||'Staff member'}</td><td className="px-3 py-3 capitalize text-gray-500">{u.role}</td><td className="px-3 py-3"><select value={u.website_role_id||''} onChange={e=>assign(u.id,e.target.value)} className="min-w-[180px] rounded-lg border px-3 py-2"><option value="">No admin access</option>{d.data.filter(r=>r.permissions?.modules?.dashboard?.view===true).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></td></tr>)}{!d.users.length&&<tr><td colSpan="3" className="p-8 text-center text-gray-500">No active staff accounts found. Send an invitation above to get started.</td></tr>}</tbody></table></div></Panel>
  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{d.data.map(r=><div key={r.id} className="rounded-2xl border bg-white p-5"><div className="flex justify-between gap-3"><div><div className="font-semibold">{r.name}</div><p className="mt-1 text-sm text-gray-500">{r.description||'—'}</p></div>{!r.is_system&&<button type="button" onClick={()=>del(r.id)} className="text-red-600"><Trash2 size={17}/></button>}</div><div className="mt-4 text-xs text-gray-500">{Object.entries(r.permissions?.modules||{}).filter(([,p])=>p?.view===true).length} sections can be viewed</div><pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-gray-50 p-3 text-xs">{JSON.stringify(r.permissions,null,2)}</pre></div>)}</div>
 </div></Shell>
}
export function Phase6Automations(){
 const blank={name:'',trigger_type:'order_created',action_type:'create_notification',is_active:true,config:{channel:'email',subject:'',message:'',order_status:'confirmed'}};
 const orderTriggers=['order_created','order_confirmed','order_shipped','order_delivered'];
 const[d,setD]=useState([]),[form,setForm]=useState(blank),[editing,setEditing]=useState(null),[err,setErr]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const load=()=>api('automations').then(setD).catch(e=>setErr(e.message));
 useEffect(()=>{load()},[]);
 const set=(key,value)=>setForm(v=>({...v,[key]:value}));
 const open=(row=null)=>{setEditing(row?.id||null);setForm(row?{...blank,...row,config:{...blank.config,...(row.config||{}),message:row.config?.message??row.config?.body??''}}:{...blank,config:{...blank.config}});setErr('');setMsg('')};
 const save=async e=>{e.preventDefault();setBusy(true);setErr('');setMsg('');try{
  const config=form.action_type==='update_order'?{order_status:form.config.order_status}:{channel:form.config.channel,subject:form.config.subject,message:form.config.message};
  await api('automations',{method:editing?'PATCH':'POST',body:JSON.stringify({resource:'automations',...(editing?{id:editing}:{}),name:form.name,trigger_type:form.trigger_type,action_type:form.action_type,config,is_active:form.is_active})});
  setMsg(editing?'Automation updated.':'Automation created.');setEditing(null);setForm({...blank,config:{...blank.config}});await load();
 }catch(e){setErr(e.message)}finally{setBusy(false)}};
 const toggle=async row=>{try{await api('automations',{method:'PATCH',body:JSON.stringify({resource:'automations',id:row.id,is_active:!row.is_active})});await load()}catch(e){setErr(e.message)}};
 const del=async id=>{if(!confirm('Delete this automation?'))return;try{await api('automations',{method:'DELETE',body:JSON.stringify({resource:'automations',id})});setMsg('Automation deleted.');await load()}catch(e){setErr(e.message)}};
 return <Shell title="Automations" icon={Workflow} onRefresh={load}>
  {(err||msg)&&<div className={err?'rounded-xl bg-red-50 p-4 text-sm text-red-700':'rounded-xl bg-green-50 p-4 text-sm text-green-700'}>{err||msg}</div>}
  <form onSubmit={save} className="space-y-4 rounded-2xl border bg-white p-5">
   <div className="flex items-center justify-between"><h2 className="font-semibold">{editing?'Edit automation':'Create automation'}</h2>{editing&&<button type="button" onClick={()=>open()} className="text-sm text-gray-500">Cancel edit</button>}</div>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm font-medium">Automation name<input required maxLength={120} value={form.name} onChange={e=>set('name',e.target.value)} placeholder="Order confirmation email" className="mt-1.5 w-full rounded-xl border px-3 py-2.5"/></label>
    <label className="text-sm font-medium">Trigger<select value={form.trigger_type} onChange={e=>{const trigger=e.target.value;setForm(v=>({...v,trigger_type:trigger,action_type:orderTriggers.includes(trigger)?v.action_type:(v.action_type==='update_order'?'create_notification':v.action_type)}))}} className="mt-1.5 w-full rounded-xl border px-3 py-2.5">{['order_created','order_confirmed','order_shipped','order_delivered','low_stock','abandoned_cart'].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="text-sm font-medium">Action<select value={form.action_type} onChange={e=>set('action_type',e.target.value)} className="mt-1.5 w-full rounded-xl border px-3 py-2.5"><option value="create_notification">Send notification</option><option value="update_order" disabled={!orderTriggers.includes(form.trigger_type)}>Update order status (order triggers only)</option></select></label>
    <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" checked={!!form.is_active} onChange={e=>set('is_active',e.target.checked)}/>Active immediately</label>
   </div>
   {form.action_type==='create_notification'?<div className="grid gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-2">
    <label className="text-sm font-medium">Channel<select value={form.config.channel} onChange={e=>setForm(v=>({...v,config:{...v.config,channel:e.target.value}}))} className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2.5"><option value="email">Email (Resend)</option><option value="in_app">In-app log / queue</option></select></label>
    <label className="text-sm font-medium">Email subject<input maxLength={250} value={form.config.subject} onChange={e=>setForm(v=>({...v,config:{...v.config,subject:e.target.value}}))} placeholder="Your PinkBox order update" className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2.5"/></label>
    <label className="text-sm font-medium sm:col-span-2">Message<textarea rows={4} maxLength={5000} value={form.config.message} onChange={e=>setForm(v=>({...v,config:{...v.config,message:e.target.value}}))} placeholder={form.trigger_type==='low_stock'?'Low stock: {{product_title}} ({{product_sku}}) has {{stock_quantity}} left; threshold {{low_stock_threshold}}.':'Hello {{customer_name}}, your order {{order_number}} is now {{order_status}}.'} className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2.5"/></label>
    <p className="text-xs text-gray-500 sm:col-span-2">Email delivery requires a configured Resend API key. Order and abandoned-cart emails go to the customer; low-stock emails go to the store email. In-app currently records a notification log/queue entry.</p>
   </div>:<div className="rounded-xl bg-gray-50 p-4"><label className="block text-sm font-medium">Set order status to<select value={form.config.order_status} onChange={e=>setForm(v=>({...v,config:{...v.config,order_status:e.target.value}}))} className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2.5 sm:max-w-sm">{['pending','confirmed','processing','packed','shipped','delivered','cancelled','returned'].map(x=><option key={x}>{x}</option>)}</select></label><p className="mt-2 text-xs text-gray-500">Available only for order-related triggers. Avoid selecting a status that causes a repeated trigger loop.</p></div>}
   <button disabled={busy} className="rounded-xl bg-gray-900 px-5 py-2.5 font-semibold text-white disabled:opacity-50">{busy?'Saving…':editing?'Update automation':'Add automation'}</button>
  </form>
  <div className="space-y-3">{d.map(row=><div key={row.id} className="flex flex-col gap-3 rounded-2xl border bg-white p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="font-semibold">{row.name}</div><div className="mt-1 text-sm text-gray-500">When <b>{row.trigger_type}</b> → <b>{row.action_type==='update_order'?'update order':'send notification'}</b> · {row.is_active?'Active':'Paused'}</div></div><div className="flex flex-wrap gap-2"><button onClick={()=>open(row)} className="rounded-lg border px-3 py-2 text-sm">Edit</button><button onClick={()=>toggle(row)} className="rounded-lg border px-3 py-2 text-sm">{row.is_active?'Pause':'Activate'}</button><button onClick={()=>del(row.id)} className="rounded-lg border px-3 py-2 text-sm text-red-600">Delete</button></div></div>)}{!d.length&&<div className="rounded-2xl border bg-white p-8 text-center text-sm text-gray-500">No automations configured yet.</div>}</div>
 </Shell>
}
export function Phase6Health(){const[d,setD]=useState(null),[err,setErr]=useState('');const load=()=>api('health').then(setD).catch(e=>setErr(e.message));useEffect(load,[]);if(!d)return <div className="p-12 text-center text-gray-500">{err||'Loading system health…'}</div>;return <Shell title="System Health" icon={HeartPulse} onRefresh={load}>{err&&<div className="rounded-xl bg-red-50 p-4 text-red-700">{err}</div>}<div className="rounded-2xl border bg-white p-5"><div className="text-sm text-gray-500">Overall Status</div><div className="mt-1 text-2xl font-semibold">{d.status.toUpperCase()}</div></div><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{d.checks.map(c=><div key={c.table} className="rounded-2xl border bg-white p-5"><div className="font-semibold">{c.table}</div><div className="mt-2 text-sm">{c.ok?'OK':'Error'} · {c.count} rows</div></div>)}</div></Shell>}
