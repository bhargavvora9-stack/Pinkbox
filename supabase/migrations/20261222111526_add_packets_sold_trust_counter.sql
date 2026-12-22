create or replace function public.get_website_packets_sold(p_company_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(oi.quantity), 0)::bigint
  from public.website_orders as o
  join public.website_order_items as oi
    on oi.order_id = o.id
   and oi.company_id = o.company_id
  where o.company_id = p_company_id
    and coalesce(o.is_test, false) = false
    and (
      (
        upper(coalesce(o.payment_method, '')) = 'ONLINE'
        and lower(coalesce(o.payment_status, '')) = 'paid'
        and lower(coalesce(o.order_status, '')) in ('confirmed', 'processing', 'shipped', 'delivered')
      )
      or (
        upper(coalesce(o.payment_method, '')) = 'COD'
        and lower(coalesce(o.order_status, '')) = 'delivered'
      )
    );
$$;

revoke all on function public.get_website_packets_sold(uuid) from public;
revoke all on function public.get_website_packets_sold(uuid) from anon, authenticated;
grant execute on function public.get_website_packets_sold(uuid) to service_role;
