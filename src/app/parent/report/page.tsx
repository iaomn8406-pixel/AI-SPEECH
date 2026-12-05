'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Printer, ArrowRight, Lock } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { computeBadges, computeStreak, dayKey } from '@/lib/progress/streak';

const LEVELS: Array<[string, string]> = [
  ['pronunciation_level', 'النطق'],
  ['speech_level', 'الكلام'],
  ['comprehension_level', 'الفهم'],
  ['communication_level', 'التواصل'],
  ['reading_level', 'القراءة'],
  ['social_level', 'اجتماعي'],
];

/** تقرير أسبوعي قابل للطباعة / الحفظ PDF (العربي بيظهر صح لأن المتصفح هو اللي بيطبع) */
export default function WeeklyReportPage() {
  useStoreVersion();
  const [childId, setChildId] = useState<string | null>(null);
  useEffect(() => {
    setChildId(new URLSearchParams(window.location.search).get('child'));
  }, []);

  const child = AppStore.getChildren().find((c) => c.id === childId) || AppStore.getActiveChild();
  const allowed = AppStore.canUse('weekly_report') || AppStore.canUse('progress_reports');

  if (!child) {
    return <p className="p-8 text-center text-sm text-gray-500">لا يوجد طفل.</p>;
  }
  if (!allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
        <div className="bg-white rounded-3xl p-8 max-w-md text-center space-y-3 shadow-xl">
          <Lock className="w-10 h-10 mx-auto text-indigo-600" />
          <h1 className="font-black text-lg">التقارير متاحة في الباقات المدفوعة</h1>
          <Link href="/pricing" className="inline-block px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">
            عرض الباقات
          </Link>
        </div>
      </div>
    );
  }

  const results = AppStore.getSessionResults(child.id);
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86400000);
  const week = results.filter((r) => new Date(r.completed_at) >= weekAgo);
  const avg = week.length ? Math.round(week.reduce((a, r) => a + r.accuracy_percentage, 0) / week.length) : 0;
  const minutes = Math.round(week.reduce((a, r) => a + (r.duration_seconds || 0), 0) / 60);
  const streak = computeStreak(results);
  const badges = computeBadges(results).filter((b) => b.earned);
  const goals = AppStore.getGoals(child.id);

  // نشاط آخر 7 أيام (عدد الجلسات في كل يوم)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getTime() - (6 - i) * 86400000);
    const key = dayKey(d);
    return { label: d.toLocaleDateString('ar-EG', { weekday: 'short' }), count: results.filter((r) => dayKey(r.completed_at) === key).length };
  });
  const maxCount = Math.max(1, ...days.map((d) => d.count));

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white py-6 px-3 print:p-0">
      <div className="max-w-3xl mx-auto mb-4 flex items-center justify-between gap-2 print:hidden">
        <Link href="/parent" className="text-sm font-bold text-gray-600 flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> رجوع
        </Link>
        <button type="button" onClick={() => window.print()} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2">
          <Printer className="w-4 h-4" /> طباعة / حفظ PDF
        </button>
      </div>

      <article className="max-w-3xl mx-auto bg-white rounded-3xl print:rounded-none shadow-xl print:shadow-none p-6 sm:p-10 space-y-6 text-gray-900">
        <header className="flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-xs font-bold text-indigo-600">تقرير نُطق الأسبوعي</p>
            <h1 className="text-2xl font-black mt-1">
              {child.avatar} {child.name}
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              من {weekAgo.toLocaleDateString('ar-EG')} إلى {now.toLocaleDateString('ar-EG')}
            </p>
          </div>
          <p className="text-3xl font-black text-indigo-600">نُطق</p>
        </header>

        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          {[
            ['جلسات الأسبوع', week.length],
            ['دقائق التدريب', minutes],
            ['متوسط الدقة', `${avg}%`],
            ['السلسلة الحالية', `${streak.current} 🔥`],
          ].map(([l, v]) => (
            <div key={String(l)} className="rounded-2xl border p-3">
              <p className="text-[11px] text-gray-500 font-bold">{l}</p>
              <p className="text-xl font-black">{v}</p>
            </div>
          ))}
        </section>

        <section>
          <h2 className="font-black mb-3">النشاط اليومي</h2>
          <div className="flex items-end gap-2 h-32 border-b pb-1">
            {days.map((d) => (
              <div key={d.label} className="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                <span className="text-[10px] font-bold text-gray-500">{d.count || ''}</span>
                <div className="w-full rounded-t-lg bg-indigo-500 print:bg-indigo-500" style={{ height: `${(d.count / maxCount) * 100}%`, minHeight: d.count ? 6 : 2 }} />
              </div>
            ))}
          </div>
          <div className="flex gap-2 mt-1">
            {days.map((d) => (
              <span key={d.label} className="flex-1 text-center text-[10px] text-gray-500">
                {d.label}
              </span>
            ))}
          </div>
        </section>

        <section>
          <h2 className="font-black mb-3">مستوى المهارات (من 5)</h2>
          <div className="space-y-2">
            {LEVELS.map(([k, label]) => {
              const v = Number((child as unknown as Record<string, number>)[k]) || 1;
              return (
                <div key={k} className="flex items-center gap-3 text-sm">
                  <span className="w-20 shrink-0 font-bold">{label}</span>
                  <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${(v / 5) * 100}%` }} />
                  </div>
                  <span className="w-8 text-center font-black">{v}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="font-black mb-2">جلسات الأسبوع</h2>
          {week.length === 0 ? (
            <p className="text-sm text-amber-700">مفيش جلسات الأسبوع ده.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {week.map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5">{r.session_title_ar}</td>
                    <td className="py-1.5 text-gray-500 text-xs">{new Date(r.completed_at).toLocaleDateString('ar-EG')}</td>
                    <td className="py-1.5 font-black text-left">{r.accuracy_percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {goals.length > 0 && (
          <section>
            <h2 className="font-black mb-2">الأهداف العلاجية</h2>
            <ul className="text-sm space-y-1">
              {goals.map((g) => (
                <li key={g.id}>
                  • {g.title_ar} — <b>{g.progress_percentage}%</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        {badges.length > 0 && (
          <section>
            <h2 className="font-black mb-2">الشارات</h2>
            <p className="text-sm">{badges.map((b) => `${b.icon} ${b.title}`).join('   ')}</p>
          </section>
        )}

        {child.specialist_notes && (
          <section className="rounded-2xl bg-emerald-50 print:bg-white print:border p-4">
            <h2 className="font-black mb-1 text-emerald-800">ملاحظات الأخصائي</h2>
            <p className="text-sm whitespace-pre-wrap">{child.specialist_notes}</p>
          </section>
        )}
      </article>
    </div>
  );
}
