import { createAdminClient } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Keep the API guard aligned with the canonical live storefront domain.
const PRODUCTION_HOST = 'mypinkbox.vercel.app';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_TYPES = new Set(['page_view', 'link_click', 'button_click']);

function cleanText(value, maxLength = 500) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function cleanPath(value, maxLength = 500) {
  const path = cleanText(value, maxLength).split(/[?#]/, 1)[0];
  if (!path.startsWith('/') || path.startsWith('//')) return '';
  return path;
}

function cleanReferrerHost(value) {
  const host = cleanText(value, 253).toLowerCase();
  return /^[a-z0-9.-]+$/.test(host) ? host : null;
}

function cleanAttribution(value, fallback, maxLength = 80) {
  const cleaned = cleanText(value || fallback, maxLength)
    .toLowerCase()
    .replace(/[^a-z0-9_.()-]/g, '');
  return cleaned || fallback;
}

export async function POST(request) {
  try {
    if (process.env.VERCEL_ENV !== 'production') {
      return Response.json({ error: 'Traffic tracking is enabled only on the live store.' }, { status: 403 });
    }

    const requestUrl = new URL(request.url);
    const requestHost = String(
      request.headers.get('x-forwarded-host')
        || request.headers.get('host')
        || requestUrl.hostname
    ).split(',')[0].trim().toLowerCase();
    if (requestHost !== PRODUCTION_HOST) {
      return Response.json({ error: 'Invalid store host.' }, { status: 403 });
    }

    const origin = request.headers.get('origin');
    if (origin) {
      try {
        if (new URL(origin).hostname.toLowerCase() !== PRODUCTION_HOST) {
          return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
        }
      } catch {
        return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
      }
    } else if (request.headers.get('sec-fetch-site') === 'cross-site') {
      return Response.json({ error: 'Cross-site tracking requests are not accepted.' }, { status: 403 });
    }

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 8192) {
      return Response.json({ error: 'Tracking payload is too large.' }, { status: 413 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return Response.json({ error: 'Invalid tracking payload.' }, { status: 400 });
    }

    const visitorId = cleanText(body.visitor_id, 36);
    const sessionId = cleanText(body.session_id, 36);
    const eventType = cleanText(body.event_type, 30);
    const pagePath = cleanPath(body.page_path, 300);

    if (!UUID_PATTERN.test(visitorId) || !UUID_PATTERN.test(sessionId)) {
      return Response.json({ error: 'Invalid visitor session.' }, { status: 400 });
    }
    if (!EVENT_TYPES.has(eventType) || !pagePath) {
      return Response.json({ error: 'Invalid tracking event.' }, { status: 400 });
    }
    if (
      pagePath.toLowerCase().startsWith('/admin')
      || pagePath.toLowerCase().startsWith('/website')
      || pagePath.toLowerCase().startsWith('/login')
      || pagePath.toLowerCase() === '/account'
      || pagePath.toLowerCase().startsWith('/account/')
    ) {
      return Response.json({ ok: true, ignored: true }, { status: 202 });
    }

    const targetPath = body.target_path ? cleanText(body.target_path, 300).split(/[?#]/, 1)[0] : null;
    const targetLabel = body.target_label ? cleanText(body.target_label, 120) : null;
    const referrerHost = cleanReferrerHost(body.referrer_host);
    const source = cleanAttribution(body.source, 'direct');
    const medium = cleanAttribution(body.medium, '(none)');

    const db = createAdminClient();
    const { data: settings, error: settingsError } = await db
      .from('website_settings')
      .select('company_id')
      .eq('slug', 'pinkbox')
      .eq('status', 'active')
      .maybeSingle();

    if (settingsError || !settings?.company_id) {
      console.error('Traffic tracking store lookup failed:', settingsError?.message || 'Store not found.');
      return Response.json({ error: 'Traffic tracking is temporarily unavailable.' }, { status: 503 });
    }

    const { error: insertError } = await db.from('website_traffic_events').insert({
      company_id: settings.company_id,
      visitor_id: visitorId,
      session_id: sessionId,
      event_type: eventType,
      page_path: pagePath,
      target_label: targetLabel,
      target_path: targetPath,
      referrer_host: referrerHost,
      source,
      medium,
    });

    if (insertError) {
      console.error('Traffic tracking insert failed:', insertError.message);
      return Response.json({ error: 'Traffic tracking is temporarily unavailable.' }, { status: 503 });
    }

    return Response.json(
      { ok: true },
      { status: 202, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Traffic tracking request failed:', error);
    return Response.json({ error: 'Traffic tracking is temporarily unavailable.' }, { status: 500 });
  }
}
