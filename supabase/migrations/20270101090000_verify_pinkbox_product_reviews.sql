-- Enforce one reviewed product per delivered PinkBox order.
-- verified_order_id and is_verified_purchase already exist in production.
create unique index if not exists website_product_reviews_one_per_verified_order_product
  on public.website_product_reviews (company_id, product_id, verified_order_id)
  where verified_order_id is not null;
