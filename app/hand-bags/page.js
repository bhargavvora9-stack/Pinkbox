import { permanentRedirect } from 'next/navigation';

export const metadata = {
  title: 'Shop PinkBox Products',
  description: 'Browse the products currently available at PinkBox.',
  alternates: { canonical: '/shop' },
};

export default function HandBagsPage() {
  permanentRedirect('/shop');
}
