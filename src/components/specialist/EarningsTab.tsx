'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Wallet, CalendarCheck2, GraduationCap, Clock, CheckCircle2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import MiniChart from '@/components/admin/MiniChart';

interface Line {
  kind: 'booking' | 'course';
  at: string;
  gross: number;
  commission: number;
  paid: boolean;
  title: string;
}

const egp = (n: number) => `${Math.round(n).toLocaleString('ar-EG')} ج.م`;

/** أرباح الأخصائي: الجلسات اللي خلصت + الكورسات المدفوعة، العمولة، والصافي المستحق والمدفوع */
export default function EarningsTab() {
  const me = AppStore.getProfile()?.id;
  const [lines, setLines] = useState<Line[] | null>(null);

  useEffect(() => {
    const sb = AppStore.supabase;
    if (!sb || !me) return;
    Promise.all([
      sb.from('bookings').select('starts_at, price_egp, commission_egp, payout_status, status').eq('specialist_id', me).eq('status', 'completed').order('starts_at', { ascending: false }).limit(1000),
      sb.from('course_enrollments').select('created_at, amount, commission_egp, payout_status, status, courses!inner(title, specialist_id)').eq('courses.specialist_id', me).eq('status', 'active').limit(1000),
    ]).then(([b, c]) => {
      const out: Line[] = [
        ...((b.data as Array<{ starts_at: string; price_egp: number; commission_egp: number; payout_status: string }>) || []).map((x) => ({
          kind: 'booking' as const,
          at: x.starts_at,
          gross: Number(x.price_egp) || 0,
          commission: Number(x.commission_egp) || 0,
          paid: x.payout_status === 'paid',
          title: 'جلسة',
        })),
        ...((c.data as unknown as Array<{ created_at: string; amount: number; commission_egp: number; payout_status: string; courses: { title: string } }>) || []).map((x) => ({
          kind: 'course' as const,
          at: x.created_at,
          gross: Number(x.amount) || 0,
          commission: Number(x.commission_egp) || 0,
          paid: x.payout_status === 'paid',
          title: x.courses?.title || 'كورس',
        })),
      ].sort((x, y) => y.at.localeCompare(x.at));
      setLines(out);
    });
  }, [me]);

  if (!lines) return <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />;

  const month = new Date().toISOString().slice(0, 7);
  const thisMonth = lines.filter((l) => l.at.slice(0, 7) === month);
  const sum = (l: Line[], f: (x: Line) => number) => l.reduce((a, x) => a + f(x), 0);
  const unpaid = sum(lines.filter((l) => !l.paid), (x) => x.gross - x.commission);
  const paid = sum(lines.filter((l) => l.paid), (x) => x.gross - x.commission);
  // آخر 6 شهور
  const months = Array.from({ length: 6 }).map((_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    return { label: d.toLocaleDateString('ar-EG', { month: 'short' }), value: sum(lines.filter((l) => l.at.slice(0, 7) === key), (x) => x.gross - x.commission) };
  });

  const tiles = [
    { label: 'صافي الشهر ده', value: egp(sum(thisMonth, (x) => x.gross - x.commission)), icon: Wallet, cls: 'text-emerald-600 bg-emerald-50' },
    { label: 'جلسات خلصت الشهر ده', value: thisMonth.filter((l) => l.kind === 'booking').length.toLocaleString('ar-EG'), icon: CalendarCheck2, cls: 'text-indigo-600 bg-indigo-50' },
    { label: 'مستحق ليك (لسه ماتحولش)', value: egp(unpaid), icon: Clock, cls: 'text-amber-600 bg-amber-50' },
    { label: 'اتحول ليك', value: egp(paid), icon: CheckCircle2, cls: 'text-teal-600 bg-teal-50' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="bg-white rounded-2xl border border-gray-100 p-4">
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${t.cls}`}>
              <t.icon className="w-5 h-5" />
            </span>
            <p className="text-[11px] font-bold text-gray-500">{t.label}</p>
            <p className="text-lg sm:text-xl font-black text-gray-900">{t.value}</p>
          </div>
        ))}
      </div>

      <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
        <h3 className="font-black text-sm text-gray-900">صافي أرباحك آخر 6 شهور</h3>
        <MiniChart data={months} color="#10b981" format={(v) => egp(v)} />
        <p className="text-[11px] text-gray-500">الصافي = المبلغ ناقص عمولة المنصة. التحويل بيتم من الإدارة، ولو عندك سؤال كلّمنا.</p>
      </section>

      <section className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
        <h3 className="font-black text-sm text-gray-900 p-5 pb-3">آخر العمليات</h3>
        {lines.length === 0 ? (
          <p className="text-sm text-gray-500 px-5 pb-5">لسه مفيش جلسات خلصت أو كورسات اتباعت.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {lines.slice(0, 30).map((l, i) => (
              <div key={i} className="px-5 py-3 flex items-center gap-3 text-sm">
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${l.kind === 'booking' ? 'bg-indigo-50 text-indigo-600' : 'bg-violet-50 text-violet-600'}`}>
                  {l.kind === 'booking' ? <CalendarCheck2 className="w-4 h-4" /> : <GraduationCap className="w-4 h-4" />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-bold text-gray-900 truncate">{l.title}</span>
                  <span className="block text-[11px] text-gray-500">{new Date(l.at).toLocaleDateString('ar-EG', { dateStyle: 'medium' })}</span>
                </span>
                <span className="text-left shrink-0">
                  <span className="block font-black text-gray-900">{egp(l.gross - l.commission)}</span>
                  <span className={`block text-[10px] font-bold ${l.paid ? 'text-emerald-600' : 'text-amber-600'}`}>{l.paid ? 'اتحول' : 'مستحق'}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
