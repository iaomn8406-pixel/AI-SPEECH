'use client';

import React, { useState } from 'react';
import { Bell, MessageCircle, Mail, Save, CheckCircle2, Lock } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';

/** تفضيلات التذكير: واتساب يومي + تقرير أسبوعي على الإيميل */
export default function NotificationPrefsCard() {
  useStoreVersion();
  const p = AppStore.getProfile();
  const [phone, setPhone] = useState(p?.phone || '');
  const [wa, setWa] = useState(Boolean(p?.notify_whatsapp));
  const [email, setEmail] = useState(p?.notify_email !== false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  if (!p || p.role !== 'parent') return null;

  const waAllowed = AppStore.getEntitlement('whatsapp_reminders').allowed;
  const reportAllowed = AppStore.getEntitlement('weekly_report').allowed;

  const save = async () => {
    setError('');
    const digits = phone.replace(/[^\d]/g, '');
    if (wa && digits.length < 10) return setError('اكتب رقم واتساب صحيح عشان التذكير يوصلك.');
    try {
      await AppStore.updateProfile({ phone: phone.trim() || null, notify_whatsapp: wa, notify_email: email });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
    }
  };

  const Toggle = ({ on, set, disabled }: { on: boolean; set: (v: boolean) => void; disabled?: boolean }) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => set(!on)}
      className={`w-11 h-6 rounded-full relative transition-colors shrink-0 disabled:opacity-40 ${on ? 'bg-emerald-500' : 'bg-gray-300'}`}
    >
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'right-0.5' : 'right-[22px]'}`} />
    </button>
  );

  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-4">
      <h2 className="font-black text-gray-900 flex items-center gap-2">
        <Bell className="w-5 h-5 text-indigo-600" /> التذكيرات والتقارير
      </h2>

      <div className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-slate-50">
        <div className="min-w-0">
          <p className="font-bold text-sm flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4 text-emerald-600" /> تذكير يومي على واتساب
            {!waAllowed && <Lock className="w-3.5 h-3.5 text-gray-400" />}
          </p>
          <p className="text-xs text-gray-500">رسالة كل يوم الساعة 5 العصر لو طفلك لسه متدربش، وفيها عدد أيام السلسلة.</p>
          {!waAllowed && (
            <a href="/pricing" className="text-xs font-bold text-indigo-600">
              متاحة في الباقات المدفوعة
            </a>
          )}
        </div>
        <Toggle on={wa && waAllowed} set={setWa} disabled={!waAllowed} />
      </div>

      <div className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-slate-50">
        <div className="min-w-0">
          <p className="font-bold text-sm flex items-center gap-1.5">
            <Mail className="w-4 h-4 text-indigo-600" /> تقرير أسبوعي على الإيميل
            {!reportAllowed && <Lock className="w-3.5 h-3.5 text-gray-400" />}
          </p>
          <p className="text-xs text-gray-500">كل جمعة: ملخص تقدم طفلك ورابط تقرير تقدر تطبعه أو تحفظه PDF.</p>
          {!reportAllowed && (
            <a href="/pricing" className="text-xs font-bold text-indigo-600">
              متاحة في الباقات المدفوعة
            </a>
          )}
        </div>
        <Toggle on={email && reportAllowed} set={setEmail} disabled={!reportAllowed} />
      </div>

      <label className="block space-y-1 max-w-sm">
        <span className="text-xs font-bold text-gray-700">رقم الواتساب</span>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm text-right" />
      </label>
      {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
      <button type="button" onClick={save} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm flex items-center gap-2">
        {saved ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />} {saved ? 'اتحفظ' : 'حفظ'}
      </button>
    </section>
  );
}
