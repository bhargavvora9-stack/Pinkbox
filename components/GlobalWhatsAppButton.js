'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircle } from 'lucide-react';

const MESSAGE = 'Hi PinkBox, I need help with a product or order.';

function normalizeWhatsAppNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return '';
}

export default function GlobalWhatsAppButton() {
  const pathname = usePathname();
  const [whatsappNumber, setWhatsappNumber] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/storefront/settings', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (active) setWhatsappNumber(normalizeWhatsAppNumber(data?.settings?.whatsapp_number));
      })
      .catch(() => {
        if (active) setWhatsappNumber('');
      });
    return () => { active = false; };
  }, []);

  if (pathname?.startsWith('/admin') || !whatsappNumber) return null;

  const href = 'https://wa.me/' + whatsappNumber + '?text=' + encodeURIComponent(MESSAGE);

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
