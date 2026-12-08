'use client';

import React from 'react';
import { Phone } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { SOCIALS, safeUrl, telHref, DEFAULT_CONTACT } from '@/lib/site/contact';
import { toWhatsAppNumber } from '@/lib/payments/manual';
import { SocialIcon, WhatsAppIcon } from './BrandIcons';

/** أيقونات السوشيال + واتساب + اتصال في الفوتر — اللي الأدمن مضافهوش مابيظهرش */
export default function FooterSocials() {
  useStoreVersion();
  const c = AppStore.getSettings().contact || DEFAULT_CONTACT;
  const socials = SOCIALS.map((s) => ({ ...s, href: safeUrl(c.socials?.[s.key]) })).filter((s) => s.href);
  const wa = toWhatsAppNumber(c.whatsapp || '');
  const tel = telHref(c.phone || '');
  if (!socials.length && wa.length < 10 && !tel) return null;

  const cls = 'w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition-all hover:-translate-y-0.5 hover:text-white';
  return (
    <div className="space-y-2.5">
      <p className="text-xs font-extrabold text-white">تابعنا وتواصل معانا</p>
      <div className="flex flex-wrap gap-2">
        {socials.map((s) => (
          <a
            key={s.key}
            href={s.href!}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={s.label}
            title={s.label}
            className={`${cls} hover:border-transparent hover:bg-(--brand) ${s.key === 'snapchat' ? 'hover:text-black' : ''} ${s.color === '#000000' ? 'hover:ring-1 hover:ring-slate-500' : ''}`}
            style={{ ['--brand' as string]: s.color }}
          >
            <SocialIcon name={s.key} className="w-[18px] h-[18px]" />
          </a>
        ))}
        {wa.length >= 10 && (
          <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" aria-label="واتساب" title="واتساب" className={`${cls} hover:bg-[#25D366] hover:border-transparent`}>
            <WhatsAppIcon className="w-[18px] h-[18px]" />
          </a>
        )}
        {tel && (
          <a href={tel} aria-label="اتصل بينا" title={`اتصل بينا: ${c.phone}`} className={`${cls} hover:bg-[#12968A] hover:border-transparent`}>
            <Phone className="w-[18px] h-[18px]" />
          </a>
        )}
      </div>
      {tel && (
        <a href={tel} className="inline-block text-xs text-slate-400 hover:text-white" dir="ltr">
          {c.phone}
        </a>
      )}
    </div>
  );
}
