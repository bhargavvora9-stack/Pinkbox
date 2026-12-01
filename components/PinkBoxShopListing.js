'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import ZipReferenceProductGrid from '@/components/ZipReferenceProductGrid';

export default function PinkBoxShopListing({ settings = {}, products = [] }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('best-sellers');
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((product) =>
      !q || [product.title, product.description, product.short_description, product.brand, product.sku]
        .some((value) => String(value || '').toLowerCase().includes(q))
    );
    const price = (product) => Number(product.price || 0);
    if (sort === 'price-asc') return [...list].sort((a, b) => price(a) - price(b));
    if (sort === 'price-desc') return [...list].sort((a, b) => price(b) - price(a));
    return list;
  }, [products, search, sort]);

  return (
    <div className="min-h-screen bg-background">
      <ZipReferenceHeader settings={settings} />
      <main className="container mx-auto px-4 py-12 md:py-16">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-primary uppercase">The PinkBox shop</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-semibold leading-tight text-foreground md:text-5xl">Everyday essentials, all in one place.</h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">Browse period care, baby essentials and bag designs in one place. Compare product photos, pack details and current prices before choosing what works for you.</p>
        <nav className="mt-6 flex flex-wrap gap-3" aria-label="Shop by category">
          <Link href="/collections/sanitary-pads" className="border-b border-primary/30 pb-1 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary">Shop sanitary pads</Link>
          <Link href="/collections/baby-diapers" className="border-b border-primary/30 pb-1 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary">Shop 7 Soft baby diapers</Link>
          <Link href="/collections/bags" className="border-b border-primary/30 pb-1 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary">Explore bags</Link>
        </nav>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search pads, diapers and bags…" aria-label="Search pads, diapers and bags" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground sm:max-w-xs" />
          <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground" aria-label="Sort products">
            <option value="best-sellers">Best Sellers</option><option value="featured">Featured first</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
          </select>
        </div>
        <div className="mt-10"><ZipReferenceProductGrid products={visible} /></div>
      </main>
      <ZipReferenceFooter settings={settings} />
    </div>
  );
}
