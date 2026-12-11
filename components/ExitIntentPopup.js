'use client';

import { useEffect, useState } from 'react';
import { Gift, X } from 'lucide-react';

const SUBSCRIBED_KEY = 'pinkbox-welcome-coupon-subscribed';
const DISMISSED_KEY = 'pinkbox-welcome-coupon-dismissed-at';
const DISMISS_TTL = 7 * 24 * 60 * 60 * 1000;

export default function ExitIntentPopup() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SUBSCRIBED_KEY) === '1') return;
      const dismissedAt = Number(window.localStorage.getItem(DISMISSED_KEY) || 0);
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL) return;
    } catch {
      // Continue without persistence when browser storage is unavailable.
    }

    const timer = window.setTimeout(() => setOpen(true), 1400);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) closePopup();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy]);

  function closePopup() {
    try {
      window.localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {}
    setOpen(false);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');

    try {
      const response = await fetch('/api/storefront/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          source: 'Welcome coupon popup',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.emailed !== true) {
        throw new Error(data.error || 'We could not send your welcome coupon. Please try again later.');
      }

      try {
        window.localStorage.setItem(SUBSCRIBED_KEY, '1');
      } catch {}
      setSuccess(true);
      setEmail('');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to send your welcome coupon.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-foreground/55 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) closePopup();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pinkbox-welcome-title"
        aria-describedby="pinkbox-welcome-description"
        className="relative w-full max-w-md rounded-3xl border border-border bg-card p-7 text-center text-card-foreground shadow-2xl sm:p-9"
      >
        <button
          type="button"
          onClick={closePopup}
          disabled={busy}
          aria-label="Close welcome offer"
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Gift className="h-7 w-7" />
        </div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-primary">A welcome gift from PinkBox</p>
        <h2 id="pinkbox-welcome-title" className="mt-3 font-display text-3xl font-semibold text-foreground sm:text-4xl">
          Enjoy 10% OFF
        </h2>
        <p id="pinkbox-welcome-description" className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Enter your email and we’ll send your PinkBox welcome coupon straight to your inbox.
        </p>

        {success ? (
          <div className="mt-6 rounded-2xl border border-primary/20 bg-primary/5 p-5">
            <p className="font-semibold text-foreground">Your welcome coupon is on its way!</p>
            <p className="mt-2 text-sm text-muted-foreground">Check your inbox for your 10% OFF code, then enter it at checkout.</p>
            <button
              type="button"
              onClick={closePopup}
              className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Continue shopping
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 text-left">
            <label htmlFor="pinkbox-welcome-email" className="mb-2 block text-sm font-medium text-foreground">
              Email address
            </label>
            <input
              id="pinkbox-welcome-email"
              type="email"
              name="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
              maxLength={254}
              className="h-12 w-full rounded-xl border border-border bg-background px-4 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
            <button
              type="submit"
              disabled={busy || !email.trim()}
              className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? 'Sending your coupon…' : 'Email me my 10% coupon'}
            </button>
            <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
              By submitting, you agree to receive PinkBox promotional emails. You can unsubscribe at any time.
            </p>
          </form>
        )}

        {!success && (
          <button
            type="button"
            onClick={closePopup}
            disabled={busy}
            className="mt-4 text-xs font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground disabled:opacity-50"
          >
            Maybe later
          </button>
        )}
      </section>
    </div>
  );
}
