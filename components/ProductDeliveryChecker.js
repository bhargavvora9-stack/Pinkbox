'use client';

import { useState } from 'react';
import { MapPin, Truck } from 'lucide-react';

export default function ProductDeliveryChecker() {
  const [pincode, setPincode] = useState('');
  const [location, setLocation] = useState(null);
  const [status, setStatus] = useState('');
  const [checking, setChecking] = useState(false);

  async function checkPincode(event) {
    event.preventDefault();
    const pin = String(pincode || '').replace(/\\D/g, '').slice(0, 6);
    setPincode(pin);
    setLocation(null);
    setStatus('');

    if (!/^\\d{6}$/.test(pin)) {
      setStatus('Enter a valid 6-digit PIN code.');
      return;
    }

    setChecking(true);
    try {
      const response = await fetch('/api/pincode/' + pin, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.valid) {
        throw new Error(data.error || 'Unable to verify this PIN code.');
      }
      setLocation({
        city: data.city || '',
        district: data.district || '',
        state: data.state || '',
      });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to verify this PIN code. Please try again.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="delivery-check-heading">
      <div className="flex items-center gap-2">
        <MapPin className="h-5 w-5 text-primary" aria-hidden="true" />
        <h3 id="delivery-check-heading" className="text-sm font-semibold text-foreground">Check delivery information</h3>
      </div>
      <form onSubmit={checkPincode} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="product-delivery-pincode">6-digit delivery PIN code</label>
        <input
          id="product-delivery-pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          value={pincode}
          onChange={(event) => {
            setPincode(event.target.value.replace(/\\D/g, '').slice(0, 6));
            setLocation(null);
            setStatus('');
          }}
          placeholder="Enter 6-digit PIN code"
          className="min-w-0 flex-1 rounded-xl border border-input bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
        <button
          type="submit"
          disabled={checking || pincode.length !== 6}
          className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {checking ? 'Checking…' : 'Check PIN'}
        </button>
      </form>
      {status && <p role="alert" className="mt-2 text-xs text-destructive">{status}</p>}
      {location && (
        <p role="status" className="mt-3 text-sm font-medium text-foreground">
          Delivery area found: {[location.city, location.district, location.state].filter(Boolean).join(', ')}.
        </p>
      )}
      <div className="mt-3 space-y-2 text-xs leading-5 text-muted-foreground">
        <p className="flex items-start gap-2">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          Free standard shipping on every order. Orders are typically processed in 1–2 business days; standard delivery usually takes 3–7 business days after dispatch.
        </p>
        <p>PIN lookup confirms the postal area only. Courier serviceability and Cash on Delivery eligibility are confirmed at checkout for the selected products and PIN code.</p>
      </div>
    </section>
  );
}
