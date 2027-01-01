'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import Image from 'next/image';
import { toAnalyticsItems, trackGa4Event, trackPurchaseEvent } from '@/lib/analytics';
import { captureStorefrontAttribution, getStorefrontAttribution } from '@/lib/storefront-attribution';

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const readCart = () => {
  try {
    const value = JSON.parse(localStorage.getItem('pinkbox_cart') || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
};
const getSessionId = () => {
  try {
    const current = sessionStorage.getItem('pinkbox_session_id');
    if (current) return current;
    const id = typeof crypto?.randomUUID === 'function'
      ? crypto.randomUUID()
      : `pb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem('pinkbox_session_id', id);
    return id;
  } catch { return undefined; }
};

const blankForm = { name: '', phone: '', email: '', address: '', city: '', district: '', state: '', pincode: '', note: '', coupon_code: '' };

export default function CartPage() {
  const router=useRouter();
  const [items, setItems] = useState([]);
  const [buyNowMode, setBuyNowMode] = useState(false);
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [payment, setPayment] = useState('COD');
  const [quote, setQuote] = useState({ subtotal: 0, discount: 0, shipping: 0, total: 0, coupon: null });
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteReady, setQuoteReady] = useState(false);
  const [checkoutEngaged, setCheckoutEngaged] = useState(false);
  const checkoutStartedRef = useRef(false);

  const [form, setForm] = useState(blankForm);
  const [pincodeStatus, setPincodeStatus] = useState('');

  useEffect(() => {
    captureStorefrontAttribution();
    let initialItems = readCart();
    const isBuyNowCheckout = new URLSearchParams(window.location.search).get('buyNow') === '1';
    if (isBuyNowCheckout) {
      try {
        const buyNowItem = JSON.parse(sessionStorage.getItem('pinkbox_buy_now') || 'null');
        if (buyNowItem && typeof buyNowItem === 'object' && buyNowItem.id) {
          initialItems = [buyNowItem];
          setBuyNowMode(true);
          // Buy Now is an explicit checkout action, unlike merely opening the cart.
          setCheckoutEngaged(true);
        }
      } catch {}
    }
    setItems(initialItems);
    getSessionId();
    try {
      const savedForm = JSON.parse(sessionStorage.getItem('pinkbox_checkout_form') || 'null');
      if (savedForm && typeof savedForm === 'object') setForm({ ...blankForm, ...savedForm });
      const savedPayment = sessionStorage.getItem('pinkbox_payment_method');
      if (savedPayment === 'COD' || savedPayment === 'ONLINE') setPayment(savedPayment);
    } catch {}
    setHydrated(true);
    fetch('/api/storefront', { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw Error(j.error || 'Store unavailable');
        setStore(j.settings || null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!hydrated || buyNowMode) return;
    localStorage.setItem('pinkbox_cart', JSON.stringify(items));
    window.dispatchEvent(new Event('pinkbox-cart-updated'));
  }, [items, hydrated, buyNowMode]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem('pinkbox_checkout_form', JSON.stringify(form));
      sessionStorage.setItem('pinkbox_payment_method', payment);
    } catch {}
  }, [form, payment, hydrated]);

  useEffect(() => {
    const pin = String(form.pincode || '').replace(/\D/g, '');
    if (pin.length !== 6) {
      setPincodeStatus(pin.length ? 'Enter a valid 6-digit PIN code.' : '');
      return undefined;
    }
    const controller = new AbortController();
    setPincodeStatus('Finding your city, district and state…');
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/pincode/${pin}`, { cache: 'no-store', signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.valid) throw new Error(result.error || 'Invalid PIN code. Please check and try again.');
        setForm((current) => current.pincode.replace(/\D/g, '') === pin
          ? { ...current, city: result.city || current.city, district: result.district, state: result.state }
          : current);
        setPincodeStatus('Address location found.');
      } catch (err) {
        if (err.name !== 'AbortError') {
          setForm((current) => current.pincode.replace(/\D/g, '') === pin
            ? { ...current, city: '', district: '', state: '' }
            : current);
          setPincodeStatus(err.message || 'Unable to find this PIN code.');
        }
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [form.pincode]);

  const localSubtotal = useMemo(
    () => items.reduce((s, x) => s + Number(x.price || 0) * Number(x.quantity || 0), 0),
    [items]
  );



  const codAllowed = useMemo(() => {
    const base = Boolean(store?.cod_enabled);
    return items.every((x) => x.cod_override === true || x.cod_override === false ? x.cod_override : base);
  }, [items, store]);

  const onlineEnabled = useMemo(() => {
    if (store?.online_payment_forced_off) return false;
    const base = Boolean(store?.online_payment_enabled);
    return items.every((x) => x.online_payment_override === true || x.online_payment_override === false ? x.online_payment_override : base);
  }, [items, store]);

  useEffect(() => {
    if (!codAllowed && payment === 'COD' && onlineEnabled) setPayment('ONLINE');
    if (!onlineEnabled && payment === 'ONLINE' && codAllowed) setPayment('COD');
  }, [codAllowed, onlineEnabled, payment]);

  useEffect(() => {
    let cancelled = false;
    if (!items.length) {
      setQuote({ subtotal: 0, discount: 0, shipping: 0, total: 0, coupon: null });
      setQuoteReady(false);
      return undefined;
    }
    // Do not report checkout value until the server has resolved discounts/coupons.
    setQuoteReady(false);
    const timer = setTimeout(async () => {
      setQuoteLoading(true);
      try {
        const r = await fetch('/api/storefront/shipping', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subtotal: localSubtotal,
            state: form.state,
            pincode: form.pincode,
            coupon_code: form.coupon_code,
            items,
          }),
        });
        const j = await r.json();
        if (!r.ok) throw Error(j.error || 'Unable to calculate checkout.');
        if (!cancelled) {
          setQuote({
            subtotal: Number(j.subtotal || 0),
            discount: Number(j.discount || 0),
            shipping: Number(j.shipping || 0),
            total: Number(j.total || 0),
            coupon: j.coupon || null,
          });
          setQuoteReady(true);
          setError(j.coupon && !j.coupon.valid ? j.coupon.message : '');
        }
      } catch (e) {
        if (!cancelled) {
          setQuoteReady(false);
          setError(e.message);
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [items, localSubtotal, form.state, form.pincode, form.coupon_code]);

  useEffect(() => {
    if (!items.length || (!form.phone.trim() && !form.email.trim())) return undefined;
    const timer = setTimeout(() => {
      fetch('/api/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'abandoned_cart',
          session_id: getSessionId(),
          name: form.name,
          phone: form.phone,
          email: form.email,
          items,
          subtotal: quote.total || localSubtotal,
        }),
      }).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [items, form.name, form.phone, form.email, quote.total, localSubtotal]);

  const total = Number(quote.total || localSubtotal);
  const freeShippingThreshold = Number(store?.free_shipping_threshold || 0);
  const cartSubtotal = Number(quote.subtotal || localSubtotal);
  const shippingProgress = freeShippingThreshold > 0 ? Math.min(100, (cartSubtotal / freeShippingThreshold) * 100) : 100;
  const shippingMessage = freeShippingThreshold > 0
    ? (cartSubtotal >= freeShippingThreshold ? 'You unlocked free shipping on this order.' : money(freeShippingThreshold - cartSubtotal) + ' more to unlock free shipping.')
    : 'Free shipping is available on all orders.';
  const analyticsMerchandiseValue = Math.max(0, Number(quote.subtotal || localSubtotal) - Number(quote.discount || 0));

  // Fire once after the server has resolved the checkout quote. This keeps
  // GA4 value and coupon attribution aligned with the amount the shopper sees.
  useEffect(() => {
    if (!hydrated || !checkoutEngaged || !items.length || !quoteReady || quoteLoading || checkoutStartedRef.current) return;
    checkoutStartedRef.current = true;
    trackGa4Event('begin_checkout', {
      currency: 'INR',
      value: analyticsMerchandiseValue,
      ...(form.coupon_code ? { coupon: form.coupon_code } : {}),
      items: toAnalyticsItems(items),
    });
  }, [hydrated, checkoutEngaged, items, quoteReady, quoteLoading, analyticsMerchandiseValue, form.coupon_code]);

  const updateQty = (id, q) =>
    setItems((a) => a.map((x) => x.id === id ? { ...x, quantity: Math.max(1, Number(q) || 1) } : x));

  const onField = (e) => {
    if (['name', 'phone', 'email', 'address', 'pincode', 'city', 'district', 'state'].includes(e.target.name)) {
      setCheckoutEngaged(true);
    }
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  };

  async function loadRazorpay() {
    if (window.Razorpay) return true;
    await new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (existing) {
        existing.addEventListener('load', resolve, { once: true });
        existing.addEventListener('error', reject, { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.body.appendChild(s);
    });
    return Boolean(window.Razorpay);
  }

  async function cancelOnlineOrder(orderId, trackingToken) {
    const response = await fetch('/api/storefront/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel', order_id: orderId, tracking_token: trackingToken }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(result?.error || 'Unable to confirm payment status. Please check your order before retrying.');
    return result;
  }

  async function submit(e) {
    e.preventDefault();
    setCheckoutEngaged(true);
    setBusy(true);
    setError('');
    try {
      if (!items.length) throw Error('Your cart is empty.');
      if (!/^\d{6}$/.test(String(form.pincode || '').trim()) || !form.state || !form.district) {
        throw Error('Please enter a valid 6-digit PIN code so we can find your city, district and state.');
      }
      if (!form.name.trim() || !form.phone.trim() || !form.address.trim()) {
        throw Error('Name, phone and address are required.');
      }
      if (form.coupon_code && quote.coupon && !quote.coupon.valid) {
        throw Error(quote.coupon.message || 'Please remove or correct the coupon code.');
      }
      if (!['COD', 'ONLINE'].includes(payment)) throw Error('Please select a payment method.');

      // A valid order submission is checkout engagement even when saved details were restored.
      // The begin_checkout effect still waits for the server-resolved quote.
      setCheckoutEngaged(true);

      const orderRes = await fetch('/api/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, payment_method: payment, items, session_id: getSessionId(), attribution: getStorefrontAttribution() }),
      });
      const order = await orderRes.json();
      if (!orderRes.ok || !order?.order_id) throw Error(order?.error || 'Unable to place the order.');

      const trackingUrl = `/orders/${order.order_id}${order.tracking_token ? `?token=${encodeURIComponent(order.tracking_token)}` : ''}`;

      if (payment !== 'ONLINE') {
        trackPurchaseEvent(order, {
          currency: 'INR',
          value: analyticsMerchandiseValue,
          ...(form.coupon_code ? { coupon: form.coupon_code } : {}),
          shipping: Number(quote.shipping || 0),
          items: toAnalyticsItems(items),
        });
        if (!buyNowMode) localStorage.removeItem('pinkbox_cart');
        sessionStorage.removeItem('pinkbox_checkout_form');
        if (buyNowMode) sessionStorage.removeItem('pinkbox_buy_now');
        sessionStorage.removeItem('pinkbox_payment_method');
        setItems([]);
        router.push(trackingUrl);
        return;
      }

      try {
        if (!(await loadRazorpay())) throw Error('Online payment could not be loaded.');
      } catch (loadError) {
        await cancelOnlineOrder(order.order_id, order.tracking_token);
        throw Error(`${loadError.message} Please choose Cash on Delivery.`);
      }

      const pr = await fetch('/api/storefront/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', order_id: order.order_id, tracking_token: order.tracking_token }),
      });
      const pd = await pr.json();
      if (!pr.ok) throw Error(pd?.error || 'Unable to start online payment.');

      await new Promise((resolve, reject) => {
        const checkout = new window.Razorpay({
          key: pd.key_id,
          order_id: pd.razorpay_order_id,
          amount: pd.amount,
          currency: pd.currency,
          name: store?.website_name || 'PinkBox',
          description: `Order ${pd.order_number || ''}`,
          prefill: { name: form.name, email: form.email, contact: form.phone },
          handler: async (r) => {
            try {
              const vr = await fetch('/api/storefront/payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'verify',
                  order_id: order.order_id,
                  tracking_token: order.tracking_token,
                  razorpay_order_id: r.razorpay_order_id,
                  razorpay_payment_id: r.razorpay_payment_id,
                  razorpay_signature: r.razorpay_signature,
                }),
              });
              const v = await vr.json();
              if (!vr.ok || !v.ok) throw Error(v?.error || 'Payment verification failed.');
              resolve();
            } catch (err) {
              reject(err);
            }
          },
          modal: {
            ondismiss: async () => {
              try {
                const cancelResult = await cancelOnlineOrder(order.order_id, order.tracking_token);
                if (cancelResult?.cancelled) {
                  reject(Error('Payment window closed. The unpaid order was cancelled.'));
                  return;
                }
              } catch (cancelError) {
                console.warn('Payment status could not be confirmed on dismissal:', cancelError);
              }
              reject(Error('Payment was not completed. Opening your saved order so you can safely retry.'));
              router.push(trackingUrl);
            },
          },
          theme: { color: '#d8899d' },
        });
        checkout.open();
      });

      trackPurchaseEvent(order, {
        currency: 'INR',
        value: analyticsMerchandiseValue,
        ...(form.coupon_code ? { coupon: form.coupon_code } : {}),
        shipping: Number(quote.shipping || 0),
        items: toAnalyticsItems(items),
      });
      if (!buyNowMode) localStorage.removeItem('pinkbox_cart');
      sessionStorage.removeItem('pinkbox_checkout_form');
      if (buyNowMode) sessionStorage.removeItem('pinkbox_buy_now');
      sessionStorage.removeItem('pinkbox_payment_method');
      setItems([]);
      router.push(trackingUrl);
    } catch (err) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <main className="min-h-screen bg-[#fffaf7] p-8 text-[#6a4b4e]">Loading your cart…</main>;

  return (
    <main className="min-h-screen bg-[#fffaf7] px-5 py-10 text-[#6a4b4e]">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="font-semibold text-[#c36f83]">← PinkBox</Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-[#846f70] sm:inline">Secure checkout</span>
            <Link href="/account" className="text-sm font-semibold">Account</Link>
          </div>
        </div>

        <header className="mt-8">
          <p className="text-xs font-bold uppercase tracking-[.22em] text-[#c36f83]">Your selection</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight">Shopping cart</h1>
          <p className="mt-2 text-[#846f70]">Review your items, save your delivery details, and complete your PinkBox order.</p>
        </header>

        {error && <div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        {!items.length ? (
          <section className="mt-8 rounded-3xl border border-[#eadfd9] bg-white p-10 text-center">
            <h2 className="text-2xl font-semibold">Your cart is empty</h2>
            <p className="mt-2 text-[#846f70]">Add something beautiful for everyday use.</p>
            <Link href="/#new-arrivals" className="mt-5 inline-flex rounded-full bg-[#d8899d] px-5 py-3 font-semibold text-white">Continue shopping</Link>
          </section>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[1.15fr_.85fr]">
            <section className="space-y-4">
              {items.map((item) => (
                <article key={item.id} className="flex gap-4 rounded-3xl border border-[#eadfd9] bg-white p-4">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-[#f5eeea]">
                    {item.image_url ? <Image src={item.image_url} alt={item.title || ''} width={96} height={96} sizes="96px" className="h-full w-full object-contain" /> : <div className="grid h-full place-items-center font-serif text-xl text-[#b18489]">PB</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${item.slug}`} className="font-semibold hover:text-[#c36f83]">{item.title}</Link>
                    {item.personalization && <p className="mt-0.5 text-xs font-semibold text-[#9a3358]">Embroidered name: {item.personalization}</p>}
                    <p className="mt-1 text-sm text-[#846f70]">{money(item.price)}</p>
                    <div className="mt-3 flex items-center gap-3">
                      <input aria-label={`Quantity for ${item.title}`} type="number" min="1" value={item.quantity} onChange={(e) => updateQty(item.id, e.target.value)} className="w-20 rounded-xl border border-[#eadfd9] bg-[#fffaf7] px-3 py-2" />
                      <button type="button" onClick={() => setItems((a) => a.filter((x) => x.id !== item.id))} className="text-sm font-semibold text-[#b05d70]">Remove</button>
                    </div>
                  </div>
                  <strong className="text-sm">{money(Number(item.price || 0) * Number(item.quantity || 0))}</strong>
                </article>
              ))}

              <div className="rounded-3xl border border-[#eadfd9] bg-[#fff4f7] p-5 text-sm text-[#7d6769]">
                <div className="flex items-center justify-between gap-3"><b className="text-[#6a4b4e]">Free shipping</b><span className="font-semibold text-[#c36f83]">{shippingMessage}</span></div>
                {freeShippingThreshold > 0 && <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#f0d9df]"><div className="h-full rounded-full bg-[#d8899d]" style={{ width: shippingProgress + '%' }} /></div>}
                <p className="mt-2">{quoteLoading ? 'Updating delivery total…' : quote.shipping ? 'Shipping charge: ' + money(quote.shipping) : 'No shipping charge.'}</p>
              </div>
            </section>

            <form onSubmit={submit} className="rounded-3xl border border-[#eadfd9] bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl font-semibold">Checkout</h2>
                <span className="rounded-full bg-[#fff0f5] px-3 py-1 text-xs font-bold text-[#c36f83]">Guest checkout available</span>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {['name', 'phone', 'email', 'pincode', 'city', 'district', 'state'].map((name) => (
                  <input key={name} name={name} required={['name', 'phone'].includes(name)} value={form[name]} onChange={onField} placeholder={name[0].toUpperCase() + name.slice(1)} type={name === 'email' ? 'email' : name === 'phone' ? 'tel' : 'text'} className="rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-3" />
                ))}
                {pincodeStatus && <p className="sm:col-span-2 -mt-1 text-xs text-[#9a6875]" role="status">{pincodeStatus}</p>}
                <textarea name="address" required value={form.address} onChange={onField} placeholder="Full delivery address" rows="3" className="sm:col-span-2 rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-3" />
                <textarea name="note" value={form.note} onChange={onField} placeholder="Order note (optional)" rows="2" className="sm:col-span-2 rounded-xl border border-[#eadfd9] bg-[#fffaf7] p-3" />
                <div className="sm:col-span-2">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input name="coupon_code" value={form.coupon_code} onChange={(e) => setForm({ ...form, coupon_code: e.target.value.toUpperCase() })} placeholder="Coupon code (optional)" className="min-w-0 flex-1 rounded-xl border border-dashed border-[#d8899d] bg-[#fdeef1] p-3 font-semibold tracking-wide" />
                    <button type="button" onClick={() => { setCheckoutEngaged(true); setForm((current) => ({ ...current, coupon_code: 'WELCOME10' })); }} disabled={form.coupon_code === 'WELCOME10' && quote.coupon?.valid === true} className="rounded-xl border border-[#d8899d] bg-[#fff4f7] px-4 py-3 text-sm font-bold text-[#a84f69] transition-colors hover:bg-[#fde8ef] disabled:cursor-default disabled:opacity-70">
                      {form.coupon_code === 'WELCOME10' && quote.coupon?.valid === true ? 'WELCOME10 applied' : 'Apply WELCOME10'}
                    </button>
                  </div>
                  {quote.coupon && <p className={`mt-2 text-sm ${quote.coupon.valid ? 'text-green-700' : 'text-red-600'}`}>{quote.coupon.message}</p>}
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {codAllowed && <label className="flex gap-3 rounded-2xl border border-[#eadfd9] p-4"><input type="radio" name="payment" checked={payment === 'COD'} onChange={() => { setCheckoutEngaged(true); setPayment('COD'); }} /><span><b>Cash on Delivery</b><small className="block text-[#846f70]">Pay when your order arrives.</small></span></label>}
                {onlineEnabled && <label className="flex gap-3 rounded-2xl border border-[#eadfd9] p-4"><input type="radio" name="payment" checked={payment === 'ONLINE'} onChange={() => { setCheckoutEngaged(true); setPayment('ONLINE'); }} /><span><b>Online payment</b><small className="block text-[#846f70]">Secure checkout with Razorpay.</small></span></label>}
                {!codAllowed && !onlineEnabled && <p className="text-sm text-red-600">No payment method is available for the items in your cart. Please contact us.</p>}
                <div className="rounded-2xl border border-[#eadfd9] bg-[#fffaf7] p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#6a4b4e]">Available payment options</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {onlineEnabled && ['UPI', 'Cards'].map((method) => <span key={method} className="rounded-full border border-[#eadfd9] bg-white px-3 py-1.5 text-xs font-semibold text-[#6a4b4e]">{method}</span>)}
                    {codAllowed && <span className="rounded-full border border-[#eadfd9] bg-white px-3 py-1.5 text-xs font-semibold text-[#6a4b4e]">Cash on Delivery</span>}
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[#846f70]">Online payments are processed by Razorpay. Cash on Delivery is available for eligible orders.</p>
                </div>
              </div>

              <div className="mt-6 space-y-3 border-t border-[#eadfd9] pt-5 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><b>{money(quote.subtotal || localSubtotal)}</b></div>
                <div className="flex justify-between"><span>Discount</span><b>{quote.discount ? `- ${money(quote.discount)}` : '—'}</b></div>
                <div className="flex justify-between"><span>Shipping</span><b>{quoteLoading ? '…' : quote.shipping ? money(quote.shipping) : 'FREE'}</b></div>
                <div className="flex justify-between border-t border-[#eadfd9] pt-3 text-lg"><span>Total</span><b>{money(total)}</b></div>
              </div>

              <button disabled={busy || quoteLoading || (!codAllowed && !onlineEnabled)} className="mt-6 w-full rounded-2xl bg-[#d8899d] px-5 py-3 font-bold text-white disabled:opacity-60">
                {busy ? 'Processing…' : quoteLoading ? 'Updating total…' : payment === 'ONLINE' ? 'Place order & pay' : 'Place order'}
              </button>
              <p className="mt-3 text-center text-xs text-[#8b7778]">Your checkout details are saved on this device until the order is completed. Payment details are handled by the selected payment provider.</p>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
