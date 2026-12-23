alter table public.website_products
  add column if not exists bulk_enquiry_only boolean not null default false;

comment on column public.website_products.bulk_enquiry_only is
  'When true, the product is publicly listed for bulk enquiries only and cannot be purchased through the retail cart/checkout.';

update public.website_products
set bulk_enquiry_only = true,
    updated_at = now()
where company_id = 'd3286f1f-b2d1-4c09-8ee5-fe6c60134b3e'
  and sku in ('MDH-015','MDH-016','MDH-017','MDH-018','MDH-019','MDH-020','MDH-021','MDH-022');
