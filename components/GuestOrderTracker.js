'use client';

import { useState } from 'react';
import { CheckCircle2, Clock3, Package, Search, Truck } from 'lucide-react';

const moneyDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
};

const STEPS = [
  ['pending', 'Order placed', Clock3],
  ['confirmed', 'Confirmed', CheckCircle2],
  ['processing', 'Processing', Package],
  ['packed', 'Packed', Package],
  ['shipped', 'Shipped', Truck],
  ['delivered', 'Delivered', CheckCircle2],
];

export default function GuestOrderTracker() {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setOrder(null);
    try {
      const response = await fetch('/api/storefront/order-tracking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ order_number: orderNumber.trim().toUpperCase(), phone }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to find this order.');
      setOrder(data.order || null);
      if (!data.order) setError('Order details are not available right now.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to check this order right now.');
    } finally {
      setBusy(false);
    }
  }

  const currentStatus = String(order?.order_status || 'pending').toLowerCase();
  const activeIndex = STEPS.findIndex(([status]) => status === currentStatus);

  return (
    <section className="mx-auto mt-8 max-w-3xl">
      <div className="rounded-3xl border border-[#eadfd9] bg-white p-6 shadow-sm md:p-8">
        <div className="flex items-start gap-3">
          <span className="rounded-2xl bg-[#fff0f5] p-3 text-[#c36f83]"><Truck className="h-6 w-6" /></span>
          <div>
            <h1 className="text-2xl font-semibold text-[#5f4649] md:text-3xl">Track your order</h1>
            <p className="mt-2 text-sm leading-6 text-[#846f70]">Enter the order number and the mobile number used when placing the order. No account sign-in is required.</p>
          </div>
        </div>

        <form onSubmit={submit} className="mt-6 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-[#6a4b4e]">
            Order number
            <input required maxLength={40} autoComplete="off" value={orderNumber} onChange={(event) => setOrderNumber(event.target.value.toUpperCase())} placeholder="e.g. PB-ORDER-123" className="mt-1 w-full rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-3 font-normal outline-none focus:border-[#c36f83]" />
          </label>
          <label className="text-sm font-semibold text-[#6a4b4e]">
            Registered mobile number
            <input required type="tel" inputMode="numeric" autoComplete="tel" maxLength={15} value={phone} onChange={(event) => setPhone(event.target.value.replace(/[^0-9+\s-]/g, '').slice(0, 15))} placeholder="10-digit mobile number" className="mt-1 w-full rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-3 font-normal outline-none focus:border-[#c36f83]" />
          </label>
          <button type="submit" disabled={busy || !orderNumber.trim() || !phone.trim()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#d8899d] px-5 font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2">
            <Search className="h-4 w-4" /> {busy ? 'Checking order…' : 'Track order'}
          </button>
        </form>

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </div>

      {order && (
        <div className="mt-6 rounded-3xl border border-[#eadfd9] bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#a08488]">Order number</p>
              <h2 className="mt-1 text-2xl font-black text-[#5f4649]">{order.order_number}</h2>
              {order.created_at && <p className="mt-1 text-xs text-[#846f70]">Placed {moneyDate(order.created_at)}</p>}
            </div>
            <span className="rounded-full bg-[#fff0f5] px-3 py-1.5 text-sm font-bold capitalize text-[#c36f83]">{currentStatus.replaceAll('_', ' ')}</span>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-4">
              <p className="text-xs text-[#846f70]">Payment status</p>
              <p className="mt-1 font-bold capitalize text-[#5f4649]">{String(order.payment_status || 'pending').replaceAll('_', ' ')}</p>
            </div>
            <div className="rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-4">
              <p className="text-xs text-[#846f70]">Shipment status</p>
              <p className="mt-1 font-bold capitalize text-[#5f4649]">{order.shipment_status || 'Shipment update pending'}</p>
            </div>
            {order.courier_name && <div className="rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-4"><p className="text-xs text-[#846f70]">Courier partner</p><p className="mt-1 font-bold text-[#5f4649]">{order.courier_name}</p></div>}
            {order.awb_code && <div className="rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-4"><p className="text-xs text-[#846f70]">AWB / tracking number</p><p className="mt-1 break-all font-bold text-[#5f4649]">{order.awb_code}</p></div>}
            {order.estimated_delivery && <div className="rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-4 sm:col-span-2"><p className="text-xs text-[#846f70]">Estimated delivery</p><p className="mt-1 font-bold text-[#5f4649]">{moneyDate(order.estimated_delivery)}</p></div>}
          </div>

          <div className="mt-6 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {STEPS.map(([status, label, Icon], index) => {
              const reached = activeIndex >= 0 && index <= activeIndex;
              const occurred = (order.history || []).find((event) => String(event.status).toLowerCase() === status);
              return <div key={status} className={`rounded-xl p-3 ${reached ? 'bg-[#fff0f5] text-[#c36f83]' : 'bg-gray-50 text-gray-400'}`}>
                <Icon className="h-5 w-5" />
                <p className="mt-2 text-xs font-bold">{label}</p>
                {occurred?.created_at && <p className="mt-1 text-[10px]">{moneyDate(occurred.created_at)}</p>}
              </div>;
            })}
          </div>

          {order.tracking_url && <a href={order.tracking_url} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex rounded-full bg-[#d9295f] px-5 py-2.5 text-sm font-bold text-white">Track with courier</a>}
          <p className="mt-4 text-xs leading-5 text-[#846f70]">For privacy, this page shows order progress only. Your address and payment details are not displayed.</p>
        </div>
      )}
    </section>
  );
}
