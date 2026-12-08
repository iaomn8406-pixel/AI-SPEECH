'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X, Copy, Check, ArrowLeft } from 'lucide-react';
import { useStoreVersion } from '@/lib/store/use-store';
import { AppStore } from '@/lib/store/app-store';
import { PROMO_STYLES, dismissed, loadMyPromos, type Promo } from './PromoBanner';

const SEEN_KEY = 'nutq-promo-popup-seen';
// الطفل بيتدرب أو في مكالمة، أو صفحات الدخول: مفيش بوب أب
const HIDDEN = /^\/(admin|call\/|sessions\/[^/]+|homework\/|login|register|forgot-password|reset-password)/;

function seenToday(id: string) {
  try {
    const m = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') as Record<string, string>;
    return m[id] === new Date().toDateString();
  } catch {
    return true;
  }
}
function markSeen(id: string) {
  try {
    const m = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') as Record<string, string>;
    m[id] = new Date().toDateString();
    localStorage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(Object.entries(m).slice(-30))));
  } catch {
    /* */
  }
}

/**
 * بوب أب العرض: بيظهر مرة في اليوم لكل عرض، وبيختفي لوحده بعد الثواني اللي الأدمن حددها،
 * والعميل يقدر يقفله بنفسه. لو وقف عليه بالماوس أو لمسه العداد بيقف.
 */
export default function PromoPopup({ preview, onDone }: { preview?: Promo; onDone?: () => void } = {}) {
  const { ready } = useStoreVersion();
  const pathname = usePathname() || '/';
  const [promo, setPromo] = useState<Promo | null>(preview || null);
  const [closing, setClosing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [copied, setCopied] = useState(false);
  const tried = useRef(false);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => {
      setPromo(null);
      setClosing(false);
      onDone?.();
    }, 260);
  }, [onDone]);

  useEffect(() => {
    if (preview || !ready || tried.current || HIDDEN.test(pathname) || !AppStore.isLoggedIn()) return;
    tried.current = true;
    let t: ReturnType<typeof setTimeout>;
    loadMyPromos().then((list) => {
      const hidden = dismissed();
      const p = list.find((x) => (x.display === 'popup' || x.display === 'both') && !hidden.includes(x.id) && !seenToday(x.id));
      if (!p) return;
      t = setTimeout(() => {
        markSeen(p.id);
        setPromo(p);
      }, 1800);
    });
    return () => clearTimeout(t);
  }, [ready, pathname, preview]);

  useEffect(() => {
    if (!promo) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [promo, close]);

  if (!promo) return null;
  const s = PROMO_STYLES[promo.style] || PROMO_STYLES.teal;
  const secs = Math.min(60, Math.max(3, promo.popup_seconds || 8));
  const external = promo.cta_link?.startsWith('https://');
  const ctaCls = 'nutq-promo-cta !py-2.5 !px-4 !text-sm flex-1';
  const ctaText = (
    <>
      {promo.cta_label || 'استفيد من العرض'} <ArrowLeft className="w-4 h-4" />
    </>
  );

  return (
    <div className="fixed z-[105] inset-x-3 top-[calc(4.5rem+env(safe-area-inset-top))] sm:inset-x-auto sm:top-auto sm:bottom-6 sm:left-20 lg:left-24 sm:w-[380px] pointer-events-none" role="dialog" aria-live="polite" aria-labelledby="nutq-promo-pop-title">
      <section
        className={`pointer-events-auto relative overflow-hidden rounded-3xl text-white shadow-2xl ${closing ? 'nutq-promo-pop-out' : 'nutq-promo-pop-in'}`}
        style={{ background: s.bg, boxShadow: `0 24px 50px -20px ${s.btn}` }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
      >
        <span aria-hidden className="absolute -top-16 -left-12 w-48 h-48 rounded-full opacity-30 blur-3xl" style={{ background: s.glow }} />
        <div className="relative p-4 sm:p-5 space-y-2.5">
          <div className="flex items-start gap-2 pl-9">
            {promo.badge && <span className="text-[11px] font-black bg-white/20 px-2.5 py-1 rounded-full border border-white/25">{promo.badge}</span>}
          </div>
          <h2 id="nutq-promo-pop-title" className="text-lg sm:text-xl font-black leading-snug [text-wrap:balance]">
            {promo.title}
          </h2>
          {promo.body && <p className="text-sm text-white/90 leading-relaxed line-clamp-3">{promo.body}</p>}
          <div className="flex items-stretch gap-2 pt-1">
            {promo.coupon_code && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(promo.coupon_code!);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  } catch {
                    /* */
                  }
                }}
                aria-label={`انسخ كود الخصم ${promo.coupon_code}`}
                className="flex items-center gap-2 px-3 rounded-2xl border-2 border-dashed border-white/60 bg-white/10 hover:bg-white/20 font-black tracking-wider"
                dir="ltr"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {promo.coupon_code}
              </button>
            )}
            {promo.cta_link &&
              (external ? (
                <a href={promo.cta_link} target="_blank" rel="noopener noreferrer" onClick={close} className={ctaCls} style={{ color: s.btn }}>
                  {ctaText}
                </a>
              ) : (
                <Link href={promo.cta_link} onClick={close} className={ctaCls} style={{ color: s.btn }}>
                  {ctaText}
                </Link>
              ))}
          </div>
        </div>
        {/* عداد الاختفاء */}
        <div className="h-1 bg-black/15">
          <div key={promo.id} className="nutq-promo-timer h-full bg-white/80 origin-right" style={{ animationDuration: `${secs}s`, animationPlayState: paused ? 'paused' : 'running' }} onAnimationEnd={close} />
        </div>
        <button type="button" onClick={close} aria-label="إغلاق العرض" className="absolute top-3 left-3 w-8 h-8 rounded-full bg-black/20 hover:bg-black/35 flex items-center justify-center">
          <X className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
}
