'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { AppStore } from '@/lib/store/app-store';
import { BOOKING_STATUS, canJoinCall, getMyBookings, setBookingStatus } from '@/lib/market';
import type { Booking } from '@/types/models';
import { CalendarDays, Video, MessageCircle, Star, Loader2, Search } from 'lucide-react';

export default function BookingsPage() {
  const [list, setList] = useState<Booking[] | null>(null);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [error, setError] = useState('');
  const me = AppStore.getProfile();

  const load = () => getMyBookings().then(setList).catch(() => setList([]));
  useEffect(() => {
    load();
    const t = setInterval(load, 60000); // زرار دخول الجلسة بيظهر لوحده قبل الميعاد
    return () => clearInterval(t);
  }, []);

  const now = Date.now();
  const shown = (list || []).filter((b) =>
    tab === 'upcoming' ? new Date(b.ends_at).getTime() > now - 30 * 60000 && ['pending', 'confirmed'].includes(b.status) : !(new Date(b.ends_at).getTime() > now - 30 * 60000 && ['pending', 'confirmed'].includes(b.status))
  );
  if (tab === 'upcoming') shown.sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const cancel = async (b: Booking) => {
    if (!confirm('إلغاء الحجز؟')) return;
    setError('');
    try {
      await setBookingStatus(b.id, 'cancelled', 'ألغاه ولي الأمر');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الإلغاء');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-2xl sm:text-3xl font-black text-gray-900 flex items-center gap-2">
            <CalendarDays className="w-7 h-7 text-emerald-600" /> حجوزاتي
          </h1>
          <Link href="/specialists" className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center gap-1.5 justify-center">
            <Search className="w-4 h-4" /> احجز مع أخصائي
          </Link>
        </div>
        <div className="inline-flex bg-white border border-gray-200 p-1 rounded-xl text-sm font-bold">
          {(['upcoming', 'past'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`px-5 py-2 rounded-lg ${tab === t ? 'bg-emerald-600 text-white' : 'text-gray-600'}`}>
              {t === 'upcoming' ? 'الجاية' : 'السابقة'}
            </button>
          ))}
        </div>
        {error && <p className="text-sm font-bold text-rose-600">{error}</p>}
        {list === null ? (
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600 mx-auto" />
        ) : shown.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">مفيش حجوزات هنا.</p>
        ) : (
          <div className="space-y-3">
            {shown.map((b) => {
              const [label, cls] = BOOKING_STATUS[b.status];
              const other = me?.id === b.specialist_id ? b.parent_name : b.specialist_name;
              const otherId = me?.id === b.specialist_id ? b.parent_id : b.specialist_id;
              return (
                <div key={b.id} className="bg-white rounded-3xl border border-gray-200 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 card-lift" data-reveal>
                  <div className="min-w-0 space-y-1">
                    <p className="font-black text-gray-900">
                      {other} {b.child_name ? <span className="text-gray-500 font-bold text-sm">• {b.child_name}</span> : null}
                    </p>
                    <p className="text-sm text-gray-600">
                      {new Date(b.starts_at).toLocaleString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}
                    </p>
                    <p className="text-xs text-gray-500">
                      {b.price_egp > 0 ? `${b.price_egp.toLocaleString('ar-EG')} ج.م` : 'مجاني'} <span className={`mr-2 px-2 py-0.5 rounded-full font-black ${cls}`}>{label}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canJoinCall(b) && (
                      <Link href={`/call/${b.id}`} className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-black flex items-center gap-1.5 animate-pulse-soft">
                        <Video className="w-4 h-4" /> دخول الجلسة
                      </Link>
                    )}
                    <Link href={`/messages?to=${otherId}`} className="px-3 py-2.5 rounded-xl bg-slate-100 text-sm font-bold flex items-center gap-1.5">
                      <MessageCircle className="w-4 h-4" /> رسالة
                    </Link>
                    {b.status === 'completed' && me?.id === b.parent_id && (
                      <Link href={`/specialists/${b.specialist_id}`} className="px-3 py-2.5 rounded-xl bg-amber-50 text-amber-700 text-sm font-bold flex items-center gap-1.5">
                        <Star className="w-4 h-4" /> قيّم
                      </Link>
                    )}
                    {['pending', 'confirmed'].includes(b.status) && me?.id === b.parent_id && (
                      <button type="button" onClick={() => cancel(b)} className="px-3 py-2.5 rounded-xl text-rose-600 text-sm font-bold">
                        إلغاء
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
