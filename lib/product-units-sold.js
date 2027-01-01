// Product Performance snapshot supplied by PinkBox.
// The values are units/packs sold from the report's Unit Sold column.
// Only product rows matched to the current online catalogue by brand,
// product family, size, pack quantity and (where applicable) colour/length
// are included. Unmatched or ambiguous variants are intentionally omitted.
const PRODUCT_UNITS_SOLD_BY_SLUG = Object.freeze({
  "extra-sure-3x-xxl-40-pcs": 145920,
  "extra-sure-3x-xxl-40-10-pcs": 14320,
  "extra-soft-3x-maxi-purple-xxl-40-pcs": 59680,
  "extra-soft-3x-maxi-pink-xxl-40-pcs": 26400,
  "extra-soft-2x-maxi-purple-xl-40-pcs": 26688,
  "7-soft-ultra-cottony-xxl-40-pcs": 43320,
  "7-soft-maxi-care-cottony-xxl-40-pcs": 20000,
  "7-soft-diaper-jumbo-pack-l-30-pcs": 10992,
  "7-soft-diaper-premium-pack-75-pcs-l": 9312,
  "7-soft-diaper-premium-pack-75-pcs-m": 6288,
  "7-soft-diaper-premium-pack-75-pcs-s": 4368,
  "7-soft-diaper-premium-pack-50-pcs-s": 6560,
  "7-soft-diaper-premium-pack-50-pcs-m": 128,
  "7-soft-diaper-premium-pack-50-pcs-l": 32,
  "7-soft-diaper-jumbo-pack-xl-24-pcs": 1152,
  "7-soft-diaper-maha-jumbo-pack-l-62-pcs": 480,
  "7-soft-diaper-maha-jumbo-pack-m-72-pcs": 448,
  "7-soft-diaper-maha-jumbo-pack-xl-56-pcs": 384,
  "7-soft-diaper-maha-jumbo-pack-s-78-pcs": 352,
});

export function getProductUnitsSold(slug) {
  const value = PRODUCT_UNITS_SOLD_BY_SLUG[String(slug || "").trim()];
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
