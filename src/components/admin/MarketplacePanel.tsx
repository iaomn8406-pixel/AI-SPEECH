'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, GraduationCap, Wallet, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { BOOKING_STATUS, getMyBookings, getMyEnrollments, setBookingStatus, setEnrollmentStatus } from '@/lib/market';
import type { Booking, Enrollment } from '@/types/models';

interface Payout {
  specialist_id: string;
  full_name: string;
  bookings_due: number;
  courses_due: number;
  commission_total: number;
  items: number;
}

/** الأدمن: تأكيد مدفوعات الحجوزات والكورسات + مستحقات الأخصائيين */
export default function MarketplacePanel() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');

  const load = useCallback(async () => {
    const [b, e, p] = await Promise.all([getMyBookings(), getMyEnrollments(), AppStore.supabase!.rpc('admin_payouts')]);
    setBookings(b);
    setEnrollments(e);
    setPayouts(
      ((p.data as Payout[]) || [])
        .map((x) => ({ ...x, bookings_due: Number(x.bookings_due), courses_due: Number(x.courses_due), commission_total: Number(x.commission_total), items: Number(x.items) }))
        .filter((x) => x.items > 0 || x.commission_total > 0)
    );
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const bAct = async (b: Booking, s: Booking['status']) => {
    try {
      await setBookingStatus(b.id, s, s === 'rejected' ? prompt('سبب الرفض:') || undefined : undefined);
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'خطأ');
    }
  };
  const eAct = async (e: Enrollment, s: Enrollment['status']) => {
    await setEnrollmentStatus(e.id, s);
    load();
  };
  const markPaid = async (p: Payout) => {
    if (!confirm(`تأكيد إنك حوّلت ${(p.bookings_due + p.courses_due).toLocaleString('ar-EG')} ج.م لـ ${p.full_name}؟`)) return;
    await AppStore.supabase!.rpc('admin_mark_paid', { p_specialist: p.specialist_id });
    load();
  };

  const shownB = (bookings || []).filter((b) => (filter === 'pending' ? b.status === 'pending' : true)).slice(0, 100);
  const shownE = enrollments.filter((e) => (filter === 'pending' ? e.status === 'pending' : true)).slice(0, 100);

  if (bookings === null) return <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />;

  return (
    <div className="space-y-6">
      <div className="inline-flex bg-white border border-gray-200 p-1 rounded-xl text-xs font-bold">
        <button type="button" onClick={() => setFilter('pending')} className={`px-4 py-2 rounded-lg ${filter === 'pending' ? 'bg-indigo-600 text-white' : ''}`}>
          بانتظار تأكيد الدفع
        </button>
        <button type="button" onClick={() => setFilter('all')} className={`px-4 py-2 rounded-lg ${filter === 'all' ? 'bg-indigo-600 text-white' : ''}`}>
          الكل
        </button>
      </div>

      <section className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
        <h3 className="p-4 border-b border-gray-100 font-black flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-emerald-600" /> حجوزات الجلسات ({shownB.length})
        </h3>
        {shownB.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-500">مفيش حاجة هنا.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {shownB.map((b) => {
              const [label, cls] = BOOKING_STATUS[b.status];
              return (
                <div key={b.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="text-sm min-w-0">
                    <p className="font-black">
                      {b.parent_name} ← {b.specialist_name}
                    </p>
                    <p className="text-xs text-gray-600">
                      {new Date(b.starts_at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' })} • {b.price_egp} ج.م (عمولة {b.commission_egp}) •{' '}
                      {b.payment_method || '—'} <span dir="ltr">{b.payment_reference || ''}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[11px] font-black px-2.5 py-1 rounded-full ${cls}`}>{label}</span>
                    {b.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => bAct(b, 'confirmed')} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" /> الدفع وصل
                        </button>
                        <button type="button" onClick={() => bAct(b, 'rejected')} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1">
                          <XCircle className="w-4 h-4" /> رفض
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
        <h3 className="p-4 border-b border-gray-100 font-black flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-indigo-600" /> اشتراكات الكورسات ({shownE.length})
        </h3>
        {shownE.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-500">مفيش حاجة هنا.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {shownE.map((e) => (
              <div key={e.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="text-sm">
                  <p className="font-black">
                    {e.user_name} ← {e.course_title}
                  </p>
                  <p className="text-xs text-gray-600">
                    {e.amount} ج.م (عمولة {e.commission_egp}) • {e.payment_method || '—'} <span dir="ltr">{e.payment_reference || ''}</span> • {e.status}
                  </p>
                </div>
                {e.status === 'pending' && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => eAct(e, 'active')} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                      الدفع وصل — فعّل
                    </button>
                    <button type="button" onClick={() => eAct(e, 'rejected')} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold">
                      رفض
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
        <h3 className="p-4 border-b border-gray-100 font-black flex items-center gap-2">
          <Wallet className="w-5 h-5 text-amber-500" /> مستحقات الأخصائيين (بعد خصم العمولة)
        </h3>
        {payouts.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-500">مفيش مستحقات.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {payouts.map((p) => (
              <div key={p.specialist_id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm">
                  <p className="font-black">{p.full_name}</p>
                  <p className="text-xs text-gray-600">
                    مستحق: <b>{(p.bookings_due + p.courses_due).toLocaleString('ar-EG')} ج.م</b> (جلسات {p.bookings_due} + كورسات {p.courses_due}) • عمولة المنصة الإجمالية:{' '}
                    {p.commission_total.toLocaleString('ar-EG')} ج.م
                  </p>
                </div>
                {p.items > 0 && (
                  <button type="button" onClick={() => markPaid(p)} className="px-4 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold shrink-0">
                    تم التحويل له
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
