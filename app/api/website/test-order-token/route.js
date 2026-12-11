import { getWebsiteAdminContext, audit, jsonError } from '@/lib/website-admin';
import { createWebsiteTestOrderToken } from '@/lib/test-order-token';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const context = await getWebsiteAdminContext(request, { resource: 'orders', action: 'update' });
  if (context.error) {
    return jsonError(
      context.error === 'UNAUTHENTICATED' ? 'Please login.' : 'Access denied.',
      context.error === 'UNAUTHENTICATED' ? 401 : 403
    );
  }

  const token = createWebsiteTestOrderToken(context.companyId);
  if (!token) {
    return jsonError('Test checkout links are unavailable because server signing is not configured.', 503);
  }

  const expiresAt = new Date(Date.now() + 180_000).toISOString();
  // Keep the link on the same deployment: Preview stays read-only and cannot
  // accidentally send an internal test checkout to the live storefront.
  const deploymentHost = String(process.env.VERCEL_URL || '').trim();
  const baseUrl = deploymentHost ? `https://${deploymentHost}` : new URL(request.url).origin;
  const checkoutUrl = new URL('/cart', baseUrl);
  checkoutUrl.hash = new URLSearchParams({ pb_test_order: token }).toString();

  await audit(context.supabase, {
    companyId: context.companyId,
    userId: context.user.id,
    action: 'order.test_checkout_link_created',
    entityType: 'website_order_test_checkout',
    newData: { expires_at: expiresAt },
  });

  return Response.json({
    url: checkoutUrl.toString(),
    expires_in_seconds: 180,
  });
}
