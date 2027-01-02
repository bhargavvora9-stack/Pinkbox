// Product Performance snapshot supplied by PinkBox.
// Counts are the report's exact Pkt Sold values, matched to current active
// catalogue products by brand, product family, size and pack quantity.
// The two 24 Care report rows were explicitly confirmed for these current
// Active Anions cards despite the source report's different variant labels.
// Other unmatched or ambiguous report variants are intentionally not assigned.
const PRODUCT_PACKETS_SOLD_BY_SLUG = Object.freeze({
  "extra-sure-3x-xxl-40-pcs": 1078240,
  "extra-sure-3x-xxl-40-10-pcs": 92880,
  "extra-soft-3x-maxi-purple-xxl-40-pcs": 400560,
  "extra-soft-3x-maxi-pink-xxl-40-pcs": 178240,
  "extra-soft-2x-maxi-purple-xl-40-pcs": 71328,
  "7-soft-ultra-cottony-xxl-40-pcs": 337800,
  "7-soft-maxi-care-cottony-xxl-40-pcs": 131600,
  "7-soft-diaper-jumbo-pack-l-30-pcs": 30864,
  "7-soft-diaper-premium-pack-75-pcs-l": 22344,
  "7-soft-diaper-premium-pack-75-pcs-m": 19872,
  "7-soft-diaper-premium-pack-75-pcs-s": 14808,
  "7-soft-diaper-premium-pack-50-pcs-s": 7488,
  "7-soft-diaper-premium-pack-50-pcs-m": 992,
  "7-soft-diaper-premium-pack-50-pcs-l": 1792,
  "7-soft-diaper-jumbo-pack-xl-24-pcs": 5568,
  "7-soft-diaper-maha-jumbo-pack-l-62-pcs": 2848,
  "7-soft-diaper-maha-jumbo-pack-m-72-pcs": 2272,
  "7-soft-diaper-maha-jumbo-pack-xl-56-pcs": 2400,
  "7-soft-diaper-maha-jumbo-pack-s-78-pcs": 1920,
  "24-care-active-anions-xxxl-40-pcs": 2160,
  "24-care-active-anions-xxl-8-pcs": 1600,
});

export function getProductUnitsSold(slug) {
  const value = PRODUCT_PACKETS_SOLD_BY_SLUG[String(slug || "").trim()];
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
