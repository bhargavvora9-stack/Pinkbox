import { permanentRedirect } from 'next/navigation';

export default function ContactRedirect() {
  permanentRedirect('/pages/contact-us');
}
