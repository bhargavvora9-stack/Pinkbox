-- Enforce whole-unit stock movements at the database boundary.
-- This complements the Inventory UI and API validation without changing any UI.

CREATE OR REPLACE FUNCTION public.adjust_website_stock(
  p_company_id uuid,
  p_product_id uuid,
  p_change numeric,
  p_reason text,
  p_user_id uuid
)
RETURNS public.website_inventory_transactions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_product public.website_products;
  v_txn public.website_inventory_transactions;
BEGIN
  IF NOT public.has_website_admin_permission(p_company_id, auth.uid(), 'inventory', 'view')
     OR NOT public.has_website_admin_permission(p_company_id, auth.uid(), 'inventory', 'update') THEN
    RAISE EXCEPTION 'Access denied.' USING errcode='42501';
  END IF;

  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Invalid user.' USING errcode='42501';
  END IF;

  IF p_change IS NULL
     OR p_change::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_change = 0
     OR p_change <> trunc(p_change) THEN
    RAISE EXCEPTION 'Stock change must be a non-zero whole number.';
  END IF;

  SELECT *
    INTO v_product
    FROM public.website_products
   WHERE id = p_product_id
     AND company_id = p_company_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  IF NOT COALESCE(v_product.track_inventory, true) THEN
    RAISE EXCEPTION 'Inventory tracking is disabled for this product.';
  END IF;

  IF COALESCE(v_product.stock_quantity, 0) + p_change < 0 THEN
    RAISE EXCEPTION 'This would take stock below zero (currently %).', COALESCE(v_product.stock_quantity, 0);
  END IF;

  UPDATE public.website_products
     SET stock_quantity = COALESCE(v_product.stock_quantity, 0) + p_change,
         updated_at = now()
   WHERE id = p_product_id
     AND company_id = p_company_id;

  INSERT INTO public.website_inventory_transactions (
    company_id, product_id, change_quantity, quantity_before, quantity_after,
    reason, reference_type, created_by
  ) VALUES (
    p_company_id, p_product_id, p_change,
    COALESCE(v_product.stock_quantity, 0),
    COALESCE(v_product.stock_quantity, 0) + p_change,
    LEFT(COALESCE(p_reason, 'Manual adjustment'), 500),
    'manual',
    p_user_id
  )
  RETURNING * INTO v_txn;

  RETURN v_txn;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_website_stock(uuid,uuid,numeric,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_website_stock(uuid,uuid,numeric,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.adjust_website_variant_stock(
  p_company_id uuid,
  p_variant_id uuid,
  p_change numeric,
  p_reason text DEFAULT NULL::text,
  p_user_id uuid DEFAULT NULL::uuid
)
RETURNS public.website_inventory_transactions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_variant public.website_product_variants;
  v_track_inventory boolean;
  v_txn public.website_inventory_transactions;
  v_before numeric;
  v_after numeric;
BEGIN
  IF NOT public.has_website_admin_permission(p_company_id, auth.uid(), 'inventory', 'view')
     OR NOT public.has_website_admin_permission(p_company_id, auth.uid(), 'inventory', 'update') THEN
    RAISE EXCEPTION 'Access denied.' USING errcode='42501';
  END IF;

  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Invalid user.' USING errcode='42501';
  END IF;

  IF p_change IS NULL
     OR p_change::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_change = 0
     OR p_change <> trunc(p_change) THEN
    RAISE EXCEPTION 'Stock change must be a non-zero whole number.';
  END IF;

  SELECT p.track_inventory
    INTO v_track_inventory
    FROM public.website_products p
    JOIN public.website_product_variants v
      ON v.product_id = p.id
     AND v.company_id = p.company_id
   WHERE p.company_id = p_company_id
     AND v.id = p_variant_id
   FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product variant not found.';
  END IF;

  IF NOT COALESCE(v_track_inventory, true) THEN
    RAISE EXCEPTION 'Inventory tracking is disabled for this product.';
  END IF;

  SELECT *
    INTO v_variant
    FROM public.website_product_variants
   WHERE company_id = p_company_id
     AND id = p_variant_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product variant not found.';
  END IF;

  v_before := COALESCE(v_variant.stock_quantity, 0);
  v_after := v_before + p_change;

  IF v_after < 0 THEN
    RAISE EXCEPTION 'This would take variant stock below zero (currently %).', v_before;
  END IF;

  UPDATE public.website_product_variants
     SET stock_quantity = v_after,
         updated_at = now()
   WHERE company_id = p_company_id
     AND id = p_variant_id;

  INSERT INTO public.website_inventory_transactions (
    company_id, product_id, variant_id, change_quantity, quantity_before, quantity_after,
    reason, reference_type, created_by
  ) VALUES (
    p_company_id, v_variant.product_id, v_variant.id, p_change, v_before, v_after,
    LEFT(COALESCE(p_reason, 'Manual variant adjustment'), 500), 'manual', p_user_id
  )
  RETURNING * INTO v_txn;

  RETURN v_txn;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_website_variant_stock(uuid,uuid,numeric,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_website_variant_stock(uuid,uuid,numeric,text,uuid) TO authenticated;
