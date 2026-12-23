create or replace function private.reject_bulk_enquiry_only_order_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if exists (
    select 1
    from public.website_products p
    where p.company_id = new.company_id
      and p.id = new.product_id
      and p.bulk_enquiry_only is true
  ) then
    raise exception 'This product is available for bulk enquiries only. Please submit a bulk enquiry.';
  end if;
  return new;
end;
$function$;

revoke all on function private.reject_bulk_enquiry_only_order_item() from public, anon, authenticated;

drop trigger if exists reject_bulk_enquiry_only_website_order_item
  on public.website_order_items;

create trigger reject_bulk_enquiry_only_website_order_item
before insert or update of product_id, company_id
on public.website_order_items
for each row
execute function private.reject_bulk_enquiry_only_order_item();
