'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import { getOrCreatePinkboxIdentity, getPinkboxAttribution, toAnalyticsItems, trackGa4Event } from '@/lib/analytics';
import Image from 'next/image';
import { isValidIndianPhone } from '@/lib/indian-phone';

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const readCart = () => {
  try {
    const value = JSON.parse(localStorage.getItem('pinkbox_cart') || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
};
const getSessionId = () => getOrCreatePinkboxIdentity()?.sessionId;

const blankForm = { name: '', phone: '', email: '', address: '', city: '', state: '', pincode: '', note: '', coupon_code: '' };

export default function CartPage() {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [payment, setPayment] = useState('COD');
  const [quote, setQuote] = useState({ subtotal: 0, discount: 0, shipping: 0, cod_fee: 0, total: 0, coupon: null });
  const [quoteLoading, setQuoteLoading] = useState(false);

  const [form, setForm] = useState(blankForm);
  const checkoutStartedRef = useRef(false);
  const checkoutSubmitLockRef = useRef(false);

  useEffect(() => {
    setItems(readCart());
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
    if (!hydrated) return;
    localStorage.setItem('pinkbox_cart', JSON.stringify(items));
    window.dispatchEvent(new Event('pinkbox-cart-updated'));
  }, [items, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem('pinkbox_checkout_form', JSON.stringify(form));
      sessionStorage.setItem('pinkbox_payment_method', payment);
    } catch {}
  }, [form, payment, hydrated]);

  const localSubtotal = useMemo(
    () => items.reduce((s, x) => s + Number(x.price || 0) * Number(x.quantity || 0), 0),
    [items]
  );

  const checkoutEnabled = Boolean(store?.checkout_enabled);

  const codAllowed = useMemo(() => {
    const base = Boolean(store?.cod_enabled);
    return items.every((x) => x.cod_override === true || x.cod_override === false ? x.cod_override : base);
  }, [items, store]);

  const onlineEnabled = useMemo(() => {
    // Store-level readiness is the master switch; a product can disable online
    // payment, but it cannot bypass missing production/preview Razorpay setup.
    const base = Boolean(store?.online_payment_enabled);
    return base && items.every((x) => x.online_payment_override !== false);
  }, [items, store]);

  useEffect(() => {
    if (!codAllowed && payment === 'COD' && onlineEnabled) setPayment('ONLINE');
    if (!onlineEnabled && payment === 'ONLINE' && codAllowed) setPayment('COD');
  }, [codAllowed, onlineEnabled, payment]);

  useEffect(() => {
    let cancelled = false;
    if (!items.length) {
      setQuote({ subtotal: 0, discount: 0, shipping: 0, cod_fee: 0, total: 0, coupon: null });
      setQuoteLoading(false);
      return undefined;
    }
    // Disable checkout during the debounce window as well as while the quote API runs.
    setQuoteLoading(true);
    const timer = setTimeout(async () => {
      try {
        const r = await fetch('/api/storefront/shipping', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subtotal: localSubtotal,
            state: form.state,
            pincode: form.pincode,
            coupon_code: form.coupon_code,
            payment_method: payment,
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
            cod_fee: Number(j.cod_fee || 0),
            total: Number(j.total || 0),
            coupon: j.coupon || null,
          });
          setError(j.coupon && !j.coupon.valid ? j.coupon.message : '');
        }
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [items, localSubtotal, form.state, form.pincode, form.coupon_code, payment]);

  useEffect(() => {
    if (!items.length || (!form.phone.trim() && !form.email.trim())) return undefined;
    const timer = setTimeout(() => {
      fetch('/api/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'abandoned_cart',
          session_id: getSessionId(),
          attribution: getPinkboxAttribution(),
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

  const total = Number(quote.subtotal > 0 || quote.discount > 0 ? quote.total : localSubtotal);
  const freeShippingThreshold = Number(store?.free_shipping_threshold || 0);
  const cartSubtotal = Number(quote.subtotal || localSubtotal);
  const shippingProgress = freeShippingThreshold > 0 ? Math.min(100, (cartSubtotal / freeShippingThreshold) * 100) : 100;
  const shippingMessage = freeShippingThreshold > 0
    ? (cartSubtotal >= freeShippingThreshold ? 'You unlocked free shipping on this order.' : money(freeShippingThreshold - cartSubtotal) + ' more to unlock free shipping.')
    : 'Free shipping is available on all orders.';
  const analyticsMerchandiseValue = Math.max(0, Number(quote.subtotal || localSubtotal) - Number(quote.discount || 0));

  useEffect(() => {
    if (!hydrated || !items.length || (!codAllowed && !onlineEnabled) || checkoutStartedRef.current) return;
    checkoutStartedRef.current = true;
    trackGa4Event('begin_checkout', {
      currency: 'INR',
      value: analyticsMerchandiseValue,
      ...(form.coupon_code ? { coupon: form.coupon_code } : {}),
      items: toAnalyticsItems(items),
    });
  }, [hydrated, items, codAllowed, onlineEnabled, analyticsMerchandiseValue, form.coupon_code]);

  const updateQty = (id, q) =>
    setItems((a) => a.map((x) => {
      if (x.id !== id) return x;
      const requested = Math.max(1, Number(q) || 1);
      const limit = Number(x.quantity_limit || 0);
      return {
        ...x,
        quantity: limit > 0 && !x.allow_backorder ? Math.min(requested, limit) : requested,
      };
    }));

  const onField = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  async function loadRazorpay() {
    if (window.Razorpay) return true;
    await new Promise((resolve, reject) => {
      let settled = false;
      const timeout = window.setTimeout(() => {
        finish(new Error('Secure online payment took too long to load.'));
      }, 10000);
      const finish = (error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (error) reject(error);
        else if (window.Razorpay) resolve();
        else reject(new Error('Secure online payment could not be initialized.'));
      };
      const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (existing) {
        existing.addEventListener('load', () => finish(), { once: true });
        existing.addEventListener('error', () => finish(new Error('Secure online payment could not be loaded.')), { once: true });
        if (window.Razorpay) finish();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => finish();
      script.onerror = () => finish(new Error('Secure online payment could not be loaded.'));
      document.body.appendChild(script);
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
    if (checkoutSubmitLockRef.current) return;
    checkoutSubmitLockRef.current = true;
    setBusy(true);
    setError('');
    try {
      if (!items.length) throw Error('Your cart is empty.');
      if (!form.name.trim() || !form.phone.trim() || !form.address.trim()) {
        throw Error('Name, phone and address are required.');
      }
      if (!isValidIndianPhone(form.phone)) {
        throw Error('Enter a valid 10-digit Indian mobile number (or include +91).');
      }
      if (!/^[1-9][0-9]{5}$/.test(String(form.pincode || '').trim())) {
        throw Error('Enter a valid 6-digit PIN code.');
      }
      if (form.coupon_code && quote.coupon && !quote.coupon.valid) {
        throw Error(quote.coupon.message || 'Please remove or correct the coupon code.');
      }
      const selectedPayment = payment === 'COD' && !codAllowed && onlineEnabled
        ? 'ONLINE'
        : payment;
      if (!['COD', 'ONLINE'].includes(selectedPayment)) throw Error('Please select a payment method.');
      if (selectedPayment === 'COD' && !codAllowed) throw Error('Cash on Delivery is not available for these items.');
      if (selectedPayment === 'ONLINE' && !onlineEnabled) throw Error('Online payment is currently unavailable. Please refresh checkout.');

      const orderRes = await fetch('/api/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, payment_method: selectedPayment, items, session_id: getSessionId(), attribution: getPinkboxAttribution() }),
      });
      const order = await orderRes.json();
      if (!orderRes.ok || !order?.order_id) throw Error(order?.error || 'Unable to place the order.');

      // Use the database-calculated values for purchase analytics, not a possibly
      // stale browser quote. The checkout RPC is the source of truth for totals.
      const orderMerchandiseValue = Math.max(
        0,
        Number(order.subtotal ?? quote.subtotal ?? localSubtotal) -
          Number(order.discount_amount ?? quote.discount ?? 0)
      );
      const orderShippingValue = Number(order.shipping_amount ?? quote.shipping ?? 0);
      const orderCodFeeValue = Number(order.cod_fee ?? quote.cod_fee ?? 0);

      const trackingUrl = order.tracking_token
        ? `/order-confirmed?id=${encodeURIComponent(order.order_id)}&token=${encodeURIComponent(order.tracking_token)}`
        : `/orders/${order.order_id}`;

      if (selectedPayment !== 'ONLINE') {
        trackGa4Event('purchase', {
          transaction_id: String(order.order_number || order.order_id),
          currency: 'INR',
          value: orderMerchandiseValue,
          ...(form.coupon_code ? { coupon: form.coupon_code } : {}),
          shipping: orderShippingValue,
          cod_fee: orderCodFeeValue,
          items: toAnalyticsItems(items),
        });
        localStorage.removeItem('pinkbox_cart');
        sessionStorage.removeItem('pinkbox_checkout_form');
        sessionStorage.removeItem('pinkbox_payment_method');
        setItems([]);
        router.push(trackingUrl);
        return;
      }

      try {
        if (!(await loadRazorpay())) throw Error('Online payment could not be loaded.');
      } catch (loadError) {
        let cancellation;
        try {
          cancellation = await cancelOnlineOrder(order.order_id, order.tracking_token);
        } catch {
          throw Error(`${loadError.message} Payment status could not be confirmed. Please check your order status before retrying.`);
        }
        if (!cancellation?.cancelled) {
          throw Error(`${loadError.message} The unpaid order could not be confirmed as cancelled. Please check your order status before retrying.`);
        }
        throw Error(`${loadError.message} The unpaid order was cancelled. Please refresh checkout and try online payment again.`);
      }

      let pd = null;
      try {
        const pr = await fetch('/api/storefront/payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', order_id: order.order_id, tracking_token: order.tracking_token }),
        });
        pd = await pr.json().catch(() => null);
        if (
          !pr.ok ||
          !pd?.razorpay_order_id ||
          !pd?.key_id ||
          !Number.isSafeInteger(Number(pd.amount)) ||
          Number(pd.amount) < 100 ||
          pd.currency !== 'INR'
        ) {
          throw Error(pd?.error || 'Unable to start online payment.');
        }
      } catch (paymentSetupError) {
        // Do not leave an unpaid ONLINE order behind when payment setup fails.
        await cancelOnlineOrder(order.order_id, order.tracking_token);
        throw paymentSetupError;
      }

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
              window.location.assign(trackingUrl);
            },
          },
          theme: { color: 'var(--primary)' },
        });
        checkout.open();
      });

      trackGa4Event('purchase', {
        transaction_id: String(order.order_number || order.order_id),
        currency: 'INR',
        value: orderMerchandiseValue,
        ...(form.coupon_code ? { coupon: form.coupon_code } : {}),
        shipping: orderShippingValue,
        items: toAnalyticsItems(items),
      });
      localStorage.removeItem('pinkbox_cart');
      sessionStorage.removeItem('pinkbox_checkout_form');
      sessionStorage.removeItem('pinkbox_payment_method');
      setItems([]);
      router.push(trackingUrl);
    } catch (err) {
      setError(err.message || 'Something went wrong.');
    } finally {
      checkoutSubmitLockRef.current = false;
      setBusy(false);
    }
  }

  if (loading) return <main className="min-h-screen bg-background p-8 text-foreground">Loading your cart…</main>;

  return (
    <div className="min-h-screen bg-background">
      <ZipReferenceHeader />
      <main className="container mx-auto px-4 py-12 text-foreground md:py-16">
      <div className="mx-auto max-w-6xl">
        <header>
          <h1 className="font-display text-3xl font-semibold text-foreground md:text-5xl">Your cart</h1>
        </header>

        {error && <div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        {!items.length ? (
          <section className="mt-16 text-center">
            <h2 className="font-display text-2xl font-semibold text-foreground">Your cart is empty.</h2>
            <p className="mt-2 text-muted-foreground">Add something beautiful for everyday use.</p>
            <Link href="/shop" className="mt-5 inline-flex rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground">Continue shopping</Link>
          </section>
        ) : (
          <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_360px]">
            <section className="overflow-hidden rounded-lg border border-border bg-card">
              {items.map((item) => (
                <article key={item.id} className="flex gap-4 border-b border-border p-4 last:border-b-0">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-md bg-muted">
                    {item.image_url ? <Image src={item.image_url} alt={item.title || ''} width={96} height={96} unoptimized className="h-full w-full object-contain p-1" /> : <div className="grid h-full place-items-center font-serif text-xl text-primary">PB</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${item.slug}`} className="font-semibold hover:text-primary">{item.title}</Link>
                    {item.personalization && <p className="mt-0.5 text-xs font-semibold text-primary">Embroidered name: {item.personalization}</p>}
                    <p className="mt-1 text-sm text-muted-foreground">{money(item.price)}</p>
                    <div className="mt-3 flex items-center gap-3">
                      <div className="inline-flex h-9 items-center rounded-xl border border-border bg-background">
                        <button type="button" aria-label={`Decrease quantity for ${item.title}`} onClick={() => updateQty(item.id, Number(item.quantity || 1) - 1)} disabled={Number(item.quantity || 1) <= 1} className="h-full w-9 text-lg font-semibold disabled:opacity-40">−</button>
                        <span className="min-w-9 text-center text-sm font-semibold" aria-live="polite">{item.quantity}</span>
                        <button type="button" aria-label={`Increase quantity for ${item.title}`} onClick={() => updateQty(item.id, Number(item.quantity || 1) + 1)} disabled={Number(item.quantity_limit || 0) > 0 && !item.allow_backorder && Number(item.quantity || 1) >= Number(item.quantity_limit)} className="h-full w-9 text-lg font-semibold disabled:opacity-40">+</button>
                      </div>
                      <button type="button" onClick={() => setItems((a) => a.filter((x) => x.id !== item.id))} className="text-sm font-semibold text-[var(--primary)]">Remove</button>
                    </div>
                  </div>
                  <strong className="text-sm">{money(Number(item.price || 0) * Number(item.quantity || 0))}</strong>
                </article>
              ))}

              <div className="mt-4 rounded-lg bg-secondary/40 p-5 text-sm text-[var(--muted-foreground)]">
                <div className="flex items-center justify-between gap-3"><b className="text-foreground">Free shipping</b><span className="font-semibold text-primary">{shippingMessage}</span></div>
                {freeShippingThreshold > 0 && <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--border)]"><div className="h-full rounded-full bg-primary" style={{ width: shippingProgress + '%' }} /></div>}
                <p className="mt-2">{quoteLoading ? 'Updating delivery total…' : quote.shipping ? 'Shipping charge: ' + money(quote.shipping) : 'No shipping charge.'}</p>
              </div>
            </section>

            <form onSubmit={submit} className="h-fit rounded-lg border border-border bg-secondary/40 p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-foreground">Checkout details</h2>
                <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-primary">Guest checkout available</span>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {['name', 'phone', 'email', 'pincode', 'city', 'state'].map((name) => (
                  <input
                    key={name}
                    name={name}
                    required={['name', 'phone', 'pincode'].includes(name)}
                    value={form[name]}
                    onChange={onField}
                    placeholder={name[0].toUpperCase() + name.slice(1)}
                    type={name === 'email' ? 'email' : name === 'phone' ? 'tel' : 'text'}
                    autoComplete={{ name: 'name', phone: 'tel', email: 'email', pincode: 'postal-code', city: 'address-level2', state: 'address-level1' }[name]}
                    inputMode={name === 'phone' ? 'tel' : name === 'pincode' ? 'numeric' : undefined}
                    maxLength={name === 'pincode' ? 6 : name === 'phone' ? 16 : undefined}
                    pattern={name === 'pincode' ? '[1-9][0-9]{5}' : undefined}
                    title={name === 'pincode' ? 'Enter a valid 6-digit PIN code.' : name === 'phone' ? 'Enter a valid 10-digit Indian mobile number, optionally with +91.' : undefined}
                    className="rounded-xl border border-border bg-background p-3"
                  />
                ))}
                <textarea name="address" required value={form.address} onChange={onField} placeholder="Full delivery address" autoComplete="street-address" rows="3" className="sm:col-span-2 rounded-xl border border-border bg-background p-3" />
                <textarea name="note" value={form.note} onChange={onField} placeholder="Order note (optional)" rows="2" className="sm:col-span-2 rounded-xl border border-border bg-background p-3" />
                <div className="sm:col-span-2">
                  <input name="coupon_code" value={form.coupon_code} onChange={(e) => setForm({ ...form, coupon_code: e.target.value.toUpperCase() })} placeholder="Coupon code (optional)" className="w-full rounded-xl border border-dashed border-primary bg-secondary p-3 font-semibold tracking-wide" />
                  {quote.coupon && <p className={`mt-2 text-sm ${quote.coupon.valid ? 'text-green-700' : 'text-red-600'}`}>{quote.coupon.message}</p>}
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {codAllowed && <label className="flex gap-3 rounded-2xl border border-border p-4"><input type="radio" name="payment" checked={payment === 'COD'} onChange={() => setPayment('COD')} /><span><b>Cash on Delivery</b><small className="block text-muted-foreground">Pay when your order arrives. COD fee: {money(store?.cod_fee ?? 99)}. Shipping is free.</small></span></label>}
                {onlineEnabled && <label className="flex gap-3 rounded-2xl border border-border p-4"><input type="radio" name="payment" checked={payment === 'ONLINE'} onChange={() => setPayment('ONLINE')} /><span><b>Online payment</b><small className="block text-muted-foreground">Secure checkout with Razorpay.</small></span></label>}
                {!codAllowed && !onlineEnabled && <p className="text-sm text-red-600">No payment method is available for the items in your cart. Please contact us.</p>}
              </div>

              <div className="mt-6 space-y-3 border-t border-border pt-5 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><b>{money(quote.subtotal || localSubtotal)}</b></div>
                <div className="flex justify-between"><span>Discount</span><b>{quote.discount ? `- ${money(quote.discount)}` : '—'}</b></div>
                <div className="flex justify-between"><span>Shipping</span><b>{quoteLoading ? '…' : quote.shipping ? money(quote.shipping) : 'FREE'}</b></div>
                {quote.cod_fee > 0 && <div className="flex justify-between"><span>COD Fee</span><b>{money(quote.cod_fee)}</b></div>}
                <div className="flex justify-between border-t border-border pt-3 text-lg"><span>Total</span><b>{money(total)}</b></div>
              </div>

              <button disabled={!checkoutEnabled || busy || quoteLoading || (!codAllowed && !onlineEnabled)} className="mt-6 w-full rounded-md bg-primary px-5 py-3 font-bold text-primary-foreground disabled:opacity-60">
                {!checkoutEnabled ? 'Preview only — checkout disabled' : busy ? 'Processing…' : quoteLoading ? 'Updating total…' : payment === 'ONLINE' ? 'Place order & pay' : 'Place order'}
              </button>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                {checkoutEnabled
                  ? 'Your checkout details are saved on this device until the order is completed.'
                  : 'Preview mode: checkout is read-only. Place real orders only on the live PinkBox website.'}
              </p>
            </form>
          </div>
        )}
      </div>
      </main>
      <ZipReferenceFooter />
    </div>
  );
}