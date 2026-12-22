-- Anonymous, minimal public storefront traffic analytics for PinkBox.
-- No customer PII, raw IP addresses, complete URLs or query strings are stored.
create table if not exists public.website_traffic_events (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 visitor_id uuid not null,
 session_id uuid not null,
 event_type text not null check (event_type in ('page_view','link_click','button_click')),
 page_path text not null check (length(page_path) between 1 and 300 and left(page_path,1)='/'),
 target_label text check (target_label is null or length(target_label)<=120),
 target_path text check (target_path is null or length(target_path)<=300),
 referrer_host text check (referrer_host is null or length(referrer_host)<=253),
 source text not null default 'direct' check (length(source)<=120),
 medium text not null default '(none)' check (length(medium)<=120),
 created_at timestamptz not null default now()
);
create index if not exists website_traffic_events_company_created_idx on public.website_traffic_events (company_id,created_at desc);
create index if not exists website_traffic_events_company_type_created_idx on public.website_traffic_events (company_id,event_type,created_at desc);
alter table public.website_traffic_events enable row level security;
revoke all on table public.website_traffic_events from public,anon,authenticated;
grant all on table public.website_traffic_events to service_role;

create or replace function public.get_website_traffic_daily(p_company_id uuid,p_start_date date,p_end_date date)
returns table(report_date date,page_views bigint,unique_visitors bigint,clicks bigint,link_clicks bigint,button_clicks bigint)
language sql stable security invoker set search_path=public
as $function$
 select
  (event.created_at at time zone 'Asia/Kolkata')::date,
  count(*) filter(where event.event_type='page_view'),
  count(distinct event.visitor_id),
  count(*) filter(where event.event_type in ('link_click','button_click')),
  count(*) filter(where event.event_type='link_click'),
  count(*) filter(where event.event_type='button_click')
 from public.website_traffic_events event
 where event.company_id=p_company_id
  and p_start_date is not null and p_end_date is not null and p_end_date>=p_start_date
  and event.created_at >= (p_start_date::timestamp at time zone 'Asia/Kolkata')
  and event.created_at < ((p_end_date+1)::timestamp at time zone 'Asia/Kolkata')
 group by 1 order by 1;
$function$;
revoke all on function public.get_website_traffic_daily(uuid,date,date) from public,anon,authenticated;
grant execute on function public.get_website_traffic_daily(uuid,date,date) to service_role;
