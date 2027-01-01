'use client';

import { usePathname } from 'next/navigation';
import { MessageCircle } from 'lucide-react';

const WHATSAPP_NUMBER = '919574652000';
const MESSAGE = 'Hi PinkBox, I need help with a product or order.';

export default function GlobalWhatsAppButton() {
  const pathname = usePathname();
  if (pathname?.startsWith('/admin')) return null;

  const href = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(MESSAGE);

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with PinkBox on WhatsApp"
      title="Chat with PinkBox"
      className="fixed bottom-5 right-5 z-[60] inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#25D366]/30"
    >
      <MessageCircle className="h-7 w-7" aria-hidden="true" />
    </a>
  );
}
