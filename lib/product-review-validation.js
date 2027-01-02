/**
 * A review is publishable on the public PinkBox storefront only after explicit
 * approval and order verification, with a valid 1–5 rating and customer name.
 * Keep homepage, product detail, shop cards and collection cards in sync.
 */
export function isPublishableVerifiedProductReview(review) {
  const rating = Number(review?.rating);
  return review?.is_approved === true
    && review?.is_verified_purchase === true
    && Boolean(String(review?.verified_order_id || '').trim())
    && Number.isFinite(rating)
    && rating >= 1
    && rating <= 5
    && Boolean(String(review?.customer_name || '').trim());
}

export function getVerifiedProductReviewStatsByProduct(reviews = []) {
  const statsByProduct = new Map();
  for (const review of reviews || []) {
    if (!isPublishableVerifiedProductReview(review) || !review?.product_id) continue;
    const current = statsByProduct.get(review.product_id) || { total: 0, count: 0 };
    current.total += Number(review.rating);
    current.count += 1;
    statsByProduct.set(review.product_id, current);
  }
  return statsByProduct;
}
