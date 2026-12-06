'use client';

import React, { useEffect, useState } from 'react';
import { Gift, Copy, Check, Share2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

interface Ref {
  code: string;
  joined: number;
  paid: number;
  rewards: Array<{ code: string; percent: number; used: boolean; expires_at: string }>;
}

/** ادعُ صديق: رابط دعوة + مكافأة لما المدعو يشترك */
export default function ReferralCard() {
  const [data, setData] = useState<Ref | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const pct = AppStore.getSettings();

  useEffect(() => {
    AppStore.supabase?.rpc('my_referrals').then(({ data: d }) => setData(d as Ref));
  }, []);
  if (!data?.code) return null;

  const link = typeof window !== 'undefined' ? `${window.location.origin}/register?ref=${data.code}` : '';
  const copy = (t: string) => {
    navigator.clipboard?.writeText(t);
    setCopied(t);
    setTimeout(() => setCopied(null), 1500);
  };
  const share = () => {
    const text = `جرّب منصة نُطق لتأهيل نطق الأطفال بالذكاء الاصطناعي 👇\n${link}`;
    if (navigator.share) navigator.share({ title: 'نُطق', text, url: link }).catch(() => undefined);
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <section className="bg-gradient-to-l from-amber-50 to-pink-50 rounded-3xl border border-amber-200 p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-2xl bg-white text-amber-500 flex items-center justify-center shadow-sm shrink-0 animate-soft-bounce">
          <Gift className="w-6 h-6" />
        </span>
        <div>
          <h2 className="font-black text-gray-900">ادعُ صحابك واكسب خصم</h2>
          <p className="text-xs text-gray-600 leading-relaxed">
            لما حد يسجل برابطك ويشترك في أي باقة مدفوعة، هيوصلك كوبون خصم {pct.referral_reward_percent ? `${pct.referral_reward_percent}%` : ''} على اشتراكك الجاي.
          </p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <code dir="ltr" className="flex-1 min-w-0 truncate px-3 py-2.5 rounded-xl bg-white border border-amber-200 text-xs text-gray-700">
          {link}
        </code>
        <div className="flex gap-2">
          <button type="button" onClick={() => copy(link)} className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold flex items-center justify-center gap-1.5">
            {copied === link ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} نسخ
          </button>
          <button type="button" onClick={share} className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5">
            <Share2 className="w-4 h-4" /> مشاركة
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-2xl bg-white p-3">
          <p className="text-2xl font-black text-gray-900">{data.joined}</p>
          <p className="text-[11px] font-bold text-gray-500">سجّلوا برابطك</p>
        </div>
        <div className="rounded-2xl bg-white p-3">
          <p className="text-2xl font-black text-emerald-600">{data.paid}</p>
          <p className="text-[11px] font-bold text-gray-500">اشتركوا</p>
        </div>
      </div>
      {data.rewards.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-black text-gray-700">كوبوناتك</p>
          {data.rewards.map((r) => (
            <div key={r.code} className={`flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border ${r.used ? 'opacity-50' : 'border-emerald-200'}`}>
              <span className="text-sm font-bold">
                <span dir="ltr" className="font-mono">{r.code}</span> — خصم {r.percent}% {r.used ? '(اتستخدم)' : `• لحد ${new Date(r.expires_at).toLocaleDateString('ar-EG')}`}
              </span>
              {!r.used && (
                <button type="button" onClick={() => copy(r.code)} className="text-xs font-bold text-emerald-700">
                  {copied === r.code ? 'اتنسخ' : 'نسخ'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
