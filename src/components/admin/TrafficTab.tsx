'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Eye, Users, MousePointerClick, UserPlus, ArrowDown, Info } from 'lucide-react';
import MiniChart from '@/components/admin/MiniChart';
import SchemaNotice from '@/components/admin/SchemaNotice';
import { AppStore } from '@/lib/store/app-store';
import { deviceLabel, pageLabel, sourceLabel } from '@/lib/analytics/labels';

interface Traffic {
  totals: { views: number; visitors: number; sessions: number };
  daily: Array<{ day: string; views: number; visitors: number }>;
  sources: Array<{ source: string; visitors: number }>;
  pages: Array<{ path: string; views: number }>;
  devices: Array<{ device: string; visitors: number }>;
  countries: Array<{ country: string; visitors: number }>;
  browsers: Array<{ browser: string; os: string; visitors: number }>;
}
interface Funnel {
  visitors: number;
  parent: Array<{ step: string; n: number }>;
  specialist: Array<{ step: string; n: number }>;
}

const COUNTRIES: Record<string, string> = { EG: 'مصر', SA: 'السعودية', AE: 'الإمارات', KW: 'الكويت', QA: 'قطر', JO: 'الأردن', US: 'أمريكا', GB: 'بريطانيا', DE: 'ألمانيا', '??': 'مش معروف' };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** الزيارات: جم منين، فتحوا إيه، على أنهي جهاز + رحلة العميل من التسجيل للاشتراك */
export default function TrafficTab() {
  const [days, setDays] = useState(30);
  const [t, setT] = useState<Traffic | null>(null);
  const [f, setF] = useState<Funnel | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    const sb = AppStore.supabase!;
    Promise.all([sb.rpc('admin_traffic', { p_days: days }), sb.rpc('admin_funnel', { p_days: days })]).then(([a, b]) => {
      const e = a.error || b.error;
      if (e) return setErr(e.message);
      setErr('');
      setT(a.data as Traffic);
      setF(b.data as Funnel);
    });
  }, [days]);

  if (err) return <SchemaNotice error={err} what="قسم الزيارات" />;
  if (!t || !f) return <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />;

  const signups = (f.parent[0]?.n || 0) + (f.specialist[0]?.n || 0);
  const label = (d: string) => new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
  const kpis = [
    { label: 'زوار (أشخاص مختلفين)', value: t.totals.visitors.toLocaleString('ar-EG'), icon: Users, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'مرات فتح الصفحات', value: t.totals.views.toLocaleString('ar-EG'), icon: Eye, color: 'text-sky-600 bg-sky-50' },
    { label: 'زيارات (جلسات تصفح)', value: t.totals.sessions.toLocaleString('ar-EG'), icon: MousePointerClick, color: 'text-amber-600 bg-amber-50' },
    { label: 'نسبة الزوار اللي سجلوا', value: `${pct(signups, t.totals.visitors)}%`, icon: UserPlus, color: 'text-emerald-600 bg-emerald-50' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex bg-white border border-gray-200 p-1 rounded-xl text-xs font-bold">
          {[7, 30, 90].map((d) => (
            <button key={d} type="button" onClick={() => {
                if (d === days) return;
                setT(null);
                setF(null);
                setDays(d);
              }} className={`px-4 py-2 rounded-lg ${days === d ? 'bg-slate-900 text-white' : 'text-gray-600'}`}>
              آخر {d} يوم
            </button>
          ))}
        </div>
        <p className="text-[11px] text-gray-500 flex items-center gap-1">
          <Info className="w-3.5 h-3.5" /> الأدمن مابيتحسبش. الزائر بيتعرف برقم عشوائي في متصفحه من غير أي بيانات شخصية.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white rounded-2xl border border-gray-100 p-4">
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${k.color}`}>
              <k.icon className="w-5 h-5" />
            </span>
            <p className="text-[11px] font-bold text-gray-500">{k.label}</p>
            <p className="text-xl font-black text-gray-900">{k.value}</p>
          </div>
        ))}
      </div>

      <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
        <h3 className="font-black text-sm text-gray-900">الزوار كل يوم</h3>
        {t.daily.length === 0 ? <p className="text-sm text-gray-500">لسه مفيش زيارات متسجلة.</p> : <MiniChart data={t.daily.map((d) => ({ label: label(d.day), value: Number(d.visitors) }))} color="#12968A" />}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Bars title="الزوار جم منين" hint="حسب أول زيارة لكل زائر" items={t.sources.map((s) => [sourceLabel(s.source), s.visitors])} color="bg-indigo-500" />
        <Bars title="أكتر الصفحات اللي اتفتحت" items={t.pages.map((p) => [pageLabel(p.path), p.views])} color="bg-sky-500" />
        <Bars title="الأجهزة" items={t.devices.map((d) => [deviceLabel(d.device), d.visitors])} color="bg-amber-500" />
        <Bars title="الدول" items={t.countries.map((c) => [COUNTRIES[c.country] || c.country, c.visitors])} color="bg-emerald-500" />
      </div>
      <Bars title="المتصفحات وأنظمة التشغيل" items={t.browsers.map((b) => [`${b.browser} • ${b.os}`, b.visitors])} color="bg-violet-500" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <FunnelCard title="رحلة ولي الأمر" visitors={f.visitors} steps={f.parent} color="from-indigo-500 to-indigo-600" />
        <FunnelCard title="رحلة الأخصائي" visitors={f.visitors} steps={f.specialist} color="from-pink-500 to-pink-600" />
      </div>
      <p className="text-[11px] text-gray-500">
        الرحلة بتحسب الحسابات اللي اتسجلت في الفترة دي بس. خط سير أي عميل لوحده (جه منين وعمل إيه خطوة بخطوة) من «المستخدمين» ← «إدارة» ← «الرحلة».
      </p>
    </div>
  );
}

function Bars({ title, hint, items, color }: { title: string; hint?: string; items: Array<[string, number]>; color: string }) {
  const max = Math.max(1, ...items.map(([, v]) => Number(v)));
  const total = items.reduce((a, [, v]) => a + Number(v), 0);
  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
      <div>
        <h3 className="font-black text-sm text-gray-900">{title}</h3>
        {hint && <p className="text-[11px] text-gray-500">{hint}</p>}
      </div>
      {items.length === 0 && <p className="text-sm text-gray-500">لسه مفيش بيانات.</p>}
      {items.map(([k, v]) => (
        <div key={k} className="flex items-center gap-3 text-sm">
          <span className="w-28 sm:w-40 shrink-0 truncate font-bold text-gray-700" title={k}>
            {k}
          </span>
          <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
            <div className={`h-full ${color} rounded-full transition-[width] duration-700`} style={{ width: `${(Number(v) / max) * 100}%` }} />
          </div>
          <span className="w-20 text-left font-black text-gray-900 whitespace-nowrap">
            {Number(v).toLocaleString('ar-EG')} <span className="text-[10px] font-bold text-gray-400">{pct(Number(v), total)}%</span>
          </span>
        </div>
      ))}
    </section>
  );
}

export function FunnelCard({ title, visitors, steps, color }: { title: string; visitors: number; steps: Array<{ step: string; n: number }>; color: string }) {
  const first = Math.max(1, steps[0]?.n || 0);
  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
      <div>
        <h3 className="font-black text-sm text-gray-900">{title}</h3>
        <p className="text-[11px] text-gray-500">
          من {visitors.toLocaleString('ar-EG')} زائر في الفترة • {pct(steps[0]?.n || 0, visitors)}% منهم سجّلوا
        </p>
      </div>
      <ol className="space-y-1">
        {steps.map((s, i) => {
          const prev = i === 0 ? visitors : steps[i - 1].n;
          const w = s.n > 0 ? Math.max(3, (s.n / first) * 100) : 0;
          return (
            <li key={s.step}>
              {i > 0 && (
                <p className="flex items-center gap-1 text-[10px] font-bold text-gray-400 py-1 pr-1">
                  <ArrowDown className="w-3 h-3" /> {prev > 0 ? `${pct(s.n, prev)}% كمّلوا للخطوة دي` : 'مفيش حد وصل للخطوة اللي قبلها'}
                </p>
              )}
              <div className="rounded-2xl bg-slate-50 border border-gray-100 px-3 py-2.5 space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className={`w-6 h-6 rounded-full bg-gradient-to-l ${color} text-white text-[11px] font-black flex items-center justify-center shrink-0`}>
                    {(i + 1).toLocaleString('ar-EG')}
                  </span>
                  <span className="flex-1 min-w-0 text-sm font-bold text-gray-900 truncate">{s.step}</span>
                  <span className="text-base font-black text-gray-900 tabular-nums shrink-0">{s.n.toLocaleString('ar-EG')}</span>
                </div>
                <div className="h-2 rounded-full bg-gray-200 overflow-hidden">
                  <div className={`h-full rounded-full bg-gradient-to-l ${color} transition-[width] duration-700`} style={{ width: `${w}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
