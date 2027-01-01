-- Reviews are submitted only through expiring one-time tokens tied to delivered orders.
alter table public.website_product_reviews
  add column if not exists verified_order_id uuid references public.website_orders(id) on delete set null;
alter table public.website_product_reviews
  add column if not exists is_verified_purchase boolean not null default false;

alter table public.website_product_reviews
  drop constraint if exists website_product_reviews_verified_order_requires_order;
alter table public.website_product_reviews
  add constraint website_product_reviews_verified_order_requires_order
  check (not is_verified_purchase or verified_order_id is not null);

alter table public.website_product_reviews
  drop constraint if exists website_product_reviews_approval_requires_verified_order;
alter table public.website_product_reviews
  add constraint website_product_reviews_approval_requires_verified_order
  check (not (is_approved or is_featured) or (is_verified_purchase and verified_order_id is not null));

create unique index if not exists website_product_reviews_one_verified_review_per_order_product
  on public.website_product_reviews (company_id, verified_order_id, product_id)
  where verified_order_id is not null;

create table if not exists public.website_order_review_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  order_id uuid not null references public.website_orders(id) on delete cascade,
  product_id uuid not null references public.website_products(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  sent_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint website_order_review_requests_one_per_order_product
    unique (company_id, order_id, product_id)
);

create index if not exists website_order_review_requests_pending_idx
  on public.website_order_review_requests (company_id, expires_at)
  where sent_at is not null and used_at is null;

alter table public.website_order_review_requests enable row level security;
revoke all on table public.website_order_review_requests from public, anon, authenticated;
grant all on table public.website_order_review_requests to service_role;

-- Admins may only change moderation flags on existing reviews.
drop policy if exists website_product_reviews_module_insert on public.website_product_reviews;
revoke insert, update on table public.website_product_reviews from public, anon, authenticated;
grant update (is_approved, is_featured) on public.website_product_reviews to authenticated;
