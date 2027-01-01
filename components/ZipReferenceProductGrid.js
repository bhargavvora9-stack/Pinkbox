'use client';

import { useMemo, useState } from 'react';
import ZipReferenceProductCard from '@/components/ZipReferenceProductCard';

function productText(product) {
  return [
    product.title,
    product.brand,
    product.sku,
    product.slug,
    product.description,
    product.short_description,
    ...(product.variants || []).flatMap((variant) => [variant.title, variant.sku, variant.description]),
  ].join(' ').replace(/<[^>]*>/g, ' ');
}

function sizeOf(product) {
  return productText(product).toUpperCase().match(/\b(XXXL|XXL|XL|L|M|S)\b/)?.[1] || '';
}

function packOf(product) {
  const text = productText(product);
  const unit = '(?:pcs?|pieces|pads?|diapers?|nappies|counts?)';
  const bonusPack = text.match(new RegExp('\\b(\\d{1,3})\\s*\\+\\s*(\\d{1,3})\\s*' + unit + '\\b', 'i'));
  if (bonusPack) return Number(bonusPack[1]) + Number(bonusPack[2]);
  const match = text.match(new RegExp('\\b(\\d{1,3})\\s*' + unit + '\\b', 'i'));
  return match ? Number(match[1]) : null;
}

function weightRangeOf(product) {
  const text = productText(product);
  const range = text.match(/\b(\d{1,2}(?:\.\d+)?)\s*(?:-|to)\s*(\d{1,2}(?:\.\d+)?)\s*kg\b/i);
  if (range) return range[1] + '–' + range[2] + ' kg';
  const upTo = text.match(/\bup\s*to\s*(\d{1,2}(?:\.\d+)?)\s*kg\b/i);
  if (upTo) return 'Up to ' + upTo[1] + ' kg';
  const plus = text.match(/\b(\d{1,2}(?:\.\d+)?)\s*kg\s*(?:and\s*above|plus|\+)\b/i);
  if (plus) return plus[1] + ' kg and above';

  // 7 Soft's published fit chart: S up to 7kg, M 5–11kg, L 8–14kg.
  // XL is intentionally omitted because the published chart does not list it.
  const brand = String(product.brand || '').trim().toLowerCase();
  if (brand === '7 soft' || text.toLowerCase().includes('7 soft')) {
    const size = sizeOf(product);
    return ({ S: 'Up to 7 kg', M: '5–11 kg', L: '8–14 kg' })[size] || '';
  }
  return '';
}

function diaperTypeOf(product) {
  const text = productText(product).toLowerCase();
  if (/\btape(?:d)?\s+(?:style\s+)?diapers?\b|\btaped\b/.test(text)) return 'tape';
  if (/\bpant(?:s)?\s+(?:style\s+)?diapers?\b|\bdiaper\s+pants?\b|\bpants?\s+diapers?\b/.test(text)) return 'pants';
  return '';
}

function padLengthOf(product) {
  const text = productText(product);
  const match = text.match(/\b(235|280|320)\s*mm\b/i);
  if (match) return match[1] + ' mm';

  const brand = String(product.brand || '').trim().toLowerCase();
  const size = sizeOf(product);

  // 7 Soft's manufacturer catalog: L = 235 mm, XL = 280 mm, XXL = 320 mm.
  if (brand === '7 soft') {
    if (size === 'L') return '235 mm';
    if (size === 'XL') return '280 mm';
    if (size === 'XXL') return '320 mm';
  }

  // MD Hygiene's 24 Care antibacterial 8-pad pack is listed as 280 mm.
  if (brand === '24 care' && packOf(product) === 8) return '280 mm';

  // MD Hygiene's Extra Sure 3X 40/40+10 jumbo pack is listed as 320 mm.
  if (brand === 'extra sure' && /\b3x\b/i.test(text) && packOf(product) >= 40) {
    return '320 mm';
  }

  // Do not infer lengths from size labels for other brands without confirmation.
  return '';
}

