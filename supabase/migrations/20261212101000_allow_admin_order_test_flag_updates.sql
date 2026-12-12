-- Allow authorised order managers to toggle the test-order flag only.
-- Keep all other order columns read-only through the authenticated Data API.
grant update (is_test, updated_at)
on table public.website_orders
to authenticated;

drop policy if exists website_orders_module_update_test_flag
on public.website_orders;

create policy website_orders_module_update_test_flag
on public.website_orders
for update
to authenticated
using (
  public.has_website_admin_permission(
    company_id,
    (select auth.uid()),
    'orders',
    'update'
  )
)
with check (
  public.has_website_admin_permission(
    company_id,
    (select auth.uid()),
    'orders',
    'update'
  )
);
