'use client';

import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';

export default function ProductReviewForm({ productId }) {
  const [token, setToken] = useState('');
  const [access, setAccess] = useState('checking');
  const [productTitle, setProductTitle] = useState('');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    const currentUrl = new URL(window.location.href);
    const reviewToken = currentUrl.searchParams.get('review_token') || '';
    if (reviewToken) {
      currentUrl.searchParams.delete('review_token');
      window.history.replaceState({}, '', currentUrl.toString());
    }

    if (!reviewToken) {
      setAccess('invitation_required');
      return () => { active = false; };
    }

    setToken(reviewToken);
    setAccess('loading');

    fetch('/api/storefront/reviews?token=' + encodeURIComponent(reviewToken) +
      '&product_id=' + encodeURIComponent(productId))
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'This review link is not valid.');
        if (active) {
          setProductTitle(data.product?.title || 'this product');
          setAccess('valid');
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'This review link is not valid.');
          setAccess('invalid');
        }
      });

    return () => { active = false; };
  }, [productId]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setStatus('');
    setSending(true);

    try {
      const response = await fetch('/api/storefront/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          product_id: productId,
          rating,
          title,
          review_text: text,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to submit review.');
      setStatus(data.message || 'Thank you. Your review has been submitted.');
      setDone(true);
    } catch (err) {
      setError(err.message || 'Unable to submit review.');
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return <div className="rounded-2xl border border-green-200 bg-green-50 p-5 text-sm text-green-700">{status}</div>;
  }

  if (access === 'invitation_required') {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
        Reviews are invited after a genuine order is delivered. The customer receives a private, one-time review link by email.
      </div>
    );
  }

  if (access === 'checking' || access === 'loading') {
    return <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">Checking review invitation…</div>;
  }

  if (access !== 'valid') {
    return <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">{error || 'This review link is not available.'}</div>;
  }

  return (
    <form onSubmit={submit} className="w-full rounded-2xl border bg-[#fff9fb] p-5">
      <b className="text-sm">Share your honest experience</b>
      <p className="mt-1 text-xs leading-5 text-gray-600">
        Verified order for {productTitle}. Your review will be checked before it appears publicly.
      </p>
      <div className="mt-3 flex gap-1">
        {[1, 2, 3, 4, 5].map((number) => (
          <button
            type="button"
            key={number}
            onClick={() => setRating(number)}
            onMouseEnter={() => setHoverRating(number)}
            onMouseLeave={() => setHoverRating(0)}
            aria-label={number + ' star'}
          >
            <Star size={22} className="text-[#d9295f]" fill={number <= (hoverRating || rating) ? 'currentColor' : 'none'} />
          </button>
        ))}
      </div>
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={160}
        placeholder="Review title (optional)"
        className="mt-3 w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-[#d9295f]"
      />
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        minLength={10}
        maxLength={3000}
        placeholder="Share your experience with this product…"
        rows="4"
        className="mt-3 w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-[#d9295f]"
        required
      />
      {error && <p className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
      <button
        disabled={sending}
        className="mt-3 rounded-full bg-[#d9295f] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
      >
        {sending ? 'Submitting…' : 'Submit verified review'}
      </button>
    </form>
  );
}
