'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { X, Copy, Check, Clock, Sparkles, ArrowLeft, ChevronRight, ChevronLeft } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

export interface Promo {
  id: string;
  title: string;
  body: string | null;
  badge: string | null;
  coupon_code: string | null;
  cta_label: string | null;
  cta_link: string | null;
  style: PromoStyle;
  ends_at: string | null;
  display?: 'banner' | 'popup' | 'both';
  popup_seconds?: number;
}

/** طلب واحد للعروض في الصفحة (البانر والبوب أب بيشاركوه) */
let cache: Promise<Promo[]> | null = null;
let cacheAt = 0;
export function loadMyPromos(): Promise<Promo[]> {
  const sb = AppStore.supabase;
  if (!sb || !AppStore.isLoggedIn() || AppStore.isAdmin()) return Promise.resolve([]);
  if (!cache || Date.now() - cacheAt > 60_000) {
    cacheAt = Date.now();
    cache = Promise.resolve(sb.rpc('my_promo_banners')).then(({ data }) => (data as Promo[]) || []).catch(() => []);
  }
  return cache;
}
export type PromoStyle = 'teal' | 'coral' | 'ocean' | 'gold' | 'night';

/** ألوان ثابتة (inline) عشان تفضل نفسها في الدارك واللايت، والنص أبيض واضح عليها */
export const PROMO_STYLES: Record<PromoStyle, { label: string; bg: string; glow: string; btn: string }> = {
  teal: { label: 'تيل (الهوية)', bg: 'linear-gradient(120deg,#0A5C54 0%,#0E8478 45%,#18A999 100%)', glow: '#5EEAD4', btn: '#0A5C54' },
  coral: { label: 'مرجاني', bg: 'linear-gradient(120deg,#C2410C 0%,#E8553A 45%,#FF7A59 100%)', glow: '#FED7AA', btn: '#B43D22' },
  ocean: { label: 'أزرق', bg: 'linear-gradient(120deg,#1E3A8A 0%,#1D4ED8 50%,#0EA5E9 100%)', glow: '#BAE6FD', btn: '#1E3A8A' },
  gold: { label: 'دهبي', bg: 'linear-gradient(120deg,#7C2D12 0%,#B45309 45%,#D97706 100%)', glow: '#FDE68A', btn: '#7C2D12' },
  night: { label: 'ليلي', bg: 'linear-gradient(120deg,#0F172A 0%,#312E81 55%,#6D28D9 100%)', glow: '#C4B5FD', btn: '#312E81' },
};

function daysLeft(end: string | null) {
  if (!end) return null;
  const ms = new Date(end).getTime() - Date.now();
  if (ms <= 0) return null;
  const d = Math.ceil(ms / 86_400_000);
  return d <= 1 ? 'آخر يوم!' : d === 2 ? 'باقي يومين' : d <= 10 ? `باقي ${d.toLocaleString('ar-EG')} أيام` : `لحد ${new Date(end).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })}`;
}

const DISMISS_KEY = 'nutq-promo-dismissed';
export function dismissed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DISMISS_KEY) || '[]');
  } catch {
    return [];
  }
}

