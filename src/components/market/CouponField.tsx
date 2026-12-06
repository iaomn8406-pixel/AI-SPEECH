'use client';

import React, { useState } from 'react';
import { Ticket, Check, Loader2, X } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

/** خانة كوبون الخصم: بتتحقق من الكود وتعرض الخصم قبل الدفع */
export default function CouponField({
  target,
  amount,
  onChange,
}: {
  target: 'subscriptions' | 'bookings' | 'courses';
  amount: number; // بالجنيه
  onChange: (c: { code: string; discount: number } | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState<{ code: string; discount: number } | null>(null);
  const [error, setError] = useState('');

  const apply = async () => {
    if (!code.trim()) return;
    setBusy(true);
    setError('');
    const { data, error: err } = await AppStore.supabase!.rpc('preview_coupon', { p_code: code.trim(), p_target: target, p_amount: amount });
    setBusy(false);
    if (err) {
      setError(err.message.replace(/^.*?: /, ''));
      onChange(null);
      return;
    }
    const c = { code: code.trim().toUpperCase(), discount: Number(data) || 0 };
    setApplied(c);
    onChange(c);
  };

  const clear = () => {
    setApplied(null);
    setCode('');
    onChange(null);
  };

  if (applied) {
    return (
      <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm animate-pop-in">
        <span className="font-bold text-emerald-800 flex items-center gap-1.5">
          <Check className="w-4 h-4" /> {applied.code} — خصم {applied.discount.toLocaleString('ar-EG')} ج.م
        </span>
        <button type="button" onClick={clear} aria-label="إزالة الكوبون" className="p-1 text-emerald-700">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-bold text-indigo-600 flex items-center gap-1">
        <Ticket className="w-3.5 h-3.5" /> عندك كوبون خصم؟
      </button>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          dir="ltr"
          placeholder="كود الخصم"
          className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-mono uppercase"
        />
        <button type="button" onClick={apply} disabled={busy || !code.trim()} className="px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'تطبيق'}
        </button>
      </div>
      {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
    </div>
  );
}
