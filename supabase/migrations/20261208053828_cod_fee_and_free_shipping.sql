
ALTER TABLE public.website_settings
  ADD COLUMN IF NOT EXISTS cod_fee numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.website_orders
  ADD COLUMN IF NOT EXISTS cod_fee numeric(10,2) NOT NULL DEFAULT 0;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.website_settings'::regclass AND conname='website_settings_cod_fee_nonnegative') THEN
    ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_cod_fee_nonnegative CHECK (cod_fee >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.website_orders'::regclass AND conname='website_orders_cod_fee_nonnegative') THEN
    ALTER TABLE public.website_orders ADD CONSTRAINT website_orders_cod_fee_nonnegative CHECK (cod_fee >= 0);
  END IF;
END $$;
UPDATE public.website_settings
SET cod_fee=99, default_shipping_charge=0, free_shipping_threshold=0, updated_at=now()
WHERE company_id='d3286f1f-b2d1-4c09-8ee5-fe6c60134b3e' AND slug='pinkbox' AND status='active';
UPDATE public.website_shipping_rules
SET rate=0, updated_at=now()
WHERE company_id='d3286f1f-b2d1-4c09-8ee5-fe6c60134b3e' AND is_active=true;
UPDATE public.website_pages
SET content=jsonb_set(coalesce(content,'{}'::jsonb),'{html}',to_jsonb($html$<p><em>Last updated: December 2026</em></p>
<h2>Delivery areas</h2>
<p>We currently ship across India. Delivery availability and estimated delivery time may vary by pincode.</p>
<h2>Processing time</h2>
<p>Orders are typically processed and handed to our courier partner within 1–2 business days after order confirmation.</p>
<h2>Delivery time</h2>
<p>Standard delivery usually takes 3–7 business days depending on your location, after the order is shipped.</p>
<h2>Shipping charges</h2>
<p>Standard shipping is free on all orders. No shipping charge is added at checkout.</p>
<h2>Cash on Delivery (COD)</h2>
<p>Cash on Delivery is available for eligible products and delivery pincodes. A COD fee of ₹99 applies to COD orders and is shown separately at checkout. No COD fee applies to prepaid online payments.</p>
<h2>Packaging</h2>
<p>All orders are packed in plain, discreet packaging with no indication of contents on the outside.</p>
<h2>Order tracking</h2>
<p>You will receive order-status updates. For any delivery questions, please contact us with your order number.</p>$html$::text),true), updated_at=now()
WHERE company_id='d3286f1f-b2d1-4c09-8ee5-fe6c60134b3e' AND slug='shipping-policy' AND is_published=true;
CREATE OR REPLACE FUNCTION public.place_website_order(p_company_id uuid, p_name text, p_phone text, p_email text, p_address jsonb, p_items jsonb, p_payment_method text DEFAULT 'COD'::text, p_note text DEFAULT NULL::text, p_coupon_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order_id uuid;
  v_customer_id uuid;
  v_order_no text;
  v_subtotal numeric:=0;
  v_shipping numeric:=0;
  v_discount numeric:=0;
  v_cod_fee numeric:=0;
  v_total numeric:=0;
  v_item jsonb;
  v_product public.website_products%rowtype;
  v_variant public.website_product_variants%rowtype;
  v_variant_id uuid;
  v_qty numeric;
  v_line numeric;
  v_unit_price numeric;
  v_before numeric;
  v_after numeric;
  v_coupon public.website_discounts%rowtype;
  v_code text:=upper(trim(coalesce(p_coupon_code,'')));
  v_agg_qty numeric;
  v_selected text:=upper(trim(coalesce(p_payment_method,'COD')));
  v_personalization text;
begin
  if not exists(select 1 from public.website_settings where company_id=p_company_id and slug='pinkbox' and status='active') then raise exception 'Store is not configured.'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'At least one product is required.'; end if;
  if jsonb_array_length(p_items)>100 then raise exception 'Too many products in one order.'; end if;
  if v_selected not in ('COD','ONLINE') then raise exception 'Invalid payment method.'; end if;
  if length(trim(coalesce(p_name,'')))<2 or length(trim(coalesce(p_phone,'')))<7 or length(trim(coalesce(p_address->>'address','')))<5 then raise exception 'Valid name, phone and delivery address are required.'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text||'|'||trim(p_phone),0));

  -- Validate all products, variants, prices and aggregate stock before creating an order.
  for v_item in select value from jsonb_array_elements(p_items) loop
    if not (v_item ? 'product_id') then raise exception 'Product id is required.'; end if;
    if (v_item->>'product_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then raise exception 'Invalid product id.'; end if;
    begin v_qty:=(v_item->>'quantity')::numeric; exception when others then raise exception 'Invalid product quantity.'; end;
    if v_qty<=0 or v_qty>100 or v_qty<>trunc(v_qty) then raise exception 'Product quantity must be a whole number between 1 and 100.'; end if;

    select * into v_product from public.website_products
    where company_id=p_company_id and id=(v_item->>'product_id')::uuid and is_active=true
    for update;
    if not found then raise exception 'Product not found or inactive.'; end if;

    v_variant_id:=null;
    if nullif(v_item->>'variant_id','') is not null then
      if (v_item->>'variant_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then raise exception 'Invalid variant id.'; end if;
      v_variant_id:=(v_item->>'variant_id')::uuid;
      select * into v_variant from public.website_product_variants
      where company_id=p_company_id and id=v_variant_id and product_id=v_product.id and is_active=true
      for update;
      if not found then raise exception 'Selected product variant is unavailable.'; end if;
      v_unit_price:=case when coalesce(v_variant.price,0)>0 then v_variant.price else v_product.price end;
    else
      v_variant:=null;
      v_unit_price:=v_product.price;
    end if;

    if v_selected='COD' and coalesce(v_product.cod_override,(select coalesce(cod_enabled,true) from public.website_settings where company_id=p_company_id and slug='pinkbox'))=false then raise exception 'Cash on Delivery is not available for one or more products.'; end if;
    if v_selected='ONLINE' and coalesce(v_product.online_payment_override,(select coalesce(online_payment_enabled,false) from public.website_settings where company_id=p_company_id and slug='pinkbox'))=false then raise exception 'Online payment is not available for one or more products.'; end if;

    if coalesce(v_product.track_inventory,true) and not coalesce(v_product.allow_backorder,false) then
      if v_variant_id is not null then
        select coalesce(sum((x.value->>'quantity')::numeric),0) into v_agg_qty
        from jsonb_array_elements(p_items) x
        where x.value->>'variant_id'=v_variant_id::text;
        if coalesce(v_variant.stock_quantity,0)<coalesce(v_agg_qty,0) then raise exception 'Insufficient stock for variant %.',v_variant.title; end if;
      else
        select coalesce(sum((x.value->>'quantity')::numeric),0) into v_agg_qty
        from jsonb_array_elements(p_items) x
        where x.value->>'product_id'=v_product.id::text
          and nullif(x.value->>'variant_id','') is null;
        if coalesce(v_product.stock_quantity,0)<coalesce(v_agg_qty,0) then raise exception 'Insufficient stock for %.',v_product.title; end if;
      end if;
    end if;

    v_line:=round(coalesce(v_unit_price,0)*v_qty,2);
    v_subtotal:=v_subtotal+v_line;
  end loop;

  if v_code<>'' then
    select * into v_coupon from public.website_discounts
    where company_id=p_company_id and upper(code)=v_code and is_active=true
      and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>=now())
      and (usage_limit is null or coalesce(usage_count,0)<usage_limit)
    for update;
    if not found then raise exception 'Invalid or expired coupon code.'; end if;
    if coalesce(v_subtotal,0)<coalesce(v_coupon.minimum_order_amount,0) then raise exception 'Minimum order amount for this coupon is %.',v_coupon.minimum_order_amount; end if;
    if v_coupon.discount_type='percentage' then v_discount:=round(v_subtotal*coalesce(v_coupon.value,0)/100,2);
    else v_discount:=coalesce(v_coupon.value,0); end if;
    if v_coupon.maximum_discount_amount is not null then v_discount:=least(v_discount,v_coupon.maximum_discount_amount); end if;
    v_discount:=greatest(0,least(v_discount,v_subtotal));
    update public.website_discounts set usage_count=coalesce(usage_count,0)+1,updated_at=now() where id=v_coupon.id and company_id=p_company_id;
  end if;

  v_shipping:=public.calculate_website_shipping(p_company_id,v_subtotal,v_discount,p_address->>'state',p_address->>'pincode',p_items);
  v_cod_fee:=case when v_selected='COD' then coalesce((select cod_fee from public.website_settings where company_id=p_company_id and slug='pinkbox' and status='active'),0) else 0 end;
  v_total:=greatest(0,v_subtotal-v_discount)+v_shipping+v_cod_fee;

  select id into v_customer_id from public.customers where company_id=p_company_id and phone1=trim(p_phone) limit 1;
  if v_customer_id is null then
    insert into public.customers(company_id,client_name,phone1,email,address,pincode,city,state,created_at,updated_at)
    values(p_company_id,trim(p_name),trim(p_phone),nullif(trim(coalesce(p_email,'')),''),p_address->>'address',p_address->>'pincode',p_address->>'city',p_address->>'state',now(),now())
    returning id into v_customer_id;
  else
    update public.customers
    set client_name=coalesce(nullif(trim(p_name),''),client_name),
        email=coalesce(nullif(trim(coalesce(p_email,'')),''),email),
        address=coalesce(p_address->>'address',address),
        pincode=coalesce(p_address->>'pincode',pincode),
        city=coalesce(p_address->>'city',city),
        state=coalesce(p_address->>'state',state),
        updated_at=now()
    where id=v_customer_id and company_id=p_company_id;
  end if;

  v_order_no:='PB-'||to_char(clock_timestamp(),'YYMMDDHH24MISSMS');
  insert into public.website_orders(
    company_id,order_number,customer_id,customer_name,customer_phone,customer_email,
    shipping_address,billing_address,subtotal,discount_amount,shipping_amount,cod_fee,tax_amount,total_amount,
    payment_method,payment_status,order_status,notes,coupon_code,created_at,updated_at
  ) values(
    p_company_id,v_order_no,v_customer_id,trim(p_name),trim(p_phone),nullif(trim(coalesce(p_email,'')),''),
    p_address,p_address,v_subtotal,v_discount,v_shipping,v_cod_fee,0,v_total,
    v_selected,'pending','pending',nullif(trim(coalesce(p_note,'')),''),nullif(v_code,''),now(),now()
  ) returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty:=(v_item->>'quantity')::numeric;
    v_variant_id:=nullif(v_item->>'variant_id','')::uuid;
    v_personalization:=nullif(trim(coalesce(v_item->>'personalization','')),'');
    if v_personalization is not null and length(v_personalization)>60 then v_personalization:=left(v_personalization,60); end if;

    select * into v_product from public.website_products
    where company_id=p_company_id and id=(v_item->>'product_id')::uuid
    for update;

    if v_variant_id is not null then
      select * into v_variant from public.website_product_variants
      where company_id=p_company_id and id=v_variant_id and product_id=v_product.id and is_active=true
      for update;
      if not found then raise exception 'Selected product variant is unavailable.'; end if;
      v_unit_price:=case when coalesce(v_variant.price,0)>0 then v_variant.price else v_product.price end;
      insert into public.website_order_items(
        company_id,order_id,product_id,variant_id,variant_title,product_name,sku,
        quantity,unit_price,discount_amount,tax_amount,line_total,personalization_note
      ) values(
        p_company_id,v_order_id,v_product.id,v_variant.id,v_variant.title,
        v_product.title,coalesce(nullif(v_variant.sku,''),v_product.sku),
        v_qty,v_unit_price,0,0,round(coalesce(v_unit_price,0)*v_qty,2),
        case when v_product.requires_personalization then v_personalization else null end
      );
      if v_product.track_inventory then
        v_before:=coalesce(v_variant.stock_quantity,0);
        v_after:=greatest(v_before-v_qty,0);
        update public.website_product_variants set stock_quantity=v_after,updated_at=now()
        where company_id=p_company_id and id=v_variant.id and product_id=v_product.id;
        insert into public.website_inventory_transactions(
          company_id,product_id,variant_id,change_quantity,quantity_before,quantity_after,
          reason,reference_type,reference_id,created_at
        ) values(
          p_company_id,v_product.id,v_variant.id,-least(v_qty,v_before),v_before,v_after,
          'Website order '||v_order_no,'website_order',v_order_id,now()
        );
      end if;
    else
      v_unit_price:=v_product.price;
      insert into public.website_order_items(
        company_id,order_id,product_id,variant_id,variant_title,product_name,sku,
        quantity,unit_price,discount_amount,tax_amount,line_total,personalization_note
      ) values(
        p_company_id,v_order_id,v_product.id,null,null,v_product.title,v_product.sku,
        v_qty,v_unit_price,0,0,round(coalesce(v_unit_price,0)*v_qty,2),
        case when v_product.requires_personalization then v_personalization else null end
      );
      if v_product.track_inventory then
        v_before:=coalesce(v_product.stock_quantity,0);
        v_after:=greatest(v_before-v_qty,0);
        update public.website_products set stock_quantity=v_after,updated_at=now()
        where id=v_product.id and company_id=p_company_id;
        insert into public.website_inventory_transactions(
          company_id,product_id,variant_id,change_quantity,quantity_before,quantity_after,
          reason,reference_type,reference_id,created_at
        ) values(
          p_company_id,v_product.id,null,-least(v_qty,v_before),v_before,v_after,
          'Website order '||v_order_no,'website_order',v_order_id,now()
        );
      end if;
    end if;
  end loop;

  insert into public.website_order_status_history(company_id,order_id,status,note,created_at)
  values(p_company_id,v_order_id,'pending','Order placed from PinkBox website',now());

  return jsonb_build_object(
    'order_id',v_order_id,'order_number',v_order_no,'subtotal',v_subtotal,
    'discount_amount',v_discount,'shipping_amount',v_shipping,'cod_fee',v_cod_fee,
    'total_amount',v_total,'item_count',jsonb_array_length(p_items)
  );
end;
$function$

