import { permanentRedirect } from 'next/navigation';

export default function AboutRedirect() {
  permanentRedirect('/pages/about-us');
}
