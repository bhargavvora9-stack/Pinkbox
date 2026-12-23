/**
 * Keep public product listings consistent with retail inventory and wholesale enquiry rules.
 *
 * Retail products are listed only when stock/backorder rules allow checkout.
 * Products marked bulk_enquiry_only remain publicly discoverable, but the
 * purchase UI and checkout guard keep them out of retail orders.
 */
export function filterAvailableProducts(products = [], variants = [], { includeBulkEnquiryOnly = true } = {}) {
  const variantsByProductId = new Map();

  for (const variant of variants) {
    if (!variant?.product_id || variant.is_active === false) continue;
    const productVariants = variantsByProductId.get(variant.product_id) || [];
    productVariants.push(variant);
    variantsByProductId.set(variant.product_id, productVariants);
  }

  return products.filter((product) => {
    if (product?.is_active !== true || Number(product?.price || 0) <= 0) return false;
    if (product.bulk_enquiry_only === true) return includeBulkEnquiryOnly;

    // Match ProductPurchasePanel: untracked items and allowed backorders remain purchasable.
    if (product.track_inventory === false || product.allow_backorder === true) return true;

    const activeVariants = variantsByProductId.get(product.id) || [];
    if (activeVariants.length > 0) {
      return activeVariants.some((variant) => Number(variant.stock_quantity || 0) > 0);
    }

    return Number(product.stock_quantity || 0) > 0;
  });
}
