'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, Loader2, RefreshCw, TrendingUp, TrendingDown, Minus, Star, Home, Lightbulb, Stethoscope, Trophy, Target } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

interface Weekly {
  id: string;
  week_start: string;
  refer: boolean;
  created_at: string;
  stats: {
    active_days: number;
    missions_done: number;
    words: number;
    accuracy: number | null;
    accuracy_last_week: number | null;
    sessions: number;
    stars: number;
    voice?: Array<{ word: string; first: number; last: number }>;
  };
  report: { headline?: string; wins?: string[]; focus?: string[]; home_activities?: string[]; tip?: string; referral_reason?: string; flags?: string[] };
}

/**
 * التقرير الأسبوعي الذكي: بيتعمل لوحده أول ما ولي الأمر يفتح لوحته في الأسبوع الجديد.
 * readOnly = عرض الأخصائي (بيشوف آخر تقرير اتعمل بس).
 */
export default function WeeklyReportCard({ childId, childName, readOnly = false }: { childId: string; childName: string; readOnly?: boolean }) {
  const [w, setW] = useState<Weekly | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const enabled = AppStore.getSettings().parent_features?.weekly_report !== false;

  const load = useCallback(
    async (force = false) => {
      setErr('');
      if (readOnly) {
        const { data } = (await AppStore.supabase?.from('weekly_reports').select('*').eq('child_id', childId).order('week_start', { ascending: false }).limit(1).maybeSingle()) || { data: null };
        return setW((data as Weekly) || null);
      }
      setBusy(true);
      const res = await fetch('/api/ai/weekly-report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ childId, force }) }).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      setBusy(false);
      if (!res || !res.ok) {
        setErr(j.error || 'تعذر عمل التقرير دلوقتي');
        return setW((cur) => (cur === undefined ? null : cur));
      }
      setW(j.report || null);
    },
    [childId, readOnly]
  );

  useEffect(() => {
    if (!enabled) return;
    const t = setTimeout(() => load(false), 0);
    return () => clearTimeout(t);
  }, [load, enabled]);

  if (!enabled) return null;

  const s = w?.stats;
  const r = w?.report || {};
  const delta = s && s.accuracy != null && s.accuracy_last_week != null ? s.accuracy - s.accuracy_last_week : null;

  return (
    <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-teal-600 shrink-0" /> تقرير الأسبوع{readOnly ? ` — ${childName}` : ''}
          </h2>
          {w && <p className="text-[11px] text-gray-500">أسبوع {new Date(w.week_start).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })} • اتعمل {new Date(w.created_at).toLocaleDateString('ar-EG', { weekday: 'long' })}</p>}
        </div>
        {!readOnly && w && (
          <button type="button" onClick={() => load(true)} disabled={busy} aria-label="حدّث التقرير" className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 shrink-0 disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      {w === undefined || (busy && !w) ? (
        <div className="flex items-center gap-2 text-sm text-gray-500 py-6 justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-teal-600" /> بنجهّز تقرير {childName}...
        </div>
      ) : !w ? (
        <p className="text-sm text-gray-500 py-2">{err || (readOnly ? 'لسه مفيش تقرير أسبوعي للطفل ده.' : 'أول ما يبدأ يتدرب هيظهر تقرير أسبوعه هنا.')}</p>
      ) : (
        <>
          {r.headline && <p className="text-base sm:text-lg font-black text-gray-900 leading-relaxed">{r.headline}</p>}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tile label="أيام تدريب" value={`${s!.active_days.toLocaleString('ar-EG')} / ٧`} />
            <Tile label="كلمات اتدرب عليها" value={s!.words.toLocaleString('ar-EG')} />
            <Tile
              label="دقة النطق"
              value={s!.accuracy == null ? '—' : `${s!.accuracy.toLocaleString('ar-EG')}%`}
              extra={
                delta == null ? null : (
                  <span className={`text-[11px] font-black flex items-center gap-0.5 ${delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-rose-600' : 'text-gray-500'}`}>
                    {delta > 0 ? <TrendingUp className="w-3.5 h-3.5" /> : delta < 0 ? <TrendingDown className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                    {delta > 0 ? '+' : ''}
                    {delta.toLocaleString('ar-EG')}
                  </span>
                )
              }
            />
            <Tile label="نجوم" value={s!.stars.toLocaleString('ar-EG')} icon={<Star className="w-4 h-4 fill-amber-400 text-amber-500" />} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {!!r.wins?.length && <List title="اتحسن في" icon={<Trophy className="w-4 h-4 text-amber-500" />} items={r.wins} tone="bg-amber-50 border-amber-100" />}
            {!!r.focus?.length && <List title="يركز على" icon={<Target className="w-4 h-4 text-rose-500" />} items={r.focus} tone="bg-rose-50 border-rose-100" />}
          </div>
          {!!r.home_activities?.length && <List title="أنشطة سهلة في البيت الأسبوع ده" icon={<Home className="w-4 h-4 text-teal-600" />} items={r.home_activities} tone="bg-teal-50 border-teal-100" numbered />}

          {!!s!.voice?.length && (
            <div className="rounded-2xl border border-gray-100 p-3">
              <p className="text-xs font-black text-gray-700 mb-2">صوتي قبل وبعد</p>
              <div className="flex flex-wrap gap-2">
                {s!.voice!.map((v) => (
                  <span key={v.word} className={`px-2.5 py-1 rounded-full text-xs font-bold ${v.last > v.first ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                    {v.word}: {v.first.toLocaleString('ar-EG')}% ← {v.last.toLocaleString('ar-EG')}%
                  </span>
                ))}
              </div>
            </div>
          )}

          {r.tip && (
            <p className="text-sm font-bold text-gray-700 flex items-start gap-2">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" /> {r.tip}
            </p>
          )}

          {w.refer && !readOnly && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <Stethoscope className="w-8 h-8 text-indigo-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-black text-gray-900 text-sm">ننصحك تستشير أخصائي تخاطب</p>
                <p className="text-xs text-gray-600 leading-relaxed mt-0.5">{r.referral_reason}</p>
              </div>
              <Link href="/specialists" className="shrink-0 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold text-center">
                شوف الأخصائيين
              </Link>
            </div>
          )}
          {readOnly && !!r.flags?.length && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              <p className="font-black">علامات لاحظها النظام:</p>
              {r.flags.map((f) => (
                <p key={f}>• {f}</p>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Tile({ label, value, extra, icon }: { label: string; value: string; extra?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-slate-50 border border-gray-100 p-3">
      <p className="text-[11px] font-bold text-gray-500">{label}</p>
      <p className="text-lg font-black text-gray-900 flex items-center gap-1.5">
        {icon}
        {value} {extra}
      </p>
    </div>
  );
}

function List({ title, icon, items, tone, numbered }: { title: string; icon: React.ReactNode; items: string[]; tone: string; numbered?: boolean }) {
  return (
    <div className={`rounded-2xl border p-3 ${tone}`}>
      <p className="text-xs font-black text-gray-800 flex items-center gap-1.5 mb-1.5">
        {icon} {title}
      </p>
      <ul className="space-y-1">
        {items.slice(0, 5).map((x, i) => (
          <li key={i} className="text-sm text-gray-700 leading-relaxed flex gap-1.5">
            <span className="shrink-0 text-gray-400">{numbered ? `${(i + 1).toLocaleString('ar-EG')}.` : '•'}</span> {x}
          </li>
        ))}
      </ul>
    </div>
  );
}
