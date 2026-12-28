-- Restored canonical schema migration from the live PinkBox database.
-- This version is already recorded as applied on the live Supabase project.
-- Restoring the SQL file makes fresh environments reproducible; it does not
-- require or perform a production data change.
create table if not exists public.website_customer_restock_reminders (
  id uuid not null default gen_random_uuid(),
  company_id uuid not null,
  user_id uuid not null,
  customer_email text not null,
  product_id uuid not null,
  quantity integer not null default 1,
  interval_days integer not null,
  status text not null default 'active',
  next_reminder_at timestamp with time zone not null,
  last_sent_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint website_customer_restock_reminders_pkey primary key (id),
  constraint website_customer_restock_reminders_company_id_fkey
    foreign key (company_id) references public.companies(id) on delete cascade,
  constraint website_customer_restock_reminders_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete cascade,
  constraint website_customer_restock_reminders_product_id_fkey
    foreign key (product_id) references public.website_products(id) on delete cascade,
  constraint website_customer_restock_reminders_company_user_product_key
    unique (company_id, user_id, product_id),
  constraint website_customer_restock_reminders_quantity_check
    check (quantity >= 1 and quantity <= 100),
  constraint website_customer_restock_reminders_interval_days_check
    check (interval_days = any (array[30, 45, 60, 90])),
  constraint website_customer_restock_reminders_status_check
    check (status = any (array['active'::text, 'paused'::text, 'cancelled'::text]))
);

create index if not exists website_customer_restock_reminders_due_idx
  on public.website_customer_restock_reminders using btree (next_reminder_at)
  where status = 'active';

create index if not exists website_customer_restock_reminders_user_idx
  on public.website_customer_restock_reminders using btree (company_id, user_id, created_at desc);

alter table public.website_customer_restock_reminders enable row level security;

-- Browser roles must not access this table directly. Server routes use the
-- service-role client after checking the signed-in user's identity and scope.
revoke all on table public.website_customer_restock_reminders from anon, authenticated;
grant all privileges on table public.website_customer_restock_reminders to service_role;
