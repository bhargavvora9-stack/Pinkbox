-- Require a real delivered PinkBox order before a product review can be labelled verified.
alter table public.website_product_reviews
  add column if not exists order_id uuid references public.website_orders(id) on delete set null,
  add column if not exists is_verified_purchase boolean not null default false;

-- One review per product per order. Existing reviews remain intact with a null order_id.
create unique index if not exists website_product_reviews_one_per_order_product
  on public.website_product_reviews (company_id, product_id, order_id)
  where order_id is not null;

create index if not exists website_product_reviews_order_id_idx
  on public.website_product_reviews (company_id, order_id)
  where order_id is not null;
