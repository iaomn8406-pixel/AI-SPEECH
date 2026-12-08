'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import AdminHero from '@/components/admin/AdminHero';
import { AppStore } from '@/lib/store/app-store';
import { diagnose } from '@/lib/issues/diagnose';
import SchemaNotice from '@/components/admin/SchemaNotice';
import { Bug, Loader2, Copy, CheckCircle2, MessageSquareWarning, Server, MonitorSmartphone, Users, Clock, MapPin, Search, ChevronDown, Trash2, Wrench, Footprints, Code2, RefreshCw } from 'lucide-react';

interface Issue {
  id: string;
  user_id: string | null;
  kind: 'error' | 'api' | 'report';
  title: string;
  message: string | null;
  details: Record<string, unknown>;
  page: string | null;
  occurrences: number;
  status: 'new' | 'investigating' | 'resolved' | 'ignored';
  admin_note: string | null;
  created_at: string;
  last_seen_at: string;
  resolved_at: string | null;
  profiles: { full_name: string; email: string; role: string } | null;
}

const STATUS: Record<Issue['status'], { label: string; cls: string }> = {
  new: { label: 'جديدة', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  investigating: { label: 'بنشتغل عليها', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  resolved: { label: 'اتحلت', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ignored: { label: 'متجاهلة', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};
const KIND: Record<Issue['kind'], { label: string; icon: typeof Bug }> = {
  error: { label: 'خطأ في الصفحة', icon: Bug },
  api: { label: 'خطأ من السيرفر', icon: Server },
  report: { label: 'بلاغ من عميل', icon: MessageSquareWarning },
};
const ROLE: Record<string, string> = { parent: 'ولي أمر', specialist: 'أخصائي', admin: 'أدمن' };
const fmt = (d: string) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

interface Crumb {
  type: string;
  text: string;
  ago: number;
}

/** نص التقرير اللي بيتنسخ ويتبعت للمطوّر */
function reportText(i: Issue) {
  const d = i.details || {};
  const dx = diagnose(i);
  const crumbs = (Array.isArray(d.crumbs) ? (d.crumbs as Crumb[]) : []).map((c) => `  - [${c.type}] ${c.text} (من ${c.ago} ث)`).join('\n');
  return [
    `🐞 مشكلة في منصة نُطق — #${i.id.slice(0, 8)}`,
    `النوع: ${KIND[i.kind].label} | الحالة: ${STATUS[i.status].label}`,
    `العنوان: ${i.title}`,
    `الصفحة: ${i.page || '-'}`,
    `أول مرة: ${fmt(i.created_at)} | آخر مرة: ${fmt(i.last_seen_at)} | اتكررت: ${i.occurrences} مرة`,
    `العميل: ${i.profiles ? `${i.profiles.full_name || '-'} (${ROLE[i.profiles.role] || i.profiles.role}) ${i.user_id?.slice(0, 8)}` : 'زائر'}`,
    `عملاء متأثرين: ${Array.isArray(d.affected_users) ? (d.affected_users as string[]).length : 0}`,
    `الجهاز: ${d.device || '-'} • ${d.browser || '-'} • شاشة ${d.screen || '-'} • ثيم ${d.theme || '-'} • نت ${d.online === false ? 'فاصل' : 'شغال'}`,
    d.endpoint ? `الطلب: ${d.endpoint} → ${d.status} (${d.ms ?? '?'}ms)` : '',
    d.app_version ? `نسخة المنصة: ${d.app_version}` : '',
    '',
    `التشخيص: ${dx.area}`,
    `يعني إيه: ${dx.meaning}`,
    `الحل المتوقع: ${dx.fix}`,
    '',
    crumbs ? `آخر حاجات عملها العميل:\n${crumbs}` : '',
    '',
    i.message ? `التفاصيل التقنية:\n${i.message.slice(0, 2500)}` : '',
    i.admin_note ? `\nملاحظة الأدمن: ${i.admin_note}` : '',
  ]
    .filter((l, idx, arr) => l !== '' || arr[idx - 1] !== '')
    .join('\n');
}

export default function AdminIssuesPage() {
  const [list, setList] = useState<Issue[] | null>(null);
  const [status, setStatus] = useState<'open' | Issue['status'] | 'all'>('open');
  const [kind, setKind] = useState<'' | Issue['kind']>('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const sb = AppStore.supabase!;

  const load = useCallback(() => {
    let query = sb.from('issues').select('*, profiles(full_name, email, role)').order('last_seen_at', { ascending: false }).limit(300);
    if (status === 'open') query = query.in('status', ['new', 'investigating']);
    else if (status !== 'all') query = query.eq('status', status);
    if (kind) query = query.eq('kind', kind);
    query.then(({ data, error }) => {
      setLoadError(error?.message || '');
      setList((data as Issue[]) || []);
    });
  }, [sb, status, kind]);

  useEffect(() => load(), [load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return list || [];
    return (list || []).filter((i) => `${i.title} ${i.message} ${i.page} ${i.profiles?.full_name} ${i.profiles?.email}`.toLowerCase().includes(s));
  }, [list, q]);

  const counts = useMemo(() => {
    const l = list || [];
    return {
      issues: l.length,
      hits: l.reduce((a, i) => a + i.occurrences, 0),
      reports: l.filter((i) => i.kind === 'report').length,
      users: new Set(l.flatMap((i) => (Array.isArray(i.details?.affected_users) ? (i.details.affected_users as string[]) : []))).size,
    };
  }, [list]);

  const update = async (id: string, patch: Partial<Issue>) => {
    setList((l) => (l || []).map((i) => (i.id === id ? { ...i, ...patch } : i)));
    await sb.from('issues').update(patch).eq('id', id);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <AdminHero
          icon={Bug}
          title="المشاكل"
          description="أي خطأ بيحصل عند عميل بيوصل هنا لوحده بالتفاصيل (فين، إمتى، على أنهي جهاز، وكان بيعمل إيه قبلها) + البلاغات اللي العملاء بيكتبوها. العميل نفسه بيشوف رسالة هادية بس من غير أي سبب."
        >
          <button type="button" onClick={load} className="px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-sm font-bold flex items-center gap-1.5 hover:bg-white/20">
            <RefreshCw className="w-4 h-4" /> تحديث
          </button>
        </AdminHero>
        <AdminNav />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'مشاكل في القايمة', value: counts.issues, icon: Bug, color: 'text-rose-600 bg-rose-50' },
            { label: 'إجمالي مرات الحدوث', value: counts.hits, icon: Clock, color: 'text-amber-600 bg-amber-50' },
            { label: 'عملاء اتأثروا', value: counts.users, icon: Users, color: 'text-indigo-600 bg-indigo-50' },
            { label: 'بلاغات من العملاء', value: counts.reports, icon: MessageSquareWarning, color: 'text-pink-600 bg-pink-50' },
          ].map((k) => (
            <div key={k.label} className="bg-white rounded-2xl border border-gray-100 p-4">
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${k.color}`}>
                <k.icon className="w-5 h-5" />
              </span>
              <p className="text-[11px] font-bold text-gray-500">{k.label}</p>
              <p className="text-xl font-black text-gray-900">{k.value.toLocaleString('ar-EG')}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex gap-1 p-1 bg-white rounded-2xl border border-gray-200 overflow-x-auto">
            {(
              [
                ['open', 'المفتوحة'],
                ['new', 'جديدة'],
                ['investigating', 'بنشتغل عليها'],
                ['resolved', 'اتحلت'],
                ['ignored', 'متجاهلة'],
                ['all', 'الكل'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatus(k)}
                className={`min-w-max px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap ${status === k ? 'bg-slate-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="px-3 py-2.5 rounded-2xl border border-gray-200 bg-white text-sm font-bold">
            <option value="">كل الأنواع</option>
            {Object.entries(KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
          <label className="flex-1 relative">
            <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالعنوان أو الصفحة أو اسم العميل" className="w-full pr-9 pl-3 py-2.5 rounded-2xl border border-gray-200 bg-white text-sm" />
          </label>
        </div>

        {loadError ? (
          <SchemaNotice error={loadError} what="قسم المشاكل" />
        ) : list === null ? (
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
        ) : shown.length === 0 ? (
          <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <p className="font-black text-gray-900">مفيش مشاكل هنا 🎉</p>
            <p className="text-sm text-gray-500">أول ما عميل يقابل أي خطأ هيظهر هنا لوحده.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {shown.map((i) => (
              <IssueCard key={i.id} issue={i} open={openId === i.id} onToggle={() => setOpenId(openId === i.id ? null : i.id)} onUpdate={(p) => update(i.id, p)} onDelete={async () => {
                if (!confirm('حذف المشكلة نهائياً؟')) return;
                setList((l) => (l || []).filter((x) => x.id !== i.id));
                await sb.from('issues').delete().eq('id', i.id);
              }} />
            ))}
          </div>
        )}
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}

function IssueCard({ issue: i, open, onToggle, onUpdate, onDelete }: { issue: Issue; open: boolean; onToggle: () => void; onUpdate: (p: Partial<Issue>) => void; onDelete: () => void }) {
  const dx = diagnose(i);
  const d = i.details || {};
  const K = KIND[i.kind];
  const [note, setNote] = useState(i.admin_note || '');
  const [copied, setCopied] = useState(false);
  const affected = Array.isArray(d.affected_users) ? (d.affected_users as string[]).length : 0;
  const crumbs = Array.isArray(d.crumbs) ? (d.crumbs as Crumb[]) : [];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportText(i));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* */
    }
  };

  return (
    <article className={`bg-white rounded-3xl border overflow-hidden ${i.status === 'new' ? 'border-rose-200' : 'border-gray-200'}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full text-right p-4 sm:p-5 flex items-start gap-3 hover:bg-slate-50/60">
        <span className={`shrink-0 w-10 h-10 rounded-2xl flex items-center justify-center ${i.kind === 'report' ? 'bg-pink-50 text-pink-600' : i.kind === 'api' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600'}`}>
          <K.icon className="w-5 h-5" />
        </span>
        <span className="min-w-0 flex-1 space-y-1.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className={`text-[11px] font-black px-2 py-0.5 rounded-full border ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{dx.area}</span>
            {dx.userSide && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">غالباً من عند العميل</span>}
            {i.occurrences > 1 && <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-rose-600 text-white">×{i.occurrences}</span>}
          </span>
          <span className="block font-black text-gray-900 break-words leading-snug" dir="auto">
            {i.title}
          </span>
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500">
            <span className="flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              <span dir="ltr">{i.page || '-'}</span>
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" /> {fmt(i.last_seen_at)}
            </span>
            <span className="flex items-center gap-1">
              <Users className="w-3 h-3" /> {i.profiles ? `${i.profiles.full_name || i.profiles.email} (${ROLE[i.profiles.role] || i.profiles.role})` : 'زائر'}
              {affected > 1 ? ` + ${affected - 1} تانيين` : ''}
            </span>
          </span>
        </span>
        <ChevronDown className={`w-5 h-5 text-gray-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="border-t border-gray-100 p-4 sm:p-5 space-y-4 animate-slide-up">
          {/* التقرير: مصمم يتاخد سكرين ويتبعت */}
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3">
            <p className="text-xs font-black text-indigo-700">تقرير المشكلة #{i.id.slice(0, 8)}</p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <Row k="النوع" v={K.label} />
              <Row k="الصفحة" v={<span dir="ltr">{i.page || '-'}</span>} />
              <Row k="أول مرة" v={fmt(i.created_at)} />
              <Row k="آخر مرة" v={`${fmt(i.last_seen_at)} (اتكررت ${i.occurrences} مرة)`} />
              <Row k="العميل" v={i.profiles ? `${i.profiles.full_name || '-'} • ${i.profiles.email}` : 'زائر (مش مسجل)'} />
              <Row k="عملاء متأثرين" v={String(affected)} />
              <Row k="الجهاز" v={<span className="inline-flex items-center gap-1"><MonitorSmartphone className="w-3.5 h-3.5" /> {String(d.device || '-')} • {String(d.browser || '-')} • {String(d.screen || '-')}</span>} />
              <Row k="الثيم / النت" v={`${d.theme === 'dark' ? 'داكن' : 'فاتح'} • ${d.online === false ? 'النت فاصل' : 'النت شغال'}`} />
              {d.endpoint ? <Row k="الطلب" v={<span dir="ltr">{`${d.endpoint} → ${d.status} (${d.ms ?? '?'}ms)`}</span>} /> : null}
              {d.app_version ? <Row k="نسخة المنصة" v={<span dir="ltr">{String(d.app_version)}</span>} /> : null}
            </dl>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="bg-white rounded-xl border border-gray-100 p-3 space-y-1">
                <p className="text-xs font-black text-gray-900">يعني إيه؟</p>
                <p className="text-sm text-gray-700 leading-relaxed">{dx.meaning}</p>
              </div>
              <div className="bg-white rounded-xl border border-emerald-100 p-3 space-y-1">
                <p className="text-xs font-black text-emerald-700 flex items-center gap-1">
                  <Wrench className="w-3.5 h-3.5" /> الحل المتوقع
                </p>
                <p className="text-sm text-gray-700 leading-relaxed">{dx.fix}</p>
              </div>
            </div>
            {i.kind === 'report' && i.message && (
              <div className="bg-white rounded-xl border border-pink-100 p-3">
                <p className="text-xs font-black text-pink-700 mb-1">كلام العميل</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed" dir="auto">
                  {i.message}
                </p>
              </div>
            )}
            {crumbs.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-100 p-3">
                <p className="text-xs font-black text-gray-900 mb-2 flex items-center gap-1">
                  <Footprints className="w-3.5 h-3.5" /> آخر حاجات عملها قبل المشكلة
                </p>
                <ol className="space-y-1 text-xs text-gray-700">
                  {crumbs.slice(-10).map((c, n) => (
                    <li key={n} className="flex gap-2">
                      <span className="shrink-0 w-14 text-gray-400">{c.type === 'nav' ? 'فتح صفحة' : c.type === 'click' ? 'داس على' : c.type === 'api' ? 'طلب' : 'ملاحظة'}</span>
                      <span className="break-all" dir="auto">
                        {c.text}
                      </span>
                      <span className="mr-auto shrink-0 text-gray-400">قبل {c.ago} ث</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          {i.kind !== 'report' && i.message && (
            <details className="group">
              <summary className="cursor-pointer text-xs font-black text-gray-700 flex items-center gap-1">
                <Code2 className="w-3.5 h-3.5" /> التفاصيل التقنية (للمطوّر)
              </summary>
              <pre dir="ltr" className="mt-2 text-[11px] bg-slate-900 text-emerald-200 rounded-xl p-3 overflow-x-auto text-left whitespace-pre-wrap break-all max-h-72">
                {i.message}
              </pre>
            </details>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (i.admin_note || '') && onUpdate({ admin_note: note.trim() || null })} maxLength={2000} placeholder="ملاحظة (اتعمل إيه فيها...)" className="flex-1 px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-1.5">
              {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'اتنسخ' : 'نسخ التقرير'}
            </button>
            {(['investigating', 'resolved', 'ignored', 'new'] as const)
              .filter((s) => s !== i.status)
              .map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onUpdate({ status: s, resolved_at: s === 'resolved' ? new Date().toISOString() : null })}
                  className={`px-3.5 py-2.5 rounded-xl text-sm font-bold border ${STATUS[s].cls}`}
                >
                  {s === 'new' ? 'رجّعها جديدة' : STATUS[s].label}
                </button>
              ))}
            <button type="button" onClick={onDelete} aria-label="حذف" className="mr-auto px-3 py-2.5 rounded-xl bg-rose-50 text-rose-600">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex gap-2 min-w-0">
      <dt className="shrink-0 w-24 text-gray-500 font-bold">{k}</dt>
      <dd className="min-w-0 text-gray-900 break-words">{v}</dd>
    </div>
  );
}
