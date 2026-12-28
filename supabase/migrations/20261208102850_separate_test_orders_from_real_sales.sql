-- Restore the migration already recorded as applied in the PinkBox Supabase project.
-- Test orders remain visible in admin test-order counts, but are excluded from sales analytics.

alter table public.website_orders
  add column if not exists is_test boolean not null default false;

update public.website_orders
set is_test = false
where is_test is null;

alter table public.website_orders
  alter column is_test set default false;

alter table public.website_orders
  alter column is_test set not null;

create index if not exists website_orders_company_test_created_idx
  on public.website_orders (company_id, is_test, created_at desc);

create or replace function private.get_website_analytics_internal(p_company_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
begin
  if not (
    public.has_website_admin_permission(p_company_id, p_user_id, 'analytics', 'view')
    or public.has_website_admin_permission(p_company_id, p_user_id, 'reports', 'view')
  ) then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  with eligible as (
    select *
    from public.website_orders
    where company_id = p_company_id
      and is_test = false
      and lower(coalesce(order_status, '')) not in ('cancelled', 'returned', 'refunded')
  ),
  daily as (
    select
      to_char(date(created_at), 'YYYY-MM-DD') as date,
      coalesce(sum(total_amount), 0) as total
    from eligible
    where created_at >= now() - interval '90 days'
    group by date(created_at)
    order by date(created_at)
  ),
  top_products as (
    select
      oi.product_id,
      coalesce(max(oi.product_name), 'Unknown') as product_name,
      coalesce(sum(oi.quantity), 0) as quantity,
      coalesce(sum(oi.line_total), 0) as sales
    from public.website_order_items as oi
    join eligible as o on o.id = oi.order_id
    where oi.company_id = p_company_id
    group by oi.product_id
    order by coalesce(sum(oi.line_total), 0) desc
    limit 20
  ),
  order_status as (
    select coalesce(order_status, 'unknown') as status, count(*) as count
    from public.website_orders
    where company_id = p_company_id
      and is_test = false
    group by order_status
  ),
  payment_status as (
    select coalesce(payment_status, 'unknown') as status, count(*) as count
    from public.website_orders
    where company_id = p_company_id
      and is_test = false
    group by payment_status
  )
  select jsonb_build_object(
    'stats', jsonb_build_object(
      'grossOrderValue', coalesce((
        select sum(total_amount)
        from public.website_orders
        where company_id = p_company_id and is_test = false
      ), 0),
      'sales', coalesce((select sum(total_amount) from eligible), 0),
      'orders', (select count(*) from eligible),
      'totalOrders', (
        select count(*) from public.website_orders
        where company_id = p_company_id and is_test = false
      ),
      'testOrders', (
        select count(*) from public.website_orders
        where company_id = p_company_id and is_test = true
      ),
      'aov', case
        when (select count(*) from eligible) > 0
        then coalesce((select sum(total_amount) from eligible), 0)
          / (select count(*) from eligible)
        else 0
      end,
      'customers', (
        select count(*) from public.customers
        where company_id = p_company_id
      ),
      'products', (
        select count(*) from public.website_products
        where company_id = p_company_id
      ),
      'lowStock', (
        select count(*) from public.website_products
        where company_id = p_company_id
          and coalesce(stock_quantity, 0) <= coalesce(low_stock_threshold, 0)
          and coalesce(stock_quantity, 0) > 0
      ),
      'outOfStock', (
        select count(*) from public.website_products
        where company_id = p_company_id
          and coalesce(stock_quantity, 0) <= 0
      ),
      'paidSales', coalesce((
        select sum(total_amount) from eligible
        where lower(coalesce(payment_status, '')) in ('paid', 'captured', 'success')
      ), 0),
      'outstandingSales', coalesce((
        select sum(total_amount) from eligible
        where lower(coalesce(payment_status, '')) not in ('paid', 'captured', 'success')
      ), 0),
      'discounts', coalesce((select sum(discount_amount) from eligible), 0),
      'shipping', coalesce((select sum(shipping_amount) from eligible), 0),
      'tax', coalesce((select sum(tax_amount) from eligible), 0)
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', date, 'total', total) order by date)
      from daily
    ), '[]'::jsonb),
    'topProducts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_id', product_id,
        'product_name', product_name,
        'quantity', quantity,
        'sales', sales
      ) order by sales desc)
      from top_products
    ), '[]'::jsonb),
    'orderStatus', coalesce((
      select jsonb_object_agg(status, count) from order_status
    ), '{}'::jsonb),
    'paymentStatus', coalesce((
      select jsonb_object_agg(status, count) from payment_status
    ), '{}'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

create or replace function private.get_website_dashboard_stats_internal(p_company_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v jsonb;
begin
  if not public.has_website_admin_permission(p_company_id, p_user_id, 'dashboard', 'view') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'sales', coalesce((
      select sum(total_amount)
      from public.website_orders
      where company_id = p_company_id
        and is_test = false
        and lower(coalesce(order_status, '')) not in ('cancelled', 'returned')
    ), 0),
    'orders', (
      select count(*)
      from public.website_orders
      where company_id = p_company_id
        and is_test = false
        and lower(coalesce(order_status, '')) not in ('cancelled', 'returned')
    ),
    'testOrders', (
      select count(*)
      from public.website_orders
      where company_id = p_company_id and is_test = true
    ),
    'products', (
      select count(*) from public.website_products
      where company_id = p_company_id and is_active = true
    ),
    'customers', (
      select count(*) from public.customers
      where company_id = p_company_id
    )
  ) into v;

  return v;
end;
$function$;
