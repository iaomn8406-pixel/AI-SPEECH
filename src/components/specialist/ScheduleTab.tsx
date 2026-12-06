'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Plus, Trash2, Video, Loader2, Check, X, MessageCircle, Power } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { BOOKING_STATUS, WEEKDAYS, canJoinCall, deleteAvailability, getAvailability, getMyBookings, saveAvailability, setBookingStatus } from '@/lib/market';
import type { Availability, Booking } from '@/types/models';

/** الأخصائي: مواعيده الأسبوعية + الحجوزات */
export default function ScheduleTab({ onLocked }: { onLocked: () => void }) {
  const me = AppStore.getProfile()!;
  const [slots, setSlots] = useState<Availability[] | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [form, setForm] = useState({ weekday: 0, start_time: '16:00', end_time: '20:00', slot_minutes: 45, price_egp: 300 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = AppStore.canUse('spec_bookings');

  const load = () => {
    getAvailability(me.id).then(setSlots);
    getMyBookings().then((b) => setBookings(b.filter((x) => x.specialist_id === me.id)));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowed) return onLocked();
    setBusy(true);
    setError('');
    try {
      await saveAvailability({ ...form, specialist_id: me.id });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };

  const act = async (b: Booking, status: Booking['status']) => {
    const reason = status === 'cancelled' || status === 'rejected' ? prompt('السبب (هيوصل لولي الأمر):') || undefined : undefined;
    try {
      await setBookingStatus(b.id, status, reason);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'خطأ');
    }
  };

  const now = Date.now();
  const upcoming = (bookings || []).filter((b) => ['pending', 'confirmed'].includes(b.status)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = (bookings || []).filter((b) => !upcoming.includes(b)).slice(0, 20);
  const input = 'px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm w-full';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <section className="lg:col-span-2 bg-white rounded-3xl border border-gray-200 p-5 space-y-4 h-fit" data-reveal>
        <h2 className="font-black text-gray-900 flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-emerald-600" /> مواعيدك الأسبوعية
        </h2>
        <p className="text-xs text-gray-500">أولياء الأمور بيحجزوا من المواعيد دي (بتوقيت القاهرة). الجلسة بتكون فيديو جوه المنصة.</p>
        <form onSubmit={add} className="grid grid-cols-2 gap-2">
          <select value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })} className={`${input} col-span-2`}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            من
            <input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className={input} />
          </label>
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            إلى
            <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className={input} />
          </label>
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            مدة الجلسة (دقيقة)
            <input type="number" min={15} max={180} step={5} value={form.slot_minutes} onChange={(e) => setForm({ ...form, slot_minutes: Number(e.target.value) })} className={input} />
          </label>
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            السعر (ج.م) — 0 = مجاني
            <input type="number" min={0} value={form.price_egp} onChange={(e) => setForm({ ...form, price_egp: Number(e.target.value) })} className={input} />
          </label>
          <button type="submit" disabled={busy} className="col-span-2 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60">
            <Plus className="w-4 h-4" /> إضافة الميعاد
          </button>
        </form>
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        <p className="text-[11px] text-gray-400">المنصة بتاخد عمولة من الجلسات المدفوعة، والباقي بيتحول لك.</p>
        <div className="space-y-2">
          {slots === null ? (
            <Loader2 className="w-5 h-5 animate-spin text-emerald-600 mx-auto" />
          ) : slots.length === 0 ? (
            <p className="text-sm text-gray-500">لسه مضفتش مواعيد.</p>
          ) : (
            slots.map((s) => (
              <div key={s.id} className={`flex items-center justify-between gap-2 p-3 rounded-2xl border ${s.is_active ? 'border-gray-100' : 'border-dashed opacity-50'}`}>
                <span className="text-sm">
                  <b>{WEEKDAYS[s.weekday]}</b> {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}
                  <span className="block text-xs text-gray-500">
                    {s.slot_minutes} دقيقة • {s.price_egp > 0 ? `${s.price_egp} ج.م` : 'مجاني'}
                  </span>
                </span>
                <span className="flex gap-1">
                  <button type="button" title={s.is_active ? 'إيقاف' : 'تفعيل'} onClick={async () => (await saveAvailability({ id: s.id, is_active: !s.is_active }), load())} className="p-2 rounded-lg bg-slate-100">
                    <Power className="w-4 h-4" />
                  </button>
                  <button type="button" aria-label="حذف" onClick={async () => confirm('حذف الميعاد؟') && (await deleteAvailability(s.id), load())} className="p-2 rounded-lg bg-rose-50 text-rose-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="lg:col-span-3 space-y-3" data-reveal>
        <h2 className="font-black text-gray-900">الحجوزات الجاية ({upcoming.length})</h2>
        {bookings === null ? (
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600 mx-auto" />
        ) : upcoming.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white rounded-3xl p-6 text-center border border-dashed">مفيش حجوزات جاية.</p>
        ) : (
          upcoming.map((b) => <BookingRow key={b.id} b={b} onAct={act} now={now} />)
        )}
        {past.length > 0 && (
          <>
            <h2 className="font-black text-gray-900 pt-3">السابقة</h2>
            {past.map((b) => (
              <BookingRow key={b.id} b={b} onAct={act} now={now} />
            ))}
          </>
        )}
      </section>
    </div>
  );
}

function BookingRow({ b, onAct, now }: { b: Booking; onAct: (b: Booking, s: Booking['status']) => void; now: number }) {
  const [label, cls] = BOOKING_STATUS[b.status];
  const started = now >= new Date(b.starts_at).getTime();
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 card-lift">
      <div className="min-w-0">
        <p className="font-black text-sm text-gray-900">
          {b.parent_name} {b.child_name && <span className="text-gray-500 font-bold">• {b.child_name}</span>}
        </p>
        <p className="text-xs text-gray-600">
          {new Date(b.starts_at).toLocaleString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })} •{' '}
          {b.price_egp > 0 ? `${b.price_egp} ج.م (صافي ${(b.price_egp - b.commission_egp).toLocaleString('ar-EG')})` : 'مجاني'}
        </p>
        {b.notes && <p className="text-xs text-gray-500 mt-0.5">📝 {b.notes}</p>}
        <span className={`inline-block mt-1 text-[10px] font-black px-2 py-0.5 rounded-full ${cls}`}>{label}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {canJoinCall(b) && (
          <Link href={`/call/${b.id}`} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black flex items-center gap-1 animate-pulse-soft">
            <Video className="w-4 h-4" /> دخول
          </Link>
        )}
        <Link href={`/messages?to=${b.parent_id}`} className="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold flex items-center gap-1">
          <MessageCircle className="w-3.5 h-3.5" />
        </Link>
        {b.status === 'pending' && (
          <button type="button" onClick={() => onAct(b, 'rejected')} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1">
            <X className="w-3.5 h-3.5" /> رفض
          </button>
        )}
        {b.status === 'confirmed' && started && (
          <button type="button" onClick={() => onAct(b, 'completed')} className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center gap-1">
            <Check className="w-3.5 h-3.5" /> اكتملت
          </button>
        )}
        {b.status === 'confirmed' && (
          <button type="button" onClick={() => onAct(b, 'cancelled')} className="px-3 py-2 rounded-xl text-rose-600 text-xs font-bold">
            إلغاء
          </button>
        )}
      </div>
    </div>
  );
}
