'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Clock, Loader2, CheckCircle2, X, LogIn } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { createBooking, getOpenSlots, type Slot } from '@/lib/market';
import CouponField from './CouponField';

/** حجز جلسة أونلاين مع الأخصائي (الأيام الجاية + المواعيد الفاضية) */
export default function BookingWidget({ specialistId, specialistName }: { specialistId: string; specialistName: string }) {
  const [days, setDays] = useState<Array<{ key: string; label: string; slots: Slot[] }> | null>(null);
  const [dayIdx, setDayIdx] = useState(0);
  const [picked, setPicked] = useState<Slot | null>(null);
  const profile = AppStore.getProfile();

  const load = () => getOpenSlots(specialistId).then(setDays).catch(() => setDays([]));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specialistId]);

  return (
    <section className="bg-white rounded-3xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4" data-reveal>
      <h2 className="font-black text-gray-900 flex items-center gap-2">
        <CalendarDays className="w-5 h-5 text-emerald-600" /> احجز جلسة أونلاين
      </h2>
      {days === null ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
        </div>
      ) : days.length === 0 ? (
        <p className="text-sm text-gray-500 bg-slate-50 rounded-2xl p-4">مفيش مواعيد متاحة خلال الأسبوعين الجايين. ابعت للأخصائي رسالة أو ارجع بعدين.</p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {days.map((d, i) => (
              <button
                key={d.key}
                type="button"
                onClick={() => {
                  setDayIdx(i);
                  setPicked(null);
                }}
                className={`shrink-0 px-4 py-2.5 rounded-2xl text-xs font-bold border transition-all ${i === dayIdx ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-white border-gray-200 hover:border-emerald-300'}`}
              >
                {d.label}
                <span className="block text-[10px] opacity-80">{d.slots.length} مواعيد</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {days[dayIdx]?.slots.map((s) => (
              <button
                key={s.iso}
                type="button"
                onClick={() => setPicked(s)}
                className={`py-2.5 rounded-xl text-sm font-bold border transition-all ${picked?.iso === s.iso ? 'bg-emerald-50 border-emerald-500 text-emerald-800 scale-105' : 'border-gray-200 hover:border-emerald-300'}`}
              >
                {s.label}
              </button>
            ))}
          </div>
          {picked && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 animate-pop-in">
              <p className="text-sm text-emerald-900 font-bold flex items-center gap-1.5">
                <Clock className="w-4 h-4" /> {days[dayIdx].label} • {picked.label} • {picked.minutes} دقيقة •{' '}
                {picked.price > 0 ? `${picked.price.toLocaleString('ar-EG')} ج.م` : 'مجاناً'}
              </p>
              {!profile ? (
                <Link href={`/login?next=/specialists/${specialistId}`} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-1.5">
                  <LogIn className="w-4 h-4" /> سجّل للحجز
                </Link>
              ) : profile.role !== 'parent' ? (
                <span className="text-xs text-gray-500">الحجز متاح لحسابات أولياء الأمور</span>
              ) : (
                <BookingConfirm slot={picked} specialistId={specialistId} specialistName={specialistName} onDone={() => (setPicked(null), load())} />
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function BookingConfirm({ slot, specialistId, specialistName, onDone }: { slot: Slot; specialistId: string; specialistName: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [childId, setChildId] = useState(AppStore.getActiveChild()?.id || '');
  const [notes, setNotes] = useState('');
  const [method, setMethod] = useState('InstaPay');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [coupon, setCoupon] = useState<{ code: string; discount: number } | null>(null);
  const finalPrice = Math.max(0, slot.price - (coupon?.discount || 0));
  const children = AppStore.getChildren();
  const instructions = AppStore.getSettings().payment_instructions;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (finalPrice > 0 && ref.trim().length < 3) return setError('اكتب رقم عملية التحويل');
    setBusy(true);
    setError('');
    try {
      const b = await createBooking({
        specialist_id: specialistId,
        starts_at: slot.iso,
        child_id: childId || null,
        notes: notes.trim() || undefined,
        payment_method: finalPrice > 0 ? method : undefined,
        payment_reference: finalPrice > 0 ? ref.trim() : undefined,
        coupon_code: coupon?.code,
      });
      setDone(b.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الحجز');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black">
        احجز الميعاد
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setOpen(false)}>
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[92dvh] overflow-y-auto animate-slide-up" onClick={(e) => e.stopPropagation()}>
            {done ? (
              <div className="text-center space-y-3 py-4">
                <CheckCircle2 className="w-14 h-14 mx-auto text-emerald-500" />
                <h3 className="text-lg font-black">{done === 'confirmed' ? 'تم تأكيد الحجز 🎉' : 'تم إرسال طلب الحجز'}</h3>
                <p className="text-sm text-gray-600">
                  {done === 'confirmed' ? 'هتلاقي زرار دخول الجلسة في صفحة حجوزاتك قبل الميعاد بربع ساعة.' : 'هنراجع التحويل ونأكد الحجز، وهيوصلك إشعار.'}
                </p>
                <Link href="/bookings" onClick={onDone} className="inline-block px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm">
                  حجوزاتي
                </Link>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-lg">تأكيد الحجز مع {specialistName}</h3>
                  <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <p className="text-sm text-gray-600">
                  {new Date(slot.iso).toLocaleString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })} •{' '}
                  {slot.minutes} دقيقة • <b>{slot.price > 0 ? `${slot.price.toLocaleString('ar-EG')} ج.م` : 'مجاناً'}</b>
                </p>
                {children.length > 0 && (
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-gray-700">الجلسة لمين؟</span>
                    <select value={childId} onChange={(e) => setChildId(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm">
                      {children.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.avatar} {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="ملاحظة للأخصائي (اختياري)" className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
                {slot.price > 0 && (
                  <>
                    <CouponField target="bookings" amount={slot.price} onChange={setCoupon} />
                    {coupon && <p className="text-sm font-black text-emerald-700">المطلوب بعد الخصم: {finalPrice.toLocaleString('ar-EG')} ج.م</p>}
                  </>
                )}
                {finalPrice > 0 && (
                  <>
                    {instructions && <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 whitespace-pre-wrap">{instructions}</div>}
                    <div className="grid grid-cols-2 gap-2">
                      <select value={method} onChange={(e) => setMethod(e.target.value)} className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm">
                        {['InstaPay', 'فودافون كاش', 'اتصالات كاش', 'أورنج كاش', 'تحويل بنكي'].map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                      <input value={ref} onChange={(e) => setRef(e.target.value)} dir="ltr" placeholder="رقم العملية" className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
                    </div>
                  </>
                )}
                {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
                <button type="submit" disabled={busy} className="w-full py-3 rounded-xl bg-emerald-600 text-white font-black text-sm disabled:opacity-60 flex items-center justify-center gap-2">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />} تأكيد الحجز
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
