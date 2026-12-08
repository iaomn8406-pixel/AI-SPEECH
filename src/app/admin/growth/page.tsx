'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import AdminHero from '@/components/admin/AdminHero';
import MiniChart from '@/components/admin/MiniChart';
import { AppStore } from '@/lib/store/app-store';
import type { Plan } from '@/types/models';
import { TrendingUp, Ticket, Megaphone, History, Settings2, Loader2, Plus, Trash2, Power, Send, Coins, Users, Percent, Gift, CheckCircle2, Globe, BadgePercent } from 'lucide-react';
import OffersTab from '@/components/admin/OffersTab';
import TrafficTab from '@/components/admin/TrafficTab';

type Tab = 'analytics' | 'traffic' | 'offers' | 'coupons' | 'broadcast' | 'audit' | 'settings';

interface Analytics {
  daily: Array<{ day: string; users: number; sessions: number; ai: number; revenue: number }>;
  plans: Record<string, number>;
  features: Record<string, number>;
  mrr: number;
  paying: number;
  total_users: number;
  referrals: number;
}

interface Coupon {
  id: string;
  code: string;
  description: string | null;
  percent_off: number;
  amount_off_egp: number;
  applies_to: string;
  max_uses: number | null;
  used_count: number;
  only_user_id: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

const TARGETS: Record<string, string> = { all: 'كل حاجة', subscriptions: 'الاشتراكات', bookings: 'حجز الجلسات', courses: 'الكورسات' };
const ENTITY: Record<string, string> = {
  profiles: 'حساب',
  subscriptions: 'اشتراك',
  bookings: 'حجز',
  course_enrollments: 'اشتراك كورس',
  plans: 'باقة',
  plan_features: 'ميزة في باقة',
  features: 'ميزة',
  platform_settings: 'إعداد',
  videos: 'فيديو',
  posts: 'نصيحة',
  courses: 'كورس',
  specialist_reviews: 'تقييم',
  coupons: 'كوبون',
  children: 'طفل',
  custom_sessions: 'جلسة',
};
const ACTION: Record<string, string> = { INSERT: 'أضاف', UPDATE: 'عدّل', DELETE: 'حذف' };
const FEATURE_NAMES: Record<string, string> = {
  ai_consultation: 'المستشار الذكي',
  live_call: 'المكالمة',
  realtime_call: 'المكالمة اللحظية',
  agent_turn: 'ردود سارة',
  pronunciation_check: 'تقييم النطق',
  transcribe: 'تفريغ الصوت',
  ai_image: 'الصور',
  ai_session_generator: 'توليد جلسات',
  ai_assessment: 'التقييم المبدئي',
  ai_homework: 'الواجبات',
  spec_ai_assistant: 'مساعد الأخصائي',
  session_builder: 'باني الجلسات',
  realtime_session: 'جلسات لحظية',
};

export default function AdminGrowthPage() {
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === 'undefined') return 'analytics';
    const t = new URLSearchParams(window.location.search).get('tab');
    return (['analytics', 'traffic', 'offers', 'coupons', 'broadcast', 'audit', 'settings'] as const).find((x) => x === t) || 'analytics';
  });
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <AdminHero icon={TrendingUp} title="النمو والتحليلات والعروض" description="الإيرادات والزيارات ورحلة العميل، والعروض اللي بتظهر كبانر للعملاء، والكوبونات والرسائل الجماعية والإحالات، وسجل كل إجراء اتعمل في لوحة الإدارة." />
        <AdminNav />
        <div className="flex gap-1 p-1 bg-white rounded-2xl border border-gray-200 overflow-x-auto">
          {(
            [
              ['analytics', 'التحليلات', TrendingUp],
              ['traffic', 'الزيارات ورحلة العميل', Globe],
              ['offers', 'العروض والبانرات', BadgePercent],
              ['coupons', 'الكوبونات', Ticket],
              ['broadcast', 'رسالة جماعية', Megaphone],
              ['audit', 'سجل الإجراءات', History],
              ['settings', 'الإحالات والموافقات', Settings2],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`flex-1 min-w-max px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap ${tab === k ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
        {tab === 'analytics' && <AnalyticsTab />}
        {tab === 'traffic' && <TrafficTab />}
        {tab === 'offers' && <OffersTab />}
        {tab === 'coupons' && <CouponsTab />}
        {tab === 'broadcast' && <BroadcastTab />}
        {tab === 'audit' && <AuditTab />}
        {tab === 'settings' && <SettingsTab />}
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}

// ------------------------------------------------------------------ التحليلات
function AnalyticsTab() {
  const [days, setDays] = useState(30);
  const [a, setA] = useState<Analytics | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);

  useEffect(() => {
    setA(null);
    AppStore.supabase!.rpc('admin_analytics', { p_days: days }).then(({ data }) => setA(data as Analytics));
    AppStore.loadPricing().then((d) => setPlans(d.plans));
  }, [days]);

  if (!a) return <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />;
  const label = (d: string) => new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
  const series = (k: 'users' | 'sessions' | 'ai' | 'revenue') => a.daily.map((d) => ({ label: label(d.day), value: Number(d[k]) || 0 }));
  const sum = (k: 'users' | 'sessions' | 'ai' | 'revenue') => a.daily.reduce((x, d) => x + (Number(d[k]) || 0), 0);
  const conversion = a.total_users ? Math.round((a.paying / a.total_users) * 1000) / 10 : 0;
  const planName = (id: string) => (id === 'admin' ? 'أدمن' : plans.find((p) => p.id === id)?.name_ar || id);
  const kpis = [
    { label: 'الدخل الشهري المتكرر (MRR)', value: `${Math.round(Number(a.mrr)).toLocaleString('ar-EG')} ج.م`, icon: Coins, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'مشتركين بيدفعوا', value: a.paying, icon: Users, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'نسبة التحويل للدفع', value: `${conversion}%`, icon: Percent, color: 'text-amber-600 bg-amber-50' },
    { label: 'سجّلوا بدعوة', value: a.referrals, icon: Gift, color: 'text-pink-600 bg-pink-50' },
  ];

  return (
    <div className="space-y-5">
      <div className="inline-flex bg-white border border-gray-200 p-1 rounded-xl text-xs font-bold">
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" onClick={() => setDays(d)} className={`px-4 py-2 rounded-lg ${days === d ? 'bg-slate-900 text-white' : 'text-gray-600'}`}>
            آخر {d} يوم
          </button>
        ))}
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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {(
          [
            ['revenue', `إيراد المنصة: ${Math.round(sum('revenue')).toLocaleString('ar-EG')} ج.م`, '#10b981', (v: number) => `${Math.round(v).toLocaleString('ar-EG')} ج.م`],
            ['users', `حسابات جديدة: ${sum('users')}`, '#12968A', undefined],
            ['sessions', `جلسات اتعملت: ${sum('sessions')}`, '#f59e0b', undefined],
            ['ai', `استخدام الذكاء الاصطناعي: ${sum('ai')}`, '#a855f7', undefined],
          ] as const
        ).map(([k, title, color, fmt]) => (
          <section key={k} className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
            <h3 className="font-black text-sm text-gray-900">{title}</h3>
            <MiniChart data={series(k)} color={color} format={fmt} />
          </section>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <BarList title="توزيع المستخدمين على الباقات" items={Object.entries(a.plans).map(([k, v]) => [planName(k), Number(v)])} color="bg-indigo-500" />
        <BarList title={`أكتر الميزات استخداماً (آخر ${days} يوم)`} items={Object.entries(a.features).map(([k, v]) => [FEATURE_NAMES[k] || k, Number(v)])} color="bg-violet-500" />
      </div>
    </div>
  );
}

function BarList({ title, items, color }: { title: string; items: Array<[string, number]>; color: string }) {
  const max = Math.max(1, ...items.map(([, v]) => v));
  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
      <h3 className="font-black text-sm text-gray-900">{title}</h3>
      {items.length === 0 && <p className="text-sm text-gray-500">لسه مفيش بيانات.</p>}
      {items
        .sort((x, y) => y[1] - x[1])
        .map(([k, v]) => (
          <div key={k} className="flex items-center gap-3 text-sm">
            <span className="w-32 shrink-0 truncate font-bold text-gray-700">{k}</span>
            <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
              <div className={`h-full ${color} rounded-full transition-[width] duration-700`} style={{ width: `${(v / max) * 100}%` }} />
            </div>
            <span className="w-12 text-left font-black text-gray-900">{v.toLocaleString('ar-EG')}</span>
          </div>
        ))}
    </section>
  );
}

// ------------------------------------------------------------------ الكوبونات
function CouponsTab() {
  const [list, setList] = useState<Coupon[] | null>(null);
  const [f, setF] = useState({ code: '', description: '', percent_off: 20, amount_off_egp: 0, applies_to: 'all', max_uses: '', expires_at: '' });
  const [error, setError] = useState('');
  const sb = AppStore.supabase!;

  const load = useCallback(() => {
    sb.from('coupons').select('*').order('created_at', { ascending: false }).limit(300).then(({ data }) => setList((data as Coupon[]) || []));
  }, [sb]);
  useEffect(() => load(), [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = f.code.trim().toUpperCase() || `NUTQ-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    if (!f.percent_off && !f.amount_off_egp) return setError('حدد نسبة أو مبلغ خصم');
    const { error: err } = await sb.from('coupons').insert({
      code,
      description: f.description.trim() || null,
      percent_off: Number(f.percent_off) || 0,
      amount_off_egp: Number(f.amount_off_egp) || 0,
      applies_to: f.applies_to,
      max_uses: f.max_uses ? Number(f.max_uses) : null,
      expires_at: f.expires_at ? new Date(`${f.expires_at}T23:59:00`).toISOString() : null,
    });
    if (err) return setError(err.message.includes('duplicate') ? 'الكود ده موجود قبل كده' : err.message);
    setF({ ...f, code: '', description: '' });
    load();
  };

  const input = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';
  const shown = (list || []).filter((c) => !c.description?.startsWith('referral:'));
  const referral = (list || []).filter((c) => c.description?.startsWith('referral:'));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form onSubmit={create} className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3 h-fit">
        <h3 className="font-black text-gray-900 flex items-center gap-2">
          <Plus className="w-5 h-5 text-indigo-600" /> كوبون جديد
        </h3>
        <input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} dir="ltr" placeholder="الكود (فاضي = عشوائي)" className={`${input} font-mono`} />
        <input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="وصف داخلي (مثلاً: عرض رمضان)" className={input} />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            خصم %
            <input type="number" min={0} max={100} value={f.percent_off} onChange={(e) => setF({ ...f, percent_off: Number(e.target.value) })} className={input} />
          </label>
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            أو مبلغ (ج.م)
            <input type="number" min={0} value={f.amount_off_egp} onChange={(e) => setF({ ...f, amount_off_egp: Number(e.target.value) })} className={input} />
          </label>
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            يتطبق على
            <select value={f.applies_to} onChange={(e) => setF({ ...f, applies_to: e.target.value })} className={input}>
              {Object.entries(TARGETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-bold text-gray-600 space-y-1">
            أقصى عدد استخدام
            <input type="number" min={1} value={f.max_uses} onChange={(e) => setF({ ...f, max_uses: e.target.value })} placeholder="∞" className={input} />
          </label>
          <label className="text-[11px] font-bold text-gray-600 space-y-1 col-span-2">
            ينتهي يوم (اختياري)
            <input type="date" value={f.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })} className={input} />
          </label>
        </div>
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">
          إنشاء الكوبون
        </button>
        <p className="text-[11px] text-gray-400">كل مستخدم يقدر يستخدم الكوبون مرة واحدة بس. لو الطلب اتلغى، الكوبون بيرجع له.</p>
      </form>

      <div className="lg:col-span-2 space-y-3">
        {list === null ? (
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
        ) : shown.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لسه مفيش كوبونات.</p>
        ) : (
          shown.map((c) => (
            <div key={c.id} className={`bg-white rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${c.is_active ? 'border-gray-200' : 'border-dashed opacity-60'}`}>
              <div className="min-w-0">
                <p className="font-black text-gray-900">
                  <span dir="ltr" className="font-mono">{c.code}</span> —{' '}
                  {Number(c.percent_off) > 0 ? `${Number(c.percent_off)}%` : ''}
                  {Number(c.percent_off) > 0 && Number(c.amount_off_egp) > 0 ? ' + ' : ''}
                  {Number(c.amount_off_egp) > 0 ? `${Number(c.amount_off_egp)} ج.م` : ''}
                </p>
                <p className="text-xs text-gray-500">
                  {TARGETS[c.applies_to]} • استُخدم {c.used_count}
                  {c.max_uses ? ` من ${c.max_uses}` : ''} {c.expires_at ? `• لحد ${new Date(c.expires_at).toLocaleDateString('ar-EG')}` : ''} {c.description ? `• ${c.description}` : ''}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button type="button" onClick={async () => (await sb.from('coupons').update({ is_active: !c.is_active }).eq('id', c.id), load())} className="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold flex items-center gap-1">
                  <Power className="w-3.5 h-3.5" /> {c.is_active ? 'إيقاف' : 'تفعيل'}
                </button>
                <button type="button" aria-label="حذف" onClick={async () => confirm('حذف الكوبون؟') && (await sb.from('coupons').delete().eq('id', c.id), load())} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
        {referral.length > 0 && <p className="text-xs text-gray-500">+ {referral.length} كوبون مكافأة إحالة اتعمل تلقائياً ({referral.filter((c) => c.used_count > 0).length} اتستخدم).</p>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ رسالة جماعية
function BroadcastTab() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [history, setHistory] = useState<Array<{ id: string; title: string; segment: string; recipients: number; created_at: string }>>([]);
  const [f, setF] = useState({ title: '', body: '', link: '', segment: 'all', plan: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const sb = AppStore.supabase!;

  const load = useCallback(() => {
    sb.from('broadcasts').select('*').order('created_at', { ascending: false }).limit(30).then(({ data }) => setHistory((data as typeof history) || []));
  }, [sb]);
  useEffect(() => {
    load();
    AppStore.loadPricing().then((d) => setPlans(d.plans));
  }, [load]);

  const SEGMENTS: Record<string, string> = {
    all: 'كل المستخدمين',
    parents: 'أولياء الأمور',
    specialists: 'الأخصائيين',
    free: 'اللي على الباقة المجانية',
    plan: 'مشتركين باقة معينة',
    inactive: 'مدخلوش من أسبوع',
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm(`إرسال الرسالة لـ "${SEGMENTS[f.segment]}"؟`)) return;
    setBusy(true);
    setMsg('');
    const { data, error } = await sb.rpc('admin_broadcast', { p_title: f.title, p_body: f.body, p_link: f.link, p_segment: f.segment, p_plan: f.segment === 'plan' ? f.plan : null });
    setBusy(false);
    if (error) return setMsg(error.message);
    setMsg(`اتبعتت لـ ${Number(data)} مستخدم ✓`);
    setF({ ...f, title: '', body: '', link: '' });
    load();
  };

  const input = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <form onSubmit={send} className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3 h-fit">
        <h3 className="font-black text-gray-900 flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-pink-600" /> رسالة جماعية (إشعار جوه المنصة)
        </h3>
        <select value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value })} className={input}>
          {Object.entries(SEGMENTS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {f.segment === 'plan' && (
          <select value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} required className={input}>
            <option value="">اختار الباقة</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name_ar} ({p.audience === 'parent' ? 'أولياء أمور' : 'أخصائيين'})
              </option>
            ))}
          </select>
        )}
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={140} placeholder="العنوان" className={input} />
        <textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} rows={3} maxLength={600} placeholder="نص الرسالة" className={input} />
        <input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} dir="ltr" placeholder="/pricing (رابط اختياري لما يدوس)" className={input} />
        {msg && <p className="text-xs font-bold text-emerald-700">{msg}</p>}
        <button type="submit" disabled={busy || !f.title.trim()} className="w-full py-2.5 rounded-xl bg-pink-600 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 rotate-180" />} إرسال
        </button>
      </form>
      <div className="space-y-2">
        <h3 className="font-black text-gray-900">الرسائل السابقة</h3>
        {history.length === 0 && <p className="text-sm text-gray-500">لسه مبعتش رسائل.</p>}
        {history.map((h) => (
          <div key={h.id} className="bg-white rounded-2xl border border-gray-200 p-3 text-sm">
            <p className="font-bold text-gray-900">{h.title}</p>
            <p className="text-xs text-gray-500">
              {SEGMENTS[h.segment] || h.segment} • {h.recipients} مستخدم • {new Date(h.created_at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ سجل الإجراءات
function AuditTab() {
  const [rows, setRows] = useState<Array<{ id: string; admin_name: string | null; action: string; entity: string; entity_id: string | null; details: Record<string, unknown>; created_at: string }> | null>(null);
  const [entity, setEntity] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let q = AppStore.supabase!.from('admin_audit').select('*').order('created_at', { ascending: false }).limit(200);
    if (entity) q = q.eq('entity', entity);
    q.then(({ data }) => setRows((data as typeof rows) || []));
  }, [entity]);

  const summary = (d: Record<string, unknown>, action: string) => {
    if (action !== 'UPDATE') return '';
    return Object.entries(d)
      .slice(0, 3)
      .map(([k, v]) => {
        const c = v as { from: unknown; to: unknown };
        return `${k}: ${JSON.stringify(c?.from)} ← ${JSON.stringify(c?.to)}`;
      })
      .join(' • ');
  };

  return (
    <div className="space-y-3">
      <select value={entity} onChange={(e) => setEntity(e.target.value)} className="px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm">
        <option value="">كل الإجراءات</option>
        {Object.entries(ENTITY).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      {rows === null ? (
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لسه مفيش إجراءات مسجلة.</p>
      ) : (
        <div className="bg-white rounded-3xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
          {rows.map((r) => (
            <button key={r.id} type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full text-right p-3 sm:p-4 hover:bg-slate-50">
              <p className="text-sm">
                <b>{r.admin_name || 'أدمن'}</b> {ACTION[r.action] || r.action} {ENTITY[r.entity] || r.entity}
                <span className="text-xs text-gray-400 mr-2">{new Date(r.created_at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </p>
              <p className="text-[11px] text-gray-500 truncate" dir="ltr">
                {summary(r.details, r.action)}
              </p>
              {open === r.id && (
                <pre dir="ltr" className="mt-2 text-[11px] bg-slate-900 text-emerald-200 rounded-xl p-3 overflow-x-auto text-left whitespace-pre-wrap break-all">
                  {JSON.stringify(r.details, null, 2)}
                </pre>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ إعدادات الإحالات والموافقات
function SettingsTab() {
  const [pct, setPct] = useState(50);
  const [approval, setApproval] = useState(false);
  const [saved, setSaved] = useState(false);
  const sb = AppStore.supabase!;

  useEffect(() => {
    sb.from('platform_settings')
      .select('key, value')
      .in('key', ['referral_reward_percent', 'videos_require_approval'])
      .then(({ data }) => {
        const m = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
        if (m.referral_reward_percent !== undefined) setPct(Number(m.referral_reward_percent));
        setApproval(m.videos_require_approval === true);
      });
  }, [sb]);

  const save = async () => {
    await sb.from('platform_settings').upsert([
      { key: 'referral_reward_percent', value: Math.min(100, Math.max(0, pct)), updated_at: new Date().toISOString() },
      { key: 'videos_require_approval', value: approval, updated_at: new Date().toISOString() },
    ]);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-5 max-w-2xl">
      <label className="block space-y-1">
        <span className="text-sm font-black text-gray-900 flex items-center gap-1.5">
          <Gift className="w-4 h-4 text-amber-500" /> مكافأة الدعوة (%)
        </span>
        <span className="block text-xs text-gray-500">لما المدعو يدفع أول اشتراك، صاحب الدعوة ياخد كوبون خصم بالنسبة دي على اشتراكه الجاي (صالح 90 يوم). 0 = إيقاف المكافآت.</span>
        <input type="number" min={0} max={100} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="w-32 px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold" />
      </label>
      <label className="flex items-start gap-3 p-4 rounded-2xl border border-gray-200 cursor-pointer">
        <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} className="mt-1 w-5 h-5 accent-indigo-600" />
        <span>
          <span className="block text-sm font-black text-gray-900">مراجعة الفيديوهات قبل النشر</span>
          <span className="block text-xs text-gray-500">أي فيديو جديد من أخصائي ميظهرش للناس ولا يبعت إشعار لمتابعينه غير بعد ما توافق عليه من «مراجعة المحتوى» في لوحة الإدارة.</span>
        </span>
      </label>
      <button type="button" onClick={save} className="px-6 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2">
        {saved ? <CheckCircle2 className="w-4 h-4" /> : null} {saved ? 'اتحفظ' : 'حفظ'}
      </button>
    </section>
  );
}
