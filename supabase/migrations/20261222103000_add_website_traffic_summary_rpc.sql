-- Add an aggregate report that deduplicates the same visitor across the selected date range.
create or replace function public.get_website_traffic_summary(
 p_company_id uuid,
 p_start_date date,
 p_end_date date
)
returns table(page_views bigint,unique_visitors bigint,clicks bigint,link_clicks bigint,button_clicks bigint)
language sql stable security invoker set search_path=''
as $function$
 select
  count(*) filter(where event.event_type='page_view'),
  count(distinct event.visitor_id),
  count(*) filter(where event.event_type in ('link_click','button_click')),
  count(*) filter(where event.event_type='link_click'),
  count(*) filter(where event.event_type='button_click')
 from public.website_traffic_events event
 where event.company_id=p_company_id
  and p_start_date is not null and p_end_date is not null and p_end_date>=p_start_date
  and event.created_at >= (p_start_date::timestamp at time zone 'Asia/Kolkata')
  and event.created_at < ((p_end_date+1)::timestamp at time zone 'Asia/Kolkata');
$function$;
revoke all on function public.get_website_traffic_summary(uuid,date,date) from public,anon,authenticated;
grant execute on function public.get_website_traffic_summary(uuid,date,date) to service_role;
