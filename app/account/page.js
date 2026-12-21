'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase-browser';
import {
  ArrowRight, BellRing, CalendarDays, Gift, Heart, LogOut, Package,
  PauseCircle, PlayCircle, Repeat2, ShoppingCart, XCircle,
} from 'lucide-react';

const money = (value) => '₹' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dateLabel = (value) => value
  ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
  : 'Not scheduled';

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed. Please try again.');
  return data;
}

export default function Account() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loyalty, setLoyalty] = useState(null);
  const [products, setProducts] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [remindersAvailable, setRemindersAvailable] = useState(false);
  const [subscriptionMessage, setSubscriptionMessage] = useState('');
  const [subscriptionError, setSubscriptionError] = useState('');
  const [loading, setLoading] = useState(true);
  const [repeatBusy, setRepeatBusy] = useState('');
  const [repeatMessage, setRepeatMessage] = useState('');
  const [selectedProduct, setSelectedProduct] = useState('');
  const [intervalDays, setIntervalDays] = useState('30');
  const [reminderQuantity, setReminderQuantity] = useState('1');
  const [reminderConsent, setReminderConsent] = useState(false);
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [subscriptionAction, setSubscriptionAction] = useState('');

  async function loadReminders() {
    const data = await readJson(await fetch('/api/account/subscriptions', { cache: 'no-store' }));
    setProducts(data.products || []);
    setReminders(data.reminders || []);
    setRemindersAvailable(data.available === true);
    if (data.schema_required) {
      setSubscriptionError('Restock reminders are waiting for the P3 database setup. They will become available after the P3 migration is applied.');
    } else {
      setSubscriptionError('');
    }
    if (!selectedProduct && data.products?.[0]?.id) setSelectedProduct(data.products[0].id);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const client = createClient();
        const { data, error } = await client.auth.getUser();
        if (error || !data.user) {
          router.replace('/account/login?next=/account');
          return;
        }
        if (!active) return;
        setUser(data.user);

        const results = await Promise.allSettled([
          fetch('/api/account/orders', { cache: 'no-store' }).then(readJson),
          fetch('/api/account/loyalty', { cache: 'no-store' }).then(readJson),
          fetch('/api/account/subscriptions', { cache: 'no-store' }).then(readJson),
        ]);
        if (!active) return;

        if (results[0].status === 'fulfilled') setOrders(results[0].value.orders || []);
        if (results[1].status === 'fulfilled') setLoyalty(results[1].value);
        if (results[2].status === 'fulfilled') {
          const data = results[2].value;
          setProducts(data.products || []);
          setReminders(data.reminders || []);
          setRemindersAvailable(data.available === true);
          if (data.schema_required) {
            setSubscriptionError('Restock reminders are waiting for the P3 database setup. They will become available after the P3 migration is applied.');
          } else {
            setSubscriptionError('');
          }
          if (data.products?.[0]?.id) setSelectedProduct(data.products[0].id);
        } else {
          setSubscriptionError(results[2].reason?.message || 'Unable to load restock reminders.');
        }
      } catch {
        if (active) router.replace('/account/login?next=/account');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [router]);

  async function signout() {
    await createClient().auth.signOut();
    router.replace('/');
  }

  async function repeatOrder(order) {
    setRepeatBusy(order.id);
    setRepeatMessage('');
    try {
      const data = await readJson(await fetch('/api/account/orders/' + encodeURIComponent(order.id) + '/repeat', {
        method: 'POST',
        cache: 'no-store',
      }));
      const current = JSON.parse(localStorage.getItem('pinkbox_cart') || '[]');
      const cart = Array.isArray(current) ? [...current] : [];
      let added = 0;
      let skipped = Number(data.skipped_count || 0);

      for (const incoming of data.items || []) {
        const index = cart.findIndex((item) => item.id === incoming.id);
        const existingQuantity = index >= 0 ? Number(cart[index].quantity || 0) : 0;
        const limit = Number(incoming.quantity_limit || 0);
        const wanted = existingQuantity + Number(incoming.quantity || 1);
        const nextQuantity = limit > 0 && incoming.allow_backorder !== true
          ? Math.min(limit, wanted)
          : wanted;
        if (nextQuantity <= existingQuantity) {
          skipped += 1;
          continue;
        }
        if (index >= 0) cart[index] = { ...cart[index], ...incoming, quantity: nextQuantity };
        else cart.push({ ...incoming, quantity: nextQuantity });
        added += 1;
      }

      if (added > 0) {
        localStorage.setItem('pinkbox_cart', JSON.stringify(cart));
        window.dispatchEvent(new Event('pinkbox-cart-updated'));
      }
      setRepeatMessage(
        added
          ? added + ' item(s) from ' + order.order_number + ' added to your cart with current prices.' + (skipped ? ' ' + skipped + ' item(s) were unavailable or already at the stock limit.' : '')
          : 'No items from this order are currently available to add.'
      );
    } catch (error) {
      setRepeatMessage(error.message || 'Unable to repeat this order.');
    } finally {
      setRepeatBusy('');
    }
  }

  async function createReminder(event) {
    event.preventDefault();
    setSubscriptionMessage('');
    setSubscriptionError('');
    if (!reminderConsent) {
      setSubscriptionError('Please confirm that you want to receive restock reminder emails.');
      return;
    }
    setSubscriptionBusy(true);
    try {
      const data = await readJson(await fetch('/api/account/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: selectedProduct,
          interval_days: Number(intervalDays),
          quantity: Number(reminderQuantity),
          consent: reminderConsent,
        }),
      }));
      setSubscriptionMessage(data.message || 'Your restock reminder has been saved.');
      setReminderConsent(false);
      await loadReminders();
    } catch (error) {
      setSubscriptionError(error.message || 'Unable to save the reminder.');
    } finally {
      setSubscriptionBusy(false);
    }
  }

  async function changeReminderStatus(reminder, status) {
    if (status === 'cancelled' && !window.confirm('Cancel this restock reminder?')) return;
    setSubscriptionAction(reminder.id);
    setSubscriptionMessage('');
    setSubscriptionError('');
    try {
      const data = await readJson(await fetch('/api/account/subscriptions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: reminder.id, status }),
      }));
      setSubscriptionMessage(data.message || 'Reminder updated.');
      await loadReminders();
    } catch (error) {
      setSubscriptionError(error.message || 'Unable to update this reminder.');
    } finally {
      setSubscriptionAction('');
    }
  }

  if (loading) return <main className="min-h-screen bg-[#fff7fa] p-8">Loading account…</main>;

  return (
    <main className="min-h-screen bg-[#fff7fa] px-4 py-8 sm:px-5 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/" className="font-semibold text-[#d9295f]">← PinkBox</Link>
            <h1 className="mt-4 text-3xl font-black sm:text-4xl">My account</h1>
            <p className="mt-1 break-all text-sm text-gray-500">Signed in as {user?.email}</p>
          </div>
          <button onClick={signout} className="inline-flex items-center gap-2 rounded-2xl border bg-white px-4 py-2 font-bold">
            <LogOut size={16}/> Sign out
          </button>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          <Link href="/wishlist" className="rounded-3xl bg-white p-5 shadow-sm">
            <Heart className="text-[#d9295f]"/><b className="mt-3 block">Wishlist</b><span className="text-sm text-gray-500">View saved favourites</span>
          </Link>
          <Link href="/cart" className="rounded-3xl bg-white p-5 shadow-sm">
            <ShoppingCart className="text-[#d9295f]"/><b className="mt-3 block">Shopping cart</b><span className="text-sm text-gray-500">Continue your order</span>
          </Link>
          <Link href="/products" className="rounded-3xl bg-white p-5 shadow-sm">
            <ArrowRight className="text-[#d9295f]"/><b className="mt-3 block">Keep shopping</b><span className="text-sm text-gray-500">Discover PinkBox products</span>
          </Link>
        </div>

        <section className="mt-5 rounded-3xl bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-[#fff0f5] p-3 text-[#d9295f]"><Gift size={23}/></div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#d9295f]">PinkBox rewards</p>
              <h2 className="text-xl font-black">Your loyalty points</h2>
            </div>
          </div>
          {loyalty ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl bg-[#fff7fa] p-4">
                <p className="text-sm text-gray-500">Points earned</p>
                <p className="mt-1 text-3xl font-black text-[#d9295f]">{Number(loyalty.points || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="rounded-2xl bg-gray-50 p-4">
                <p className="text-sm text-gray-500">Eligible spend</p>
                <p className="mt-1 text-2xl font-black">{money(loyalty.eligible_spend)}</p>
              </div>
              <div className="rounded-2xl bg-gray-50 p-4">
                <p className="text-sm text-gray-500">Qualifying orders</p>
                <p className="mt-1 text-2xl font-black">{Number(loyalty.qualifying_orders || 0).toLocaleString('en-IN')}</p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-gray-500">Loyalty details are currently unavailable.</p>
          )}
          <p className="mt-4 text-sm leading-6 text-gray-600">
            Earn 1 point for every ₹100 of product value after discounts on delivered and paid orders. Cancelled, returned and test orders do not count.
            Points are tracked here; redemption is not enabled yet.
          </p>
        </section>

        <section className="mt-5 rounded-3xl bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-[#fff0f5] p-3 text-[#d9295f]"><BellRing size={23}/></div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#d9295f]">Subscribe to restock reminders</p>
              <h2 className="text-xl font-black">Never forget your next pack</h2>
            </div>
          </div>
          <p className="mt-3 text-sm leading-6 text-gray-600">
            Choose a product you have purchased and we will email you when it is time to restock. This is a reminder subscription only — it does not create orders, charge a payment method or renew automatically.
          </p>

          {subscriptionError && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{subscriptionError}</p>}
          {subscriptionMessage && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{subscriptionMessage}</p>}

          {remindersAvailable && (
            <form onSubmit={createReminder} className="mt-5 grid gap-3 rounded-2xl border border-pink-100 p-4 sm:grid-cols-2">
              <label className="text-sm font-semibold sm:col-span-2">
                Product
                <select required value={selectedProduct} onChange={(event) => setSelectedProduct(event.target.value)} className="mt-2 w-full rounded-xl border bg-white p-3 font-normal">
                  <option value="">Select a previously purchased product</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.title}</option>)}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Reminder frequency
                <select value={intervalDays} onChange={(event) => setIntervalDays(event.target.value)} className="mt-2 w-full rounded-xl border bg-white p-3 font-normal">
                  <option value="30">Every 30 days</option>
                  <option value="45">Every 45 days</option>
                  <option value="60">Every 60 days</option>
                  <option value="90">Every 90 days</option>
                </select>
              </label>
              <label className="text-sm font-semibold">
                Pack quantity to remind about
                <input type="number" min="1" max="100" step="1" value={reminderQuantity} onChange={(event) => setReminderQuantity(event.target.value)} className="mt-2 w-full rounded-xl border bg-white p-3 font-normal"/>
              </label>
              <label className="flex items-start gap-2 text-sm text-gray-600 sm:col-span-2">
                <input type="checkbox" checked={reminderConsent} onChange={(event) => setReminderConsent(event.target.checked)} className="mt-1"/>
                <span>I agree to receive restock reminder emails for this product. I can pause or cancel the reminder from my account.</span>
              </label>
              <button disabled={subscriptionBusy || !selectedProduct || !products.length} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#d9295f] px-4 py-3 font-bold text-white disabled:opacity-50 sm:col-span-2">
                <CalendarDays size={17}/>{subscriptionBusy ? 'Saving…' : 'Save restock reminder'}
              </button>
              {!products.length && <p className="text-sm text-gray-500 sm:col-span-2">Products you have purchased and that are currently available will appear here.</p>}
            </form>
          )}

          {reminders.length > 0 && (
            <div className="mt-5 space-y-3">
              <h3 className="font-bold">Your reminders</h3>
              {reminders.map((reminder) => (
                <div key={reminder.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                  <div className="min-w-0">
                    <b className="break-words">{reminder.product_name || 'PinkBox product'}</b>
                    <p className="mt-1 text-sm text-gray-500">Every {reminder.interval_days} days · Qty {reminder.quantity} · Next email: {dateLabel(reminder.next_reminder_at)}</p>
                    <span className={'mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ' + (reminder.status === 'active' ? 'bg-green-50 text-green-700' : reminder.status === 'paused' ? 'bg-amber-50 text-amber-700' : 'bg-gray-100 text-gray-600')}>{reminder.status}</span>
                  </div>
                  {reminder.status !== 'cancelled' && (
                    <div className="flex flex-wrap gap-2">
                      {reminder.status === 'active' ? (
                        <button disabled={subscriptionAction === reminder.id} onClick={() => changeReminderStatus(reminder, 'paused')} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50"><PauseCircle size={15}/> Pause</button>
                      ) : (
                        <button disabled={subscriptionAction === reminder.id} onClick={() => changeReminderStatus(reminder, 'active')} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50"><PlayCircle size={15}/> Resume</button>
                      )}
                      <button disabled={subscriptionAction === reminder.id} onClick={() => changeReminderStatus(reminder, 'cancelled')} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm font-semibold text-red-600 disabled:opacity-50"><XCircle size={15}/> Cancel</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-5 rounded-3xl bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold uppercase tracking-wider text-[#d9295f]">Order history</p>
              <h2 className="mt-1 text-2xl font-black">My orders</h2>
            </div>
            <span className="rounded-full bg-[#fff0f5] px-3 py-1 text-sm font-bold">{orders.length} orders</span>
          </div>
          {repeatMessage && <p role="status" className="mt-4 rounded-xl bg-[#fff7fa] p-3 text-sm text-gray-700">{repeatMessage} <Link href="/cart" className="font-bold text-[#d9295f]">View cart</Link></p>}
          {!orders.length ? (
            <div className="py-12 text-center">
              <p className="text-gray-500">No orders yet.</p>
              <Link className="mt-4 inline-flex font-bold text-[#d9295f]" href="/products">Start shopping <ArrowRight size={16} className="ml-1"/></Link>
            </div>
          ) : (
            <div className="mt-5 grid gap-3">
              {orders.map((order) => (
                <article key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                  <Link href={'/orders/' + order.id} className="min-w-0 flex-1">
                    <b>{order.order_number}</b>
                    <p className="text-sm text-gray-500">{dateLabel(order.created_at)}</p>
                    <p className="text-sm capitalize text-gray-500">{String(order.order_status || '').replaceAll('_', ' ')} · Payment {String(order.payment_status || '').replaceAll('_', ' ')}</p>
                  </Link>
                  <div className="flex items-center gap-3">
                    <b>{money(order.total_amount)}</b>
                    <button type="button" onClick={() => repeatOrder(order)} disabled={repeatBusy === order.id} className="inline-flex items-center gap-2 rounded-xl bg-[#d9295f] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
                      <Repeat2 size={15}/>{repeatBusy === order.id ? 'Adding…' : 'Buy again'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
