-- Synchronize the legacy recovery boolean with the established status value.
-- The storefront will now maintain both values for future cart updates.
UPDATE public.website_abandoned_carts
SET recovered = (status = 'recovered'),
    updated_at = now()
WHERE company_id = 'd3286f1f-b2d1-4c09-8ee5-fe6c60134b3e'
  AND recovered IS DISTINCT FROM (status = 'recovered');
