'use client';

import React from 'react';
import Link from 'next/link';
import { CalendarCheck, ClipboardList, PlayCircle, RefreshCw } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import type { Child } from '@/types/models';

/** خطة الـ 4 أسابيع: الأسبوع الحالي + مهام يومية يعلّم عليها ولي الأمر */
export default function PlanCard({ child }: { child: Child }) {
  const plan = AppStore.getPlan(child.id);

  if (!plan) {
    return (
      <div className="relative overflow-hidden bg-gradient-to-l from-indigo-700 via-purple-700 to-pink-600 text-white rounded-3xl p-5 sm:p-7 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <ClipboardList className="w-6 h-6" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="font-black text-lg sm:text-xl">خطوة أولى مهمة: حدد مستوى {child.name}</p>
            <p className="text-sm text-white/85 leading-relaxed">
              أسئلة بسيطة ليك + ألعاب قصيرة لـ {child.name} (5 دقايق). بعدها المنصة والمساعد الذكي هيعرفوا حالته ويوجهوك للجلسات والفيديوهات اللي تناسبه.
            </p>
          </div>
        </div>
        <Link href={`/parent/assessment?child=${child.id}`} className="px-6 py-3 rounded-xl bg-[#ffffff] text-[#0C6B62] text-sm font-black text-center shrink-0 shadow">
          ابدأ تحديد المستوى
        </Link>
      </div>
    );
  }

  const daysIn = Math.floor((Date.now() - new Date(plan.created_at).getTime()) / 86400000);
  const weekIdx = Math.min(3, Math.floor(daysIn / 7));
  const week = plan.plan.weeks[weekIdx];
  const finished = daysIn >= 28;
  const sessions = (week?.session_ids || []).map((id) => AppStore.getSessionById(id)).filter(Boolean);
  const todayKey = new Date().toISOString().slice(0, 10);

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-xs p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-indigo-600 flex items-center gap-1">
            <CalendarCheck className="w-4 h-4" /> خطة {child.name} — الأسبوع {weekIdx + 1} من 4
          </p>
          <h3 className="font-black text-lg text-gray-900 mt-1">{week?.focus}</h3>
          {week?.goal && <p className="text-xs text-gray-500">الهدف: {week.goal}</p>}
        </div>
        <Link href={`/parent/assessment?child=${child.id}`} className="text-xs font-bold text-gray-500 flex items-center gap-1 shrink-0" title="تقييم جديد">
          <RefreshCw className="w-3.5 h-3.5" /> {finished ? 'تقييم جديد' : 'إعادة'}
        </Link>
      </div>

      <div className="flex gap-1">
        {plan.plan.weeks.map((w, i) => (
          <div key={w.week} className={`h-1.5 flex-1 rounded-full ${i < weekIdx ? 'bg-emerald-500' : i === weekIdx ? 'bg-indigo-500' : 'bg-gray-200'}`} />
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-black text-gray-700">مهام النهارده</p>
        {(week?.daily_activities || []).map((a, i) => {
          const key = `${todayKey}-w${weekIdx + 1}-${i}`;
          const done = Boolean(plan.progress?.[key]);
          return (
            <label key={key} className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition-colors ${done ? 'bg-emerald-50 border-emerald-200' : 'border-gray-100 hover:bg-slate-50'}`}>
              <input type="checkbox" checked={done} onChange={() => AppStore.togglePlanTask(plan.id, key)} className="mt-0.5 w-5 h-5 accent-emerald-600 shrink-0" />
              <span className={`text-sm ${done ? 'line-through text-gray-500' : 'text-gray-800'}`}>{a}</span>
            </label>
          );
        })}
      </div>

      {sessions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {sessions.map((s) => (
            <Link key={s!.id} href={`/sessions/${s!.id}`} className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center gap-1.5">
              <PlayCircle className="w-4 h-4" /> {s!.title_ar}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
