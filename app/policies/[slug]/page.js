import { notFound, permanentRedirect } from 'next/navigation';

const POLICY_DESTINATIONS = {
  shipping: '/pages/shipping-policy',
  returns: '/pages/refund-policy',
  privacy: '/pages/privacy-policy',
  terms: '/pages/terms-conditions',
};

export default async function PolicyRedirect({ params }) {
  const { slug } = await params;
  const destination = POLICY_DESTINATIONS[String(slug || '').toLowerCase()];
  if (!destination) notFound();
  permanentRedirect(destination);
}
