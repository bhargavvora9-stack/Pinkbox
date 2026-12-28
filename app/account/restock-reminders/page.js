'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BellRing, CalendarClock, CheckCircle2, LoaderCircle, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';

const INTERVALS = [30, 45, 60, 90];

function formatDate(value) {
  if (!value) return 'Not scheduled';
  return new Date(value).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function RestockRemindersPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [user, setUser] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [products, setProducts] = useState([]);
  const [intervals, setIntervals] = useState({});
  const [quantities, setQuantities] = useState({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [remindersEnabled, setRemindersEnabled] = useState(false);

  const load = useCallback(async () => {
    setError('');
    const response = await fetch('/api/account/restock-reminders', { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Unable to load your reminders.');
    setReminders(data.reminders || []);
    setProducts(data.eligible_products || []);
    setRemindersEnabled(data.reminders_enabled === true);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { data: { user: signedInUser } } = await createClient().auth.getUser();
        if (!mounted) return;
        if (!signedInUser) {
          router.replace('/account/login?next=/account/restock-reminders');
          return;
        }
        setUser(signedInUser);
        await load();
      } catch (loadError) {
        if (mounted) setError(loadError instanceof Error ? loadError.message : 'Unable to load your reminders.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [load, router]);

  const activeReminders = useMemo(
    () => reminders.filter((reminder) => reminder.status === 'active' || reminder.status === 'paused'),
    [reminders]
  );

  async function saveReminder(productId, intervalDays, quantity) {
    setBusyId(productId);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/account/restock-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: productId, interval_days: Number(intervalDays), quantity: Number(quantity) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to save this reminder.');
      await load();
      setMessage('Your restock reminder is active.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save this reminder.');
    } finally {
      setBusyId('');
    }
  }

  async function cancelReminder(reminderId) {
    setBusyId(reminderId);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/account/restock-reminders/${reminderId}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to cancel this reminder.');
      await load();
      setMessage('Your reminder has been cancelled.');
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : 'Unable to cancel this reminder.');
    } finally {
      setBusyId('');
    }
  }

  if (loading) {
    return <main className="min-h-screen bg-[#fff7fa] p-8 text-gray-600">Loading restock reminders…</main>;
  }

  return (
    <main className="min-h-screen bg-[#fff7fa] px-5 py-10">
      <div className="mx-auto max-w-4xl">
        <Link href="/account" className="inline-flex items-center gap-2 font-semibold text-[#d9295f]">
          <ArrowLeft size={17} /> Back to my account
        </Link>
        <div className="mt-5 rounded-3xl bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <span className="rounded-2xl bg-[#fff0f5] p-3 text-[#d9295f]"><BellRing size={22} /></span>
            <div>
              <p className="text-sm font-bold uppercase tracking-wider text-[#d9295f]">PinkBox reminders</p>
              <h1 className="text-3xl font-black text-gray-900">Restock reminders</h1>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-gray-600">
            Choose a reminder for a product from one of your delivered orders. We will email you when it is time to reorder.
            This is a reminder only: no order is placed and no payment is charged automatically.
          </p>
          {user?.email && <p className="mt-2 text-xs text-gray-500">Reminders are managed for {user.email}.</p>}
          {!remindersEnabled && <p className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Restock reminder emails are not activated yet. Your existing reminders are not being sent and new reminders cannot be saved until PinkBox enables this feature.</p>}
          {message && <p className="mt-5 flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-800"><CheckCircle2 size={17} />{message}</p>}
          {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        </div>

        <section className="mt-6 rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-black text-gray-900">Your reminders</h2>
          {!activeReminders.length ? (
            <p className="mt-4 text-sm text-gray-500">You do not have any active reminders yet.</p>
          ) : (
            <div className="mt-4 grid gap-3">
              {activeReminders.map((reminder) => (
                <div key={reminder.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-pink-100 p-4">
                  <div className="min-w-0">
                    <b className="block text-gray-900">{reminder.product_title}</b>
                    <p className="mt-1 flex items-center gap-2 text-sm text-gray-500">
                      <CalendarClock size={15} /> Every {reminder.interval_days} days · Qty {reminder.quantity}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      {reminder.status === 'paused' ? 'Paused' : 'Next reminder'}{reminder.status === 'paused' ? '' : `: ${formatDate(reminder.next_reminder_at)}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {remindersEnabled && reminder.status === 'paused' && reminder.product_slug && (
                      <button
                        type="button"
                        disabled={busyId === reminder.product_id}
                        onClick={() => saveReminder(reminder.product_id, reminder.interval_days, reminder.quantity)}
                        className="rounded-xl bg-[#d9295f] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                      >
                        {busyId === reminder.product_id ? 'Saving…' : 'Resume'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === reminder.id}
                      onClick={() => cancelReminder(reminder.id)}
                      className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold text-gray-700 disabled:opacity-60"
                    >
                      {busyId === reminder.id ? <LoaderCircle size={15} className="animate-spin" /> : <Trash2 size={15} />}
                      Cancel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {remindersEnabled && <section className="mt-6 rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-black text-gray-900">Set a new reminder</h2>
          <p className="mt-1 text-sm text-gray-500">Only active products from your delivered PinkBox orders are eligible.</p>
          {!products.length ? (
            <p className="mt-4 rounded-2xl bg-[#fff7fa] p-4 text-sm text-gray-600">
              No eligible products are available right now. Delivered order products will appear here when they are available to buy again.
            </p>
          ) : (
            <div className="mt-4 grid gap-3">
              {products.map((product) => (
                <div key={product.id} className="rounded-2xl border border-pink-100 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <b className="text-gray-900">{product.title}</b>
                      <p className="mt-1 text-sm text-gray-500">₹{Number(product.price || 0).toLocaleString('en-IN')}</p>
                    </div>
                    {product.slug && <Link href={`/products/${product.slug}`} className="text-sm font-bold text-[#d9295f]">View product</Link>}
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                    <label className="block text-sm font-semibold text-gray-700">
                      Remind me every
                      <select
                        value={intervals[product.id] || 30}
                        onChange={(event) => setIntervals((current) => ({ ...current, [product.id]: Number(event.target.value) }))}
                        className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2"
                      >
                        {INTERVALS.map((days) => <option key={days} value={days}>{days} days</option>)}
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-gray-700">
                      Quantity
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={quantities[product.id] ?? product.last_quantity}
                        onChange={(event) => setQuantities((current) => ({ ...current, [product.id]: event.target.value }))}
                        className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busyId === product.id}
                      onClick={() => saveReminder(product.id, intervals[product.id] || 30, quantities[product.id] ?? product.last_quantity)}
                      className="rounded-xl bg-[#d9295f] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {busyId === product.id ? 'Saving…' : 'Set reminder'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>}
      </div>
    </main>
  );
}