/** شكل البانر نفسه (بيتستخدم في لوحة العميل وفي معاينة الأدمن) */
export function PromoCard({ p, onClose, nav }: { p: Promo; onClose?: () => void; nav?: React.ReactNode }) {
  const s = PROMO_STYLES[p.style] || PROMO_STYLES.teal;
  const [copied, setCopied] = useState(false);
  // الوقت الباقي بيتحسب في المتصفح بس (مش وقت الـ prerender)
  const [left, setLeft] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setLeft(daysLeft(p.ends_at)), 0);
    return () => clearTimeout(t);
  }, [p.ends_at]);
  const external = p.cta_link?.startsWith('https://');

  const copy = async () => {
    if (!p.coupon_code) return;
    try {
      await navigator.clipboard.writeText(p.coupon_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* */
    }
  };

  const cta = p.cta_link ? (
    external ? (
      <a href={p.cta_link} target="_blank" rel="noopener noreferrer" className="nutq-promo-cta" style={{ color: s.btn }}>
        {p.cta_label || 'استفيد من العرض'} <ArrowLeft className="w-4 h-4" />
      </a>
    ) : (
      <Link href={p.cta_link} className="nutq-promo-cta" style={{ color: s.btn }}>
        {p.cta_label || 'استفيد من العرض'} <ArrowLeft className="w-4 h-4" />
      </Link>
    )
  ) : null;

  return (
    <section className="nutq-promo relative overflow-hidden rounded-3xl text-white shadow-xl isolate" style={{ background: s.bg, boxShadow: `0 18px 40px -18px ${s.btn}` }} aria-label={`عرض: ${p.title}`}>
      {/* زخرفة خفيفة */}
      <span aria-hidden className="nutq-promo-orb absolute -top-20 -left-16 w-64 h-64 rounded-full opacity-30 blur-3xl -z-10" style={{ background: s.glow }} />
      <span aria-hidden className="absolute -bottom-24 right-1/3 w-72 h-72 rounded-full opacity-20 blur-3xl -z-10" style={{ background: '#ffffff' }} />
      <svg aria-hidden className="absolute inset-0 w-full h-full -z-10 opacity-[0.12]" preserveAspectRatio="none">
        <defs>
          <pattern id={`dots-${p.id}`} width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.4" fill="#fff" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#dots-${p.id})`} />
      </svg>
      <Sparkles aria-hidden className="nutq-promo-spark absolute top-5 left-[38%] w-5 h-5 text-white/50 hidden sm:block" />

      <div className={`relative p-5 sm:p-7 lg:p-8 ${nav ? 'pb-14 lg:pb-12' : ''} flex flex-col lg:flex-row lg:items-center gap-5 lg:gap-8`}>
        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 pl-10">
            {p.badge && <span className="text-[11px] sm:text-xs font-black bg-white/20 backdrop-blur px-3 py-1 rounded-full border border-white/25">{p.badge}</span>}
            {left && (
              <span className="text-[11px] sm:text-xs font-black bg-black/20 px-3 py-1 rounded-full flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {left}
              </span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl lg:text-[1.75rem] font-black leading-snug [text-wrap:balance] drop-shadow-sm">{p.title}</h2>
          {p.body && <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-2xl [text-wrap:pretty]">{p.body}</p>}
        </div>

        {(p.coupon_code || cta) && (
          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-stretch gap-2.5 shrink-0 lg:min-w-56 lg:ml-8">
            {p.coupon_code && (
              <button
                type="button"
                onClick={copy}
                className="group flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border-2 border-dashed border-white/60 bg-white/10 hover:bg-white/20 transition-colors"
                aria-label={`انسخ كود الخصم ${p.coupon_code}`}
              >
                <span className="text-right">
                  <span className="block text-[10px] font-bold text-white/80">كود الخصم</span>
                  <span className="block font-black text-lg tracking-widest" dir="ltr">
                    {p.coupon_code}
                  </span>
                </span>
                <span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}</span>
              </button>
            )}
            {cta}
          </div>
        )}
      </div>

      {nav}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="إخفاء العرض" className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/15 hover:bg-black/30 flex items-center justify-center transition-colors">
          <X className="w-4 h-4" />
        </button>
      )}
    </section>
  );
}

/** بانرات العروض اللي تخص العميل الحالي (الأدمن بيعملها من «النمو والتحليلات» ← «العروض والبانرات») */
export default function PromoBanners({ className = '' }: { className?: string }) {
  const [list, setList] = useState<Promo[]>([]);
  const [i, setI] = useState(0);

  useEffect(() => {
    loadMyPromos().then((data) => {
      const hidden = dismissed();
      setList(data.filter((p) => (p.display || 'banner') !== 'popup' && !hidden.includes(p.id)));
    });
  }, []);

  // لو أكتر من عرض: بيتقلبوا لوحدهم كل 7 ثواني
  useEffect(() => {
    if (list.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % list.length), 7000);
    return () => clearInterval(t);
  }, [list.length]);

  if (!list.length) return null;
  const idx = Math.min(i, list.length - 1);
  const p = list[idx];

  const close = () => {
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify([...dismissed(), p.id].slice(-50)));
    } catch {
      /* */
    }
    setList((l) => l.filter((x) => x.id !== p.id));
    setI(0);
  };

  const nav =
    list.length > 1 ? (
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 lg:left-auto lg:translate-x-0 lg:right-8 flex items-center gap-1.5">
        <button type="button" aria-label="العرض اللي قبله" onClick={() => setI((idx - 1 + list.length) % list.length)} className="w-7 h-7 rounded-full bg-black/15 hover:bg-black/30 flex items-center justify-center">
          <ChevronRight className="w-4 h-4" />
        </button>
        {list.map((x, n) => (
          <button key={x.id} type="button" aria-label={`عرض ${n + 1}`} onClick={() => setI(n)} className={`h-2 rounded-full transition-all ${n === idx ? 'w-6 bg-white' : 'w-2 bg-white/50'}`} />
        ))}
        <button type="button" aria-label="العرض اللي بعده" onClick={() => setI((idx + 1) % list.length)} className="w-7 h-7 rounded-full bg-black/15 hover:bg-black/30 flex items-center justify-center">
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>
    ) : null;

  return (
    <div className={`${className} ${list.length > 1 ? 'pb-1' : ''}`}>
      <div key={p.id} className="nutq-promo-enter">
        <PromoCard p={p} onClose={close} nav={nav} />
      </div>
    </div>
  );
}
