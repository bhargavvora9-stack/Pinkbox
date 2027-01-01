import { permanentRedirect } from 'next/navigation';

const POLICY_DESTINATIONS = {
  shipping: '/pages/shipping-policy',
  'shipping-policy': '/pages/shipping-policy',
  returns: '/pages/refund-policy',
  return: '/pages/refund-policy',
  refunds: '/pages/refund-policy',
  refund: '/pages/refund-policy',
  'refund-policy': '/pages/refund-policy',
  privacy: '/pages/privacy-policy',
  'privacy-policy': '/pages/privacy-policy',
  terms: '/pages/terms-conditions',
  'terms-of-service': '/pages/terms-conditions',
  'terms-conditions': '/pages/terms-conditions',
};

export default async function PolicyRedirect({ params }) {
  const { slug = [] } = await params;
  const segments = (Array.isArray(slug) ? slug : [slug])
    .map((part) => String(part || '').trim().toLowerCase())
    .filter(Boolean);
  const joinedPath = segments.join('/');
  const lastSegment = segments.at(-1) || 'shipping';
  const destination = POLICY_DESTINATIONS[joinedPath]
    || POLICY_DESTINATIONS[lastSegment]
    || '/pages/' + segments.join('-');

  permanentRedirect(destination);
}
