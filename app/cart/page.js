'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ZipReferenceHeader from '@/components/ZipReferenceHeader';
import ZipReferenceFooter from '@/components/ZipReferenceFooter';
import { getStorefrontAttribution, toAnalyticsItems, trackGa4Event } from '@/lib/analytics';
import Image from 'next/image';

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
  const [testOrderMode, setTestOrderMode] = useState(false);

  const [form, setForm] = useState(blankForm);
  const [pincodeStatus, setPincodeStatus] = useState('');
  const checkoutStartedRef = useRef(false);
  const checkoutSubmitLockRef = useRef(false);

  useEffect(() => {
    setItems(readCart());
    getSessionId();
    try {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const incomingTestToken = hashParams.get('pb_test_order');
      if (incomingTestToken) {
        sessionStorage.setItem('pinkbox_test_order_token', incomingTestToken);
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
      }
      setTestOrderMode(Boolean(sessionStorage.getItem('pinkbox_test_order_token')));
    } catch {}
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

  const checkoutOnlineEnabled = onlineEnabled && !testOrderMode;

  useEffect(() => {
    if (testOrderMode) {
      if (payment !== 'COD') setPayment('COD');
      return;
    }
    if (!codAllowed && payment === 'COD' && onlineEnabled) setPayment('ONLINE');
    if (!onlineEnabled && payment === 'ONLINE' && codAllowed) setPayment('COD');
  }, [testOrderMode, codAllowed, onlineEnabled, payment]);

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
          name: form.name,
          phone: form.phone,
          email: form.email,
          items,
          subtotal: quote.total || localSubtotal,
          attribution: getStorefrontAttribution(),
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
    if (!hydrated || !items.length || testOrderMode || (!codAllowed && !checkoutOnlineEnabled) || checkoutStartedRef.current) return;
    checkoutStartedRef.current = true;
    trackGa4Event('begin_checkout', {
      currency: 'INR',
      value: analyticsMerchandiseValue,
      ...(form.coupon_code ? { coupon: form.coupon_code } : {}),
      items: toAnalyticsItems(items),
    });
  }, [hydrated, items, codAllowed, checkoutOnlineEnabled, analyticsMerchandiseValue, form.coupon_code, testOrderMode]);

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
    if (checkoutSubmitLockRef.current) return;
    checkoutSubmitLockRef.current = true;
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

      const orderRes = await fetch('/api/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, payment_method: payment, items, session_id: getSessionId(), attribution: getStorefrontAttribution(), test_order_token: sessionStorage.getItem('pinkbox_test_order_token') || undefined }),
      });
      const order = await orderRes.json();
      if (!orderRes.ok || !order?.order_id) throw Error(order?.error || 'Unable to place the order.');
      if (order.is_test === true) {
        sessionStorage.removeItem('pinkbox_test_order_token');
        setTestOrderMode(false);
      }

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

      if (payment !== 'ONLINE') {
        if (order.is_test === false) trackGa4Event('purchase', {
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
        await cancelOnlineOrder(order.order_id, order.tracking_token);
        throw Error(`${loadError.message} Please choose Cash on Delivery.`);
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

      if (order.is_test === false) trackGa4Event('purchase', {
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
        {testOrderMode && <div role="status" className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><b className="block font-semibold">TEST CHECKOUT MODE</b><span>This creates a test order excluded from real-sale totals and GA4/Meta Purchase events. Online payment and order notifications are disabled. A real order record is still created and stock may change. Use this link only for internal testing.</span></div>}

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
                {['name', 'phone', 'pincode', 'email'].map((name) => (
                  <input
                    key={name}
                    name={name}
                    required={['name', 'phone', 'pincode'].includes(name)}
                    value={form[name]}
                    onChange={onField}
                    placeholder={name === 'pincode' ? '6-digit PIN code' : name === 'email' ? 'Email (optional)' : name[0].toUpperCase() + name.slice(1)}
                    type={name === 'email' ? 'email' : name === 'phone' ? 'tel' : 'text'}
                    inputMode={name === 'phone' ? 'tel' : name === 'pincode' ? 'numeric' : undefined}
                    maxLength={name === 'pincode' ? 6 : undefined}
                    autoComplete={name === 'name' ? 'name' : name === 'phone' ? 'tel' : name === 'email' ? 'email' : 'postal-code'}
                    className="rounded-xl border border-border bg-background p-3"
                  />
                ))}
                {pincodeStatus && <p className="sm:col-span-2 -mt-1 text-xs text-muted-foreground" role="status">{pincodeStatus}</p>}
                {pincodeStatus === 'Address location found.' && (form.city || form.district || form.state) && (
                  <>
                    <p className="sm:col-span-2 -mt-2 text-xs text-muted-foreground">
                      Delivery area: {[form.city, form.district, form.state].filter(Boolean).join(', ')}
                    </p>
                    <div className="sm:col-span-2 rounded-xl border border-border bg-background p-3">
                      <p className="text-sm font-semibold text-foreground">Estimated delivery</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Orders are generally dispatched within 1–2 working days and usually arrive in 3–7 working days. This is an estimate, not a guaranteed delivery date.
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Orders are packed discreetly. For a damaged or incorrect item, contact us within 7 days of delivery.
                        {' '}<Link href="/policies/shipping" className="font-semibold text-primary underline underline-offset-2">Shipping policy</Link>
                        {' '}·{' '}<Link href="/policies/returns" className="font-semibold text-primary underline underline-offset-2">Replacement policy</Link>
                      </p>
                    </div>
                  </>
                )}
                <textarea name="address" required value={form.address} onChange={onField} placeholder="House/Flat, Street, Area, Landmark" rows="3" autoComplete="street-address" className="sm:col-span-2 rounded-xl border border-border bg-background p-3" />
                <textarea name="note" value={form.note} onChange={onField} placeholder="Order note (optional)" rows="2" className="sm:col-span-2 rounded-xl border border-border bg-background p-3" />
                <div className="sm:col-span-2">
                  <input name="coupon_code" value={form.coupon_code} onChange={(e) => setForm({ ...form, coupon_code: e.target.value.toUpperCase() })} placeholder="Coupon code (optional)" className="w-full rounded-xl border border-dashed border-primary bg-secondary p-3 font-semibold tracking-wide" />
                  {quote.coupon && <p className={`mt-2 text-sm ${quote.coupon.valid ? 'text-green-700' : 'text-red-600'}`}>{quote.coupon.message}</p>}
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {codAllowed && <label className="flex gap-3 rounded-2xl border border-border p-4"><input type="radio" name="payment" checked={payment === 'COD'} onChange={() => setPayment('COD')} /><span><b>Cash on Delivery</b><small className="block text-muted-foreground">Pay when your order arrives. {Number(store?.cod_fee || 0) > 0 ? 'COD fee: ' + money(store.cod_fee) + '.' : 'No extra COD fee.'}</small></span></label>}
                {checkoutOnlineEnabled && <label className="flex gap-3 rounded-2xl border border-border p-4"><input type="radio" name="payment" checked={payment === 'ONLINE'} onChange={() => setPayment('ONLINE')} /><span><b>Online payment</b><small className="block text-muted-foreground">Secure checkout with Razorpay.</small></span></label>}
                {!codAllowed && !checkoutOnlineEnabled && <p className="text-sm text-red-600">No payment method is available for the items in your cart. Please contact us.</p>}
              </div>

              <div className="mt-6 space-y-3 border-t border-border pt-5 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><b>{money(quote.subtotal || localSubtotal)}</b></div>
                <div className="flex justify-between"><span>Discount</span><b>{quote.discount ? `- ${money(quote.discount)}` : '—'}</b></div>
                <div className="flex justify-between"><span>Shipping</span><b>{quoteLoading ? '…' : quote.shipping ? money(quote.shipping) : 'FREE'}</b></div>
                {quote.cod_fee > 0 && <div className="flex justify-between"><span>COD Fee</span><b>{money(quote.cod_fee)}</b></div>}
                <div className="flex justify-between border-t border-border pt-3 text-lg"><span>Total</span><b>{money(total)}</b></div>
              </div>

              <button disabled={!checkoutEnabled || busy || quoteLoading || (!codAllowed && !checkoutOnlineEnabled)} className="mt-6 w-full rounded-md bg-primary px-5 py-3 font-bold text-primary-foreground disabled:opacity-60">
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