function absorbencyOf(product) {
  const text = productText(product);
  const range = text.match(/\b(\d{2,3})\s*(?:-|–|to)\s*(\d{2,3})\s*ml\b/i);
  if (range) return range[1] + '–' + range[2] + ' ml';
  const upTo = text.match(/\bup\s*to\s*(\d{2,3})\s*ml\b/i);
  if (upTo) return 'Up to ' + upTo[1] + ' ml';
  const value = text.match(/\b(\d{2,3})\s*ml\s*absorbency\b/i);
  if (value) return value[1] + ' ml';
  return '';
}

function sanitaryFeaturesOf(product) {
  const text = productText(product).toLowerCase();
  const features = [];
  if (/cottony|cotton[- ]fabric|cottony[- ]soft/.test(text)) features.push('Cottony feel');
  if (/dry[- ](?:net|cover)|dry cover/.test(text)) features.push('Dry cover / net');
  if (/ultra[- ]thin/.test(text)) features.push('Ultra-thin');
  if (/anion[- ]chip|active anions?/.test(text)) features.push('Active anion chip');
  if (/antibacterial/.test(text)) features.push('Antibacterial');
  if (/extra[- ]long wings|long wings/.test(text)) features.push('Extra-long wings');
  return features;
}

function usageOf(product) {
  const text = productText(product).toLowerCase();
  if (/overnight|over[- ]night|night[- ]time/.test(text)) return 'Overnight';
  if (/day[- ]and[- ]night|day and night/.test(text)) return 'Day & night';
  return '';
}

function isAvailable(product) {
  if (product.track_inventory === false || product.allow_backorder === true) return true;
  const variants = Array.isArray(product.variants) ? product.variants.filter((variant) => variant?.is_active !== false) : [];
  if (variants.length) return variants.some((variant) => variant.track_inventory === false || variant.allow_backorder === true || Number(variant.stock_quantity || 0) > 0);
  return Number(product.stock_quantity || 0) > 0;
}

const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const FEATURE_ORDER = ['Cottony feel', 'Dry cover / net', 'Ultra-thin', 'Active anion chip', 'Antibacterial', 'Extra-long wings'];
const USAGE_ORDER = ['Day & night', 'Overnight'];

