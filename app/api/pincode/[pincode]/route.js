import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(_request, { params }) {
  const { pincode } = await params;
  const pin = String(pincode || '').trim();

  if (!/^\\d{6}$/.test(pin)) {
    return NextResponse.json({ valid: false, error: 'Enter a valid 6-digit PIN code.' }, { status: 400 });
  }

  try {
    const response = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('PIN code service is unavailable.');
    const payload = await response.json();
    const record = Array.isArray(payload) ? payload[0] : null;
    const office = record?.PostOffice?.[0];

    if (record?.Status !== 'Success' || !office) {
      return NextResponse.json({ valid: false, error: 'Invalid PIN code. Please check and try again.' }, { status: 404 });
    }

    return NextResponse.json({
      valid: true,
      city: office.Block && office.Block !== 'NA' ? office.Block : office.Name,
      district: office.District,
      state: office.State,
    }, {
      headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' },
    });
  } catch (error) {
    return NextResponse.json({
      valid: false,
      error: error?.name === 'TimeoutError'
        ? 'PIN lookup timed out. Please try again.'
        : 'Unable to verify this PIN code right now. Please try again.',
    }, { status: 503 });
  }
}
