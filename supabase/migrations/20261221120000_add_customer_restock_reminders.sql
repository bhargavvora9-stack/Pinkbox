-- Customer restock reminder subscriptions.
-- These are scheduled email reminders only: they do not place orders or charge customers.

create table if not exists public.website_customer_restock_reminders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_email text not null,
  product_id uuid not null references public.website_products(id) on delete cascade,
  quantity integer not null default 1 check (quantity between 1 and 100),
  interval_days integer not null check (interval_days in (30, 45, 60, 90)),
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  next_reminder_at timestamptz not null,
  last_sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint website_customer_restock_reminders_company_user_product_key
    unique (company_id, user_id, product_id)
);

create index if not exists website_customer_restock_reminders_due_idx
  on public.website_customer_restock_reminders (next_reminder_at)
  where status = 'active';

create index if not exists website_customer_restock_reminders_user_idx
  on public.website_customer_restock_reminders (company_id, user_id, created_at desc);

alter table public.website_customer_restock_reminders enable row level security;
revoke all on table public.website_customer_restock_reminders from public, anon, authenticated;
grant all on table public.website_customer_restock_reminders to service_role;

comment on table public.website_customer_restock_reminders
  is 'Customer opt-in restock reminder schedule. Reminders do not place recurring orders or collect payments.';
