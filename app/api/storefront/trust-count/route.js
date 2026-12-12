import { getPinkBoxPacksSold } from '@/lib/website-pack-sales';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const packs_sold = await getPinkBoxPacksSold();
    return Response.json(
      { packs_sold },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  } catch (error) {
    console.error('[storefront trust-count] Could not calculate pack milestone:', error);
    return Response.json(
      { error: 'The live pack count is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  }
}
