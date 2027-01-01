'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import ZipReferenceProductGrid from '@/components/ZipReferenceProductGrid';

export default function PinkBoxShopListing({ settings = {}, products = [], initialSearch = '' }) {
  const [search, setSearch] = useState(initialSearch);
  useEffect(() => setSearch(initialSearch), [initialSearch]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((product) =>
      !q || [product.title, product.description, product.short_description, product.brand, product.sku]
        .some((value) => String(value || '').toLowerCase().includes(q))
    );
  }, [products, search]);

  return (
    <div className="min-h-screen bg-background">
      <ZipReferenceHeader settings={settings} />
      <main className="container mx-auto px-4 py-12 md:py-16">
        <p className="text-xs font-semibold tracking-widest text-primary uppercase">Shop</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-foreground md:text-5xl">Shop Sanitary Pads &amp; Baby Diapers Online</h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">Buy sanitary pads and 7 Soft baby diaper pants online at PinkBox. Compare available product details, sizes and current prices before ordering. Delivery across India.</p>
        <nav className="mt-6 flex flex-wrap gap-3" aria-label="Shop by category">
          <Link href="/collections/sanitary-pads" className="rounded-full border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-primary hover:text-primary">Shop sanitary pads</Link>
          <Link href="/collections/baby-diapers" className="rounded-full border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-primary hover:text-primary">Shop 7 Soft baby diapers</Link>
        </nav>
        <div className="mt-8">
          <input id="product-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search XXL, Diaper M, brand or pack count…" aria-label="Search pads and diapers" className="h-11 w-full rounded-xl border border-input bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground sm:max-w-md" />

        </div>
        <div className="mt-10"><ZipReferenceProductGrid products={visible} /></div>
      </main>
      <ZipReferenceFooter settings={settings} />
    </div>
  );
}
