import {cookies} from 'next/headers';
import {createServerClient} from '@supabase/ssr';
import {createAdminClient} from '@/lib/supabase-admin';
import {notFound,redirect} from 'next/navigation';
import InvoiceDocument from '@/components/InvoiceDocument';

export const dynamic='force-dynamic';
export const revalidate=0;
const escapeLikePattern=value=>String(value||'').replaceAll('\\','\\\\').replaceAll('%','\\%').replaceAll('_','\\_');

export default async function CustomerInvoicePage({params,searchParams}){
 const {id}=await params;
 const query=await searchParams;
 const token=typeof query?.token==='string'?query.token.trim():'';
 const jar=await cookies();
 const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll(){return jar.getAll()},setAll(){}}});
 const {data:{user}}=await auth.auth.getUser();
 const db=createAdminClient();
 const {data:settings}=await db.from('website_settings').select('company_id,website_name,logo_url,phone,email,address,gstin,currency').eq('slug','pinkbox').eq('status','active').maybeSingle();
 if(!settings)return notFound();
 let order=null;
 if(user?.email){
  const r=await db.from('website_orders').select('id,company_id,order_number,customer_name,customer_phone,customer_email,shipping_address,billing_address,subtotal,discount_amount,shipping_amount,cod_fee,tax_amount,total_amount,payment_method,payment_status,created_at,notes').eq('id',id).eq('company_id',settings.company_id).ilike('customer_email',escapeLikePattern(user.email)).maybeSingle();
  order=r.data||null;
 }
 if(!order&&token){
  const r=await db.from('website_orders').select('id,company_id,order_number,customer_name,customer_phone,customer_email,shipping_address,billing_address,subtotal,discount_amount,shipping_amount,cod_fee,tax_amount,total_amount,payment_method,payment_status,created_at,notes').eq('id',id).eq('company_id',settings.company_id).eq('tracking_token',token).maybeSingle();
  order=r.data||null;
 }
 if(!order){
  if(!user?.email)redirect(`/account/login?next=/orders/${id}/invoice`);
  return notFound();
 }
 const {data:items}=await db.from('website_order_items').select('*').eq('company_id',settings.company_id).eq('order_id',order.id).order('id');
 return <main className="min-h-screen bg-gray-100 px-4 py-6 sm:px-6"><InvoiceDocument settings={settings} order={order} items={items||[]} backHref={`/orders/${order.id}`}/></main>;
}