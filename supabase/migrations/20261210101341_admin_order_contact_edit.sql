create or replace function private.update_website_order_contact_details_internal(
  p_company_id uuid,
  p_order_id uuid,
  p_payload jsonb,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_before public.website_orders;
  v_after public.website_orders;
  v_customer_name text;
  v_customer_phone text;
  v_customer_email text;
  v_shipping_address jsonb;
  v_address_line text;
  v_pincode text;
  v_old_snapshot jsonb;
  v_new_snapshot jsonb;
begin
  if p_actor_id is null or p_actor_id is distinct from auth.uid() then
    raise exception 'Invalid order contact details actor.' using errcode = '42501';
  end if;

  if not public.has_website_admin_permission(p_company_id, p_actor_id, 'orders', 'update') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  if p_payload is null
     or jsonb_typeof(p_payload) is distinct from 'object'
     or (p_payload - array['customer_name','customer_phone','customer_email','shipping_address']::text[]) <> '{}'::jsonb then
    raise exception 'Invalid order contact details payload.';
  end if;

  if not (p_payload ? 'customer_name')
     or not (p_payload ? 'customer_phone')
     or not (p_payload ? 'customer_email')
     or jsonb_typeof(p_payload->'shipping_address') is distinct from 'object' then
    raise exception 'Customer name, phone, email, and shipping address are required.';
  end if;

  if exists (
    select 1
    from jsonb_each(p_payload->'shipping_address') as item(key, value)
    where item.key not in ('name','phone','address','landmark','city','state','pincode')
       or jsonb_typeof(item.value) is distinct from 'string'
  ) then
    raise exception 'Invalid shipping address fields.';
  end if;

  v_customer_name := nullif(btrim(p_payload->>'customer_name'), '');
  v_customer_phone := nullif(btrim(p_payload->>'customer_phone'), '');
  v_customer_email := nullif(lower(btrim(p_payload->>'customer_email')), '');
  v_address_line := nullif(btrim(p_payload->'shipping_address'->>'address'), '');
  v_pincode := nullif(btrim(p_payload->'shipping_address'->>'pincode'), '');

  if v_customer_name is null then
    raise exception 'Customer name is required.';
  end if;

  if length(v_customer_name) > 180 then
    raise exception 'Customer name is too long.';
  end if;

  if v_customer_phone is not null
     and length(regexp_replace(v_customer_phone, '[^0-9]', '', 'g')) not between 7 and 15 then
    raise exception 'Enter a valid customer phone number.';
  end if;

  if v_customer_email is not null
     and v_customer_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid customer email address.';
  end if;

  if v_address_line is null then
    raise exception 'Delivery address is required.';
  end if;

  if v_pincode is not null
     and length(regexp_replace(v_pincode, '[^0-9]', '', 'g')) not between 3 and 10 then
    raise exception 'Enter a valid PIN code.';
  end if;

  select *
  into v_before
  from public.website_orders
  where company_id = p_company_id and id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  v_shipping_address :=
    coalesce(v_before.shipping_address, '{}'::jsonb)
    || (p_payload->'shipping_address')
    || jsonb_build_object('name', v_customer_name, 'phone', coalesce(v_customer_phone, ''));

  if v_before.customer_name is not distinct from v_customer_name
     and v_before.customer_phone is not distinct from v_customer_phone
     and v_before.customer_email is not distinct from v_customer_email
     and coalesce(v_before.shipping_address, '{}'::jsonb) is not distinct from v_shipping_address then
    return jsonb_build_object(
      'before', to_jsonb(v_before) - array['tracking_token','razorpay_signature','razorpay_order_id','razorpay_payment_id']::text[],
      'data', to_jsonb(v_before) - array['tracking_token','razorpay_signature','razorpay_order_id','razorpay_payment_id']::text[],
      'changed', false
    );
  end if;

  update public.website_orders
  set customer_name = v_customer_name,
      customer_phone = v_customer_phone,
      customer_email = v_customer_email,
      shipping_address = v_shipping_address,
      updated_at = now()
  where company_id = p_company_id and id = p_order_id
  returning * into v_after;

  v_old_snapshot := jsonb_build_object(
    'customer_name', v_before.customer_name,
    'customer_phone', v_before.customer_phone,
    'customer_email', v_before.customer_email,
    'shipping_address', v_before.shipping_address
  );

  v_new_snapshot := jsonb_build_object(
    'customer_name', v_after.customer_name,
    'customer_phone', v_after.customer_phone,
    'customer_email', v_after.customer_email,
    'shipping_address', v_after.shipping_address
  );

  insert into public.website_audit_logs(
    company_id, user_id, action, entity_type, entity_id, old_data, new_data
  ) values (
    p_company_id, p_actor_id, 'order.customer_details', 'website_order', p_order_id,
    v_old_snapshot, v_new_snapshot
  );

  return jsonb_build_object(
    'before', to_jsonb(v_before) - array['tracking_token','razorpay_signature','razorpay_order_id','razorpay_payment_id']::text[],
    'data', to_jsonb(v_after) - array['tracking_token','razorpay_signature','razorpay_order_id','razorpay_payment_id']::text[],
    'changed', true
  );
end;
$function$;

revoke all on function private.update_website_order_contact_details_internal(uuid,uuid,jsonb,uuid) from public, anon, service_role;
grant execute on function private.update_website_order_contact_details_internal(uuid,uuid,jsonb,uuid) to authenticated;

create or replace function public.update_website_order_contact_details(
  p_company_id uuid,
  p_order_id uuid,
  p_payload jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.update_website_order_contact_details_internal(
    p_company_id, p_order_id, p_payload, auth.uid()
  );
$function$;

revoke all on function public.update_website_order_contact_details(uuid,uuid,jsonb) from public, anon, service_role;
grant execute on function public.update_website_order_contact_details(uuid,uuid,jsonb) to authenticated;
