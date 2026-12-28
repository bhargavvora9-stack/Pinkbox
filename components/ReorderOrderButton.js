'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2, RotateCcw, ShoppingCart } from 'lucide-react';
import { toAnalyticsItems, trackFirstPartyCartAdd, trackGa4Event } from '@/lib/analytics';

function readCart() {
  try {
    const value = JSON.parse(localStorage.getItem('pinkbox_cart') || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export default function ReorderOrderButton({ orderId }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [cartReady, setCartReady] = useState(false);

  async function reorder() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setCartReady(false);
    try {
      const response = await fetch('/api/account/orders/' + encodeURIComponent(orderId) + '/reorder', {
        method: 'POST',
        cache: 'no-store',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Unable to prepare this order again.');

      const current = readCart();
      const cartById = new Map(current.map((item) => [String(item.id), item]));
      const addedForAnalytics = [];
      const warnings = Array.isArray(result.warnings) ? [...result.warnings] : [];

      for (const incoming of Array.isArray(result.items) ? result.items : []) {
        const existing = cartById.get(String(incoming.id));
        const oldQuantity = Math.max(0, Number(existing?.quantity || 0));
        const requested = Math.max(1, Number(incoming.quantity || 1));
        const desired = oldQuantity + requested;
        const limit = Number(incoming.quantity_limit || 0);
        const quantity = limit > 0 && !incoming.allow_backorder ? Math.min(desired, limit) : desired;
        const addedQuantity = Math.max(0, quantity - oldQuantity);

        if (addedQuantity > 0) {
          addedForAnalytics.push({ ...incoming, quantity: addedQuantity });
          cartById.set(String(incoming.id), { ...incoming, quantity });
        } else {
          warnings.push(incoming.title + ': your cart already contains the available stock.');
        }
      }

      if (!addedForAnalytics.length) {
        throw new Error(warnings[0] || 'Your cart already contains all available stock.');
      }

      const next = [...cartById.values()];
      localStorage.setItem('pinkbox_cart', JSON.stringify(next));
      window.dispatchEvent(new Event('pinkbox-cart-updated'));

      const value = addedForAnalytics.reduce(
        (total, item) => total + Number(item.price || 0) * Number(item.quantity || 0),
        0,
      );
      trackGa4Event('add_to_cart', {
        currency: 'INR',
        value,
        items: toAnalyticsItems(addedForAnalytics),
      });
      for (const item of addedForAnalytics) {
        trackFirstPartyCartAdd({
          title: item.title,
          sku: item.sku,
          slug: item.slug,
        });
      }

      setCartReady(true);
      setMessage(
        warnings.length
          ? 'Available products added. ' + warnings.length + ' item(s) need attention.'
          : 'Products added to your cart.',
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to prepare this order again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={reorder}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-full border border-[#d9295f] px-4 py-2 text-sm font-bold text-[#d9295f] transition hover:bg-[#fff0f5] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
        {busy ? 'Preparing…' : 'Buy again'}
      </button>
      {cartReady && (
        <Link
          href="/cart"
          className="inline-flex items-center gap-1 rounded-full bg-[#d9295f] px-4 py-2 text-sm font-bold text-white"
        >
          <ShoppingCart size={15} /> View cart
        </Link>
      )}
      {message && <p role="status" aria-live="polite" className="w-full text-xs text-gray-600">{message}</p>}
    </div>
  );
}