export default function ZipReferenceProductGrid({
  products = [],
  collectionSlug = '',
  showPadLengthFilter = false,
}) {
  const normalizedCollectionSlug = String(collectionSlug || '').trim().toLowerCase();
  const collectionProductText = products.map(productText);
  const hasSanitaryProducts = collectionProductText.some((text) =>
    /\\b(?:sanitary|napkins?|menstrual)\\b/i.test(text)
  );
  const hasDiaperProducts = collectionProductText.some((text) =>
    /\\b(?:diapers?|nappies)\\b/i.test(text)
  );

  // Keep collection-specific controls reliable even when a listing is rendered
  // without its slug prop. Mixed /shop listings contain both product families,
  // so they intentionally do not activate either collection-only filter set.
  const isSanitaryCollection = showPadLengthFilter
    || normalizedCollectionSlug === 'sanitary-pads'
    || (products.length > 0 && hasSanitaryProducts && !hasDiaperProducts);
  const isDiaperCollection = normalizedCollectionSlug === 'baby-diapers'
    || (products.length > 0 && hasDiaperProducts && !hasSanitaryProducts);
  const [size, setSize] = useState('all');
  const [pack, setPack] = useState('all');
  const [priceBand, setPriceBand] = useState('all');
  const [babyWeight, setBabyWeight] = useState('all');
  const [diaperType, setDiaperType] = useState('all');
  const [brand, setBrand] = useState('all');
  const [padLength, setPadLength] = useState('all');
  const [absorbency, setAbsorbency] = useState('all');
  const [sanitaryFeature, setSanitaryFeature] = useState('all');
  const [usage, setUsage] = useState('all');
  const [availability, setAvailability] = useState('all');
  const [sort, setSort] = useState('best-sellers');
  const hasCompletedWebsiteOrders = products.some((product) => Number(product.website_order_count || 0) > 0);

  const sizes = useMemo(() => {
    const found = new Set(products.map(sizeOf).filter(Boolean));
    return SIZE_ORDER.filter((value) => found.has(value));
  }, [products]);

  const packs = useMemo(
    () => [...new Set(products.map(packOf).filter(Boolean))].sort((a, b) => a - b),
    [products],
  );

  const weightRanges = useMemo(() => {
    const found = new Set(products.map(weightRangeOf).filter(Boolean));
    const preferredOrder = ['Up to 7 kg', '5–11 kg', '8–14 kg'];
    return [
      ...preferredOrder.filter((value) => found.has(value)),
      ...[...found].filter((value) => !preferredOrder.includes(value)),
    ];
  }, [products]);

  const diaperTypes = useMemo(
    () => [...new Set(products.map(diaperTypeOf).filter(Boolean))].sort(),
    [products],
  );

  const brands = useMemo(
    () => [...new Set(products.map((product) => String(product.brand || '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [products],
  );

  // PinkBox stocks exactly these three sanitary-pad lengths.
  // Keep the filter visible even when a product has not yet been mapped;
  // product matching below still uses only verified length data.
  const padLengths = ['235 mm', '280 mm', '320 mm'];

  const priceBands = useMemo(() => {
    const definitions = [
      { value: 'under-100', label: 'Under ₹100', matches: (price) => price < 100 },
      { value: '100-299', label: '₹100–₹299', matches: (price) => price >= 100 && price < 300 },
      { value: '300-499', label: '₹300–₹499', matches: (price) => price >= 300 && price < 500 },
      { value: '500-plus', label: '₹500 and above', matches: (price) => price >= 500 },
    ];
    const sellableRetail = products.filter((product) => product.bulk_enquiry_only !== true && isAvailable(product));
    return definitions.filter((band) => sellableRetail.some((product) => band.matches(Number(product.price || 0))));
  }, [products]);

  const absorbencies = useMemo(
    () => [...new Set(products.map(absorbencyOf).filter(Boolean))],
    [products],
  );

  const sanitaryFeatures = useMemo(() => {
    const found = new Set(products.flatMap(sanitaryFeaturesOf));
    return FEATURE_ORDER.filter((value) => found.has(value));
  }, [products]);

  const usages = useMemo(() => {
    const found = new Set(products.map(usageOf).filter(Boolean));
    return USAGE_ORDER.filter((value) => found.has(value));
  }, [products]);

  const visible = useMemo(() => {
    const rows = products.filter((product) => {
      const price = Number(product.price || 0);
      const productSize = sizeOf(product);
      const productPack = packOf(product);
      const productWeight = weightRangeOf(product);
      const productType = diaperTypeOf(product);
      const productBrand = String(product.brand || '').trim();
      const productLength = padLengthOf(product);
      const productAbsorbency = absorbencyOf(product);
      const productFeatures = sanitaryFeaturesOf(product);
      const productUsage = usageOf(product);
      const matchesSize = size === 'all' || productSize === size;
      const matchesPack = pack === 'all' || String(productPack || '') === pack;
      const selectedPriceBand = priceBands.find((band) => band.value === priceBand);
      const matchesPrice = priceBand === 'all'
        || (product.bulk_enquiry_only !== true && isAvailable(product) && Boolean(selectedPriceBand?.matches(price)));
      const matchesWeight = babyWeight === 'all' || productWeight === babyWeight;
      const matchesType = diaperType === 'all' || productType === diaperType;
      const matchesBrand = brand === 'all' || productBrand === brand;
      const matchesLength = padLength === 'all' || productLength === padLength;
      const matchesAbsorbency = absorbency === 'all' || productAbsorbency === absorbency;
      const matchesFeature = sanitaryFeature === 'all' || productFeatures.includes(sanitaryFeature);
      const matchesUsage = usage === 'all' || productUsage === usage;
      const matchesAvailability = availability === 'all' || (availability === 'in-stock' && isAvailable(product));
      return matchesSize && matchesPack && matchesPrice && matchesWeight && matchesType
        && matchesBrand && matchesLength && matchesAbsorbency && matchesFeature && matchesUsage && matchesAvailability;
    });

    if (sort === 'price-low') rows.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    if (sort === 'price-high') rows.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    if (sort === 'featured') rows.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    if (sort === 'name') rows.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
    return rows;
  }, [products, size, pack, priceBand, priceBands, babyWeight, diaperType, brand, padLength, absorbency, sanitaryFeature, usage, availability, sort]);

  const hasActiveFilters = size !== 'all' || pack !== 'all' || priceBand !== 'all'
    || babyWeight !== 'all' || diaperType !== 'all' || brand !== 'all'
    || padLength !== 'all' || absorbency !== 'all' || sanitaryFeature !== 'all'
    || usage !== 'all' || availability !== 'all';

  const resetFilters = () => {
    setSize('all');
    setPack('all');
    setPriceBand('all');
    setBabyWeight('all');
    setDiaperType('all');
    setBrand('all');
    setPadLength('all');
    setAbsorbency('all');
    setSanitaryFeature('all');
    setUsage('all');
    setAvailability('all');
    setSort('best-sellers');
  };

  if (products.length === 0) return <div className="py-20 text-center"><h3 className="text-xl font-semibold text-foreground">No products found</h3><p className="mt-2 text-muted-foreground">Please check back soon.</p></div>;

  return (
    <div>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {sizes.length > 0 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {isDiaperCollection ? 'Diaper size' : 'Size'}
            <select value={size} onChange={(event) => setSize(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All sizes</option>
              {sizes.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {isDiaperCollection && weightRanges.length > 0 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Baby weight (as listed on product)
            <select value={babyWeight} onChange={(event) => setBabyWeight(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All weight ranges</option>
              {weightRanges.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {isDiaperCollection && diaperTypes.length > 1 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Diaper style
            <select value={diaperType} onChange={(event) => setDiaperType(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All styles</option>
              {diaperTypes.map((value) => <option key={value} value={value}>{value === 'pants' ? 'Pant style' : 'Tape style'}</option>)}
            </select>
          </label>
        )}
        {packs.length > 0 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Pack quantity
            <select value={pack} onChange={(event) => setPack(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All pack quantities</option>
              {packs.map((value) => <option key={value} value={String(value)}>{value} pieces</option>)}
            </select>
          </label>
        )}
        {isSanitaryCollection && brands.length > 1 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Brand
            <select value={brand} onChange={(event) => setBrand(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All brands</option>
              {brands.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {isSanitaryCollection && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Pad length
            <select value={padLength} onChange={(event) => setPadLength(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All listed lengths</option>
              {padLengths.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {isSanitaryCollection && absorbencies.length > 0 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Listed absorbency
            <select value={absorbency} onChange={(event) => setAbsorbency(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All listed absorbencies</option>
              {absorbencies.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {isSanitaryCollection && sanitaryFeatures.length > 0 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Product feature
            <select value={sanitaryFeature} onChange={(event) => setSanitaryFeature(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All features</option>
              {sanitaryFeatures.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {isSanitaryCollection && usages.length > 0 && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Usage listed on product
            <select value={usage} onChange={(event) => setUsage(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All listed usage types</option>
              {usages.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {isSanitaryCollection && (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Availability
            <select value={availability} onChange={(event) => setAvailability(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="all">All products</option>
              <option value="in-stock">In stock only</option>
            </select>
          </label>
        )}
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Price range
          <select value={priceBand} onChange={(event) => setPriceBand(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="all">All prices</option>{priceBands.map((band) => <option key={band.value} value={band.value}>{band.label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="best-sellers">{hasCompletedWebsiteOrders ? 'Best Sellers' : 'Default order'}</option><option value="featured">Featured first</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A to Z</option>
          </select>
        </label>
      </div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">Showing {visible.length} of {products.length} products</p>
        {hasActiveFilters && <button type="button" onClick={resetFilters} className="text-xs font-semibold text-primary underline underline-offset-4">Clear filters</button>}
      </div>
      {visible.length ? <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{visible.map((product, index) => <ZipReferenceProductCard key={product.id} product={product} priority={index === 0} itemUnit={isSanitaryCollection ? 'pad' : isDiaperCollection ? 'diaper' : 'piece'} />)}</div> : <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No products match these filters. Try another size, pack or price range.</div>}
    </div>
  );
}
