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
  if (range) return `${range[1]}–${range[2]} kg`;
  const upTo = text.match(/\bup\s*to\s*(\d{1,2}(?:\.\d+)?)\s*kg\b/i);
  if (upTo) return `Up to ${upTo[1]} kg`;
  const plus = text.match(/\b(\d{1,2}(?:\.\d+)?)\s*kg\s*(?:and\s*above|plus|\+)\b/i);
  if (plus) return `${plus[1]} kg and above`;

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

const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

export default function ZipReferenceProductGrid({ products = [], collectionSlug = '' }) {
  const isDiaperCollection = collectionSlug === 'baby-diapers';
  const [size, setSize] = useState('all');
  const [pack, setPack] = useState('all');
  const [priceBand, setPriceBand] = useState('all');
  const [babyWeight, setBabyWeight] = useState('all');
  const [diaperType, setDiaperType] = useState('all');
  const [sort, setSort] = useState('best-sellers');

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

  const visible = useMemo(() => {
    const rows = products.filter((product) => {
      const price = Number(product.price || 0);
      const productSize = sizeOf(product);
      const productPack = packOf(product);
      const productWeight = weightRangeOf(product);
      const productType = diaperTypeOf(product);
      const matchesSize = size === 'all' || productSize === size;
      const matchesPack = pack === 'all' || String(productPack || '') === pack;
      const matchesPrice = priceBand === 'all'
        || (priceBand === 'under-100' && price < 100)
        || (priceBand === '100-299' && price >= 100 && price < 300)
        || (priceBand === '300-499' && price >= 300 && price < 500)
        || (priceBand === '500-plus' && price >= 500);
      const matchesWeight = babyWeight === 'all' || productWeight === babyWeight;
      const matchesType = diaperType === 'all' || productType === diaperType;
      return matchesSize && matchesPack && matchesPrice && matchesWeight && matchesType;
    });

    if (sort === 'price-low') rows.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    if (sort === 'price-high') rows.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    if (sort === 'featured') rows.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    return rows;
  }, [products, size, pack, priceBand, babyWeight, diaperType, sort]);

  const hasActiveFilters = size !== 'all' || pack !== 'all' || priceBand !== 'all'
    || babyWeight !== 'all' || diaperType !== 'all';

  const resetFilters = () => {
    setSize('all');
    setPack('all');
    setPriceBand('all');
    setBabyWeight('all');
    setDiaperType('all');
    setSort('best-sellers');
  };

  if (products.length === 0) return <div className="py-20 text-center"><h3 className="text-xl font-semibold text-foreground">No products found</h3><p className="mt-2 text-muted-foreground">Please check back soon.</p></div>;

  return (
    <div>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Price range
          <select value={priceBand} onChange={(event) => setPriceBand(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="all">All prices</option><option value="under-100">Under ₹100</option><option value="100-299">₹100–₹299</option><option value="300-499">₹300–₹499</option><option value="500-plus">₹500 and above</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
            <option value="best-sellers">Best Sellers</option><option value="featured">Featured first</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option>
          </select>
        </label>
      </div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">Showing {visible.length} of {products.length} products</p>
        {hasActiveFilters && <button type="button" onClick={resetFilters} className="text-xs font-semibold text-primary underline underline-offset-4">Clear filters</button>}
      </div>
      {visible.length ? <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{visible.map((product, index) => <ZipReferenceProductCard key={product.id} product={product} priority={index === 0} />)}</div> : <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No products match these filters. Try another size, pack or price range.</div>}
    </div>
  );
}
