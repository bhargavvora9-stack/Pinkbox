import { permanentRedirect } from 'next/navigation';

// Keep the historical catalogue URL working while consolidating SEO signals
// on the current /shop listing page.
export default function ProductsPage() {
  permanentRedirect('/shop');
}
