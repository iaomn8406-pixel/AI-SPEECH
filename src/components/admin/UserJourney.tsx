'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Globe, UserPlus, Baby, Target, PlayCircle, Bot, Crown, CalendarDays, Bug, Eye } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { sourceLabel } from '@/lib/analytics/labels';

interface Journey {
  first_visit: { at: string; source: string; campaign: string | null; path: string; device: string | null } | null;
  visits: number;
  events: Array<{ at: string; type: string; text: string }>;
}

const ICONS: Record<string, { icon: typeof Globe; cls: string }> = {
  signup: { icon: UserPlus, cls: 'bg-indigo-50 text-indigo-600' },
  child: { icon: Baby, cls: 'bg-pink-50 text-pink-600' },
  placement: { icon: Target, cls: 'bg-amber-50 text-amber-600' },
  session: { icon: PlayCircle, cls: 'bg-emerald-50 text-emerald-600' },
  consult: { icon: Bot, cls: 'bg-violet-50 text-violet-600' },
  subscription: { icon: Crown, cls: 'bg-yellow-50 text-yellow-700' },
  booking: { icon: CalendarDays, cls: 'bg-sky-50 text-sky-600' },
  issue: { icon: Bug, cls: 'bg-rose-50 text-rose-600' },
};
const fmt = (d: string) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

/** خط سير العميل: جه منين، وعمل إيه خطوة بخطوة */
export default function UserJourney({ userId }: { userId: string }) {
  const [j, setJ] = useState<Journey | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    AppStore.supabase!.rpc('admin_user_journey', { p_user: userId }).then(({ data, error }) => {
      if (error) setErr(error.message.includes('does not exist') ? 'شغّل supabase/schema.sql الأول عشان الرحلة تشتغل.' : error.message);
      else setJ(data as Journey);
    });
  }, [userId]);

  if (err) return <p className="text-sm font-bold text-rose-600">{err}</p>;
  if (!j) return <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <div className="p-3 rounded-2xl bg-slate-50 border border-gray-100">
          <p className="text-[11px] font-bold text-gray-500 flex items-center gap-1">
            <Globe className="w-3.5 h-3.5" /> جه منين أول مرة
          </p>
          <p className="font-black text-gray-900">{j.first_visit ? sourceLabel(j.first_visit.source) : 'مش معروف'}</p>
          {j.first_visit && (
            <p className="text-[11px] text-gray-500">
              {fmt(j.first_visit.at)} • <span dir="ltr">{j.first_visit.path}</span>
              {j.first_visit.campaign ? ` • حملة ${j.first_visit.campaign}` : ''}
            </p>
          )}
        </div>
        <div className="p-3 rounded-2xl bg-slate-50 border border-gray-100">
          <p className="text-[11px] font-bold text-gray-500 flex items-center gap-1">
            <Eye className="w-3.5 h-3.5" /> صفحات اتفتحت
          </p>
          <p className="font-black text-gray-900">{j.visits.toLocaleString('ar-EG')}</p>
          {j.first_visit?.device && <p className="text-[11px] text-gray-500">من {j.first_visit.device === 'mobile' ? 'موبايل' : j.first_visit.device === 'tablet' ? 'تابلت' : 'كمبيوتر'}</p>}
        </div>
      </div>

      {j.events.length === 0 ? (
        <p className="text-sm text-gray-500">لسه مفيش خطوات.</p>
      ) : (
        <ol className="relative space-y-3 pr-1">
          <span className="absolute top-2 bottom-2 right-[1.05rem] w-px bg-gray-200" aria-hidden />
          {j.first_visit && (
            <li className="relative flex items-start gap-3">
              <span className="relative z-10 w-9 h-9 rounded-xl flex items-center justify-center bg-slate-100 text-slate-600 shrink-0">
                <Globe className="w-4 h-4" />
              </span>
              <span className="pt-1">
                <span className="block text-sm font-bold text-gray-900">أول زيارة من {sourceLabel(j.first_visit.source)}</span>
                <span className="block text-[11px] text-gray-500">{fmt(j.first_visit.at)}</span>
              </span>
            </li>
          )}
          {j.events.map((e, i) => {
            const I = ICONS[e.type] || ICONS.signup;
            return (
              <li key={i} className="relative flex items-start gap-3">
                <span className={`relative z-10 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${I.cls}`}>
                  <I.icon className="w-4 h-4" />
                </span>
                <span className="pt-1 min-w-0">
                  <span className="block text-sm font-bold text-gray-900 break-words">{e.text}</span>
                  <span className="block text-[11px] text-gray-500">{fmt(e.at)}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
