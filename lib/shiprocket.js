const SHIPROCKET_BASE = 'https://apiv2.shiprocket.in/v1/external';

export async function getShiprocketToken() {
  const email = String(process.env.SHIPROCKET_EMAIL || '').trim();
  const password = String(process.env.SHIPROCKET_PASSWORD || '');
  if (!email || !password) throw new Error('Shiprocket API credentials are not configured.');

  const response = await fetch(`${SHIPROCKET_BASE}/auth/login`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result?.token) {
    const reason = result?.message || result?.error || 'Shiprocket authentication failed.';
    throw new Error(String(reason).slice(0, 500));
  }
  return result.token;
}

export async function shiprocketRequest(path, token, options = {}) {
  const response = await fetch(`${SHIPROCKET_BASE}${path}`, {
    ...options,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result?.message || result?.error || result?.errors;
    throw new Error(typeof message === 'string' ? message.slice(0, 500) : 'Shiprocket request failed. Check the API user and account settings.');
  }
  return result;
}

export function normaliseShiprocketTracking(response) {
  const data = response?.tracking_data || response?.data?.tracking_data || response?.data || response || {};
  const shipmentTrack = Array.isArray(data.shipment_track) ? data.shipment_track : [];
  const latest = shipmentTrack[0] || {};
  const sourceActivities = Array.isArray(data.shipment_track_activities)
    ? data.shipment_track_activities
    : Array.isArray(latest.shipment_track_activities)
      ? latest.shipment_track_activities
      : [];

  const activities = sourceActivities.map((item) => ({
    date: item.date || item.datetime || item.created_at || null,
    status: item['sr-status-label'] || item.status || item.activity || 'Shipment update',
    activity: item.activity || item['sr-status-label'] || item.status || 'Shipment update',
    location: item.location || item.city || '',
    status_code: item['sr-status'] ?? item.status_code ?? null,
  })).filter((item) => item.date || item.activity || item.location);

  return {
    current_status: String(latest.current_status || data.current_status || data.shipment_status || ''),
    current_status_id: latest.current_status_id ?? data.current_status_id ?? data.shipment_status_id ?? null,
    shipment_status: String(data.shipment_status || latest.current_status || data.current_status || ''),
    shipment_status_id: data.shipment_status_id ?? latest.current_status_id ?? null,
    awb_code: String(latest.awb_code || data.awb_code || ''),
    courier_name: String(latest.courier_name || data.courier_name || ''),
    etd: latest.etd || data.etd || data.edd || null,
    pickup_date: latest.pickup_date || data.pickup_date || null,
    delivered_date: latest.delivered_date || data.delivered_date || null,
    track_url: latest.track_url || data.track_url || null,
    activities,
  };
}

export async function getShiprocketTracking(shipmentId) {
  const token = await getShiprocketToken();
  const result = await shiprocketRequest(
    `/courier/track/shipment/${encodeURIComponent(String(shipmentId))}`,
    token,
  );
  return normaliseShiprocketTracking(result);
}
