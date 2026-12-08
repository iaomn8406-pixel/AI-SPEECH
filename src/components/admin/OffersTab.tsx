'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Power, Trash2, Megaphone, Eye, CalendarClock, Users } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import type { Plan } from '@/types/models';
import { PromoCard, PROMO_STYLES, type Promo, type PromoStyle } from '@/components/site/PromoBanner';
import SchemaNotice from './SchemaNotice';
import PromoPopup from '@/components/site/PromoPopup';

interface Banner extends Promo {
  segment: string;
  plan_id: string | null;
  only_user_id: string | null;
  starts_at: string;
  is_active: boolean;
  created_at: string;
}

const SEGMENTS: Record<string, string> = {
  all: 'كل العملاء',
  parents: 'أولياء الأمور',
  specialists: 'الأخصائيين',
  free: 'اللي على الباقة المجانية',
  paid: 'المشتركين في باقة مدفوعة',
  plan: 'مشتركين باقة معينة',
  user: 'عميل واحد (بالإيميل)',
};
// الإشعار الجماعي بيدعم الفئات دي بس
const BROADCASTABLE = ['all', 'parents', 'specialists', 'free', 'plan'];

const empty = {
  title: '',
  body: '',
  badge: '🎉 عرض لفترة محدودة',
  coupon_code: '',
  cta_label: 'اشترك دلوقتي',
  cta_link: '/pricing',
  style: 'coral' as PromoStyle,
  segment: 'all',
  plan_id: '',
  email: '',
  starts_at: '',
  ends_at: '',
  notify: true,
  display: 'both' as 'banner' | 'popup' | 'both',
  popup_seconds: 8,
};
const DISPLAYS = [
  ['both', 'بانر + بوب أب', 'بانر ثابت في اللوحة، وبوب أب مرة في اليوم'],
  ['banner', 'بانر بس', 'بانر عريض فوق لوحة العميل'],
  ['popup', 'بوب أب بس', 'بيظهر ثواني ويختفي لوحده (مرة في اليوم)'],
] as const;

/** الأدمن: عروض بتظهر كبانر عريض في لوحة العميل */
export default function OffersTab() {
  const sb = AppStore.supabase!;
  const [list, setList] = useState<Banner[] | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [now] = useState(() => Date.now());
  const [popPreview, setPopPreview] = useState(0);

  const load = useCallback(() => {
    sb.from('promo_banners')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data, error: e }) => {
        setLoadError(e?.message || '');
        setList((data as Banner[]) || []);
      });
  }, [sb]);
  useEffect(() => {
    load();
    AppStore.loadPricing().then((d) => setPlans(d.plans));
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    const link = f.cta_link.trim();
    if (link && !/^(\/|https:\/\/)/.test(link)) return setError('الرابط لازم يبدأ بـ / (صفحة في المنصة) أو https://');
    let onlyUser: string | null = null;
    if (f.segment === 'user') {
      const { data } = await sb.from('profiles').select('id').eq('email', f.email.trim().toLowerCase()).maybeSingle();
      if (!data) return setError('مفيش عميل بالإيميل ده');
      onlyUser = data.id;
    }
    if (f.segment === 'plan' && !f.plan_id) return setError('اختار الباقة');
    setBusy(true);
    const row = {
      title: f.title.trim(),
      body: f.body.trim() || null,
      badge: f.badge.trim() || null,
      coupon_code: f.coupon_code.trim().toUpperCase() || null,
      cta_label: f.cta_label.trim() || null,
      cta_link: link || null,
      style: f.style,
      segment: f.segment,
      plan_id: f.segment === 'plan' ? f.plan_id : null,
      only_user_id: onlyUser,
      starts_at: f.starts_at ? new Date(`${f.starts_at}T00:00:00`).toISOString() : new Date().toISOString(),
      ends_at: f.ends_at ? new Date(`${f.ends_at}T23:59:00`).toISOString() : null,
      display: f.display,
      popup_seconds: Math.min(60, Math.max(3, Number(f.popup_seconds) || 8)),
    };
    const { error: err } = await sb.from('promo_banners').insert(row);
    if (err) {
      setBusy(false);
      return setError(err.message);
    }
    let sent = '';
    if (f.notify && BROADCASTABLE.includes(f.segment)) {
      const { data } = await sb.rpc('admin_broadcast', { p_title: row.title, p_body: row.body || '', p_link: row.cta_link || '', p_segment: f.segment, p_plan: row.plan_id });
      if (typeof data === 'number') sent = ` واتبعت إشعار لـ ${data} عميل`;
    } else if (f.notify && f.segment === 'user' && onlyUser) {
      await sb.from('notifications').insert({ user_id: onlyUser, type: 'broadcast', title: row.title, body: row.body || '', link: row.cta_link || null });
      sent = ' واتبعتله إشعار';
    }
    setBusy(false);
    setMsg(`العرض اتنشر ✓${sent}`);
    setF({ ...empty, style: f.style });
    load();
  };

  const preview: Promo = {
    id: 'preview',
    title: f.title || 'عنوان العرض هيظهر هنا',
    body: f.body || null,
    badge: f.badge || null,
    coupon_code: f.coupon_code.toUpperCase() || null,
    cta_label: f.cta_label || null,
    cta_link: f.cta_link || null,
    style: f.style,
    ends_at: f.ends_at ? new Date(`${f.ends_at}T23:59:00`).toISOString() : null,
  };

  const input = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';
  const label = 'text-[11px] font-bold text-gray-600 space-y-1 block';
  const status = (b: Banner) =>
    !b.is_active ? ['متوقف', 'bg-slate-100 text-slate-600'] : b.ends_at && new Date(b.ends_at).getTime() < now ? ['انتهى', 'bg-rose-50 text-rose-700'] : new Date(b.starts_at).getTime() > now ? ['هيبدأ قريب', 'bg-amber-50 text-amber-700'] : ['ظاهر دلوقتي', 'bg-emerald-50 text-emerald-700'];

  if (loadError) return <SchemaNotice error={loadError} what="قسم العروض" />;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-gray-200 p-4 sm:p-5 flex items-start gap-3">
        <Megaphone className="w-5 h-5 text-pink-600 shrink-0 mt-0.5" />
        <p className="text-sm text-gray-600 leading-relaxed">
          العرض بيظهر <b>كبانر عريض فوق لوحة العميل</b> (ولي الأمر أو الأخصائي) لحد ما ينتهي أو توقفه. ولو عايز كود خصم حقيقي، اعمله الأول من تبويب «الكوبونات» واكتب نفس الكود هنا. العرض الخاص بعميل واحد من غير بانر موجود كمان في «المستخدمين» ← «إدارة» ← «عرض خاص».
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <form onSubmit={create} className="xl:col-span-2 bg-white rounded-3xl border border-gray-200 p-5 space-y-3 h-fit">
          <h3 className="font-black text-gray-900 flex items-center gap-2">
            <Plus className="w-5 h-5 text-indigo-600" /> عرض جديد
          </h3>
          <label className={label}>
            العنوان *
            <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={120} placeholder="مثلاً: خصم 30% على كل الباقات بمناسبة العيد" className={input} />
          </label>
          <label className={label}>
            التفاصيل
            <textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} rows={2} maxLength={400} placeholder="جملة أو اتنين عن العرض" className={input} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              شارة صغيرة
              <input value={f.badge} onChange={(e) => setF({ ...f, badge: e.target.value })} maxLength={40} className={input} />
            </label>
            <label className={label}>
              كود الخصم (اختياري)
              <input value={f.coupon_code} onChange={(e) => setF({ ...f, coupon_code: e.target.value.toUpperCase() })} maxLength={40} dir="ltr" placeholder="EID30" className={`${input} font-mono`} />
            </label>
            <label className={label}>
              نص الزرار
              <input value={f.cta_label} onChange={(e) => setF({ ...f, cta_label: e.target.value })} maxLength={40} className={input} />
            </label>
            <label className={label}>
              الزرار بيودّي على
              <input value={f.cta_link} onChange={(e) => setF({ ...f, cta_link: e.target.value })} maxLength={300} dir="ltr" placeholder="/pricing" className={input} />
            </label>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-gray-600">اللون</span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PROMO_STYLES) as PromoStyle[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setF({ ...f, style: k })}
                  aria-label={PROMO_STYLES[k].label}
                  aria-pressed={f.style === k}
                  title={PROMO_STYLES[k].label}
                  className={`w-10 h-10 rounded-xl transition-all ${f.style === k ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : 'opacity-80 hover:opacity-100'}`}
                  style={{ background: PROMO_STYLES[k].bg }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-gray-600">يظهر إزاي</span>
            <div className="grid grid-cols-3 gap-1.5">
              {DISPLAYS.map(([k, l, hint]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setF({ ...f, display: k })}
                  aria-pressed={f.display === k}
                  title={hint}
                  className={`px-2 py-2.5 rounded-xl text-xs font-bold border transition-colors ${f.display === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                >
                  {l}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-gray-500">{DISPLAYS.find((d) => d[0] === f.display)?.[2]}. العميل يقدر يقفل الاتنين بعلامة ✕.</p>
          </div>
          {f.display !== 'banner' && (
            <label className={label}>
              البوب أب يختفي بعد كام ثانية ({f.popup_seconds.toLocaleString('ar-EG')} ثانية)
              <input type="range" min={3} max={30} value={f.popup_seconds} onChange={(e) => setF({ ...f, popup_seconds: Number(e.target.value) })} className="w-full accent-indigo-600" />
            </label>
          )}

          <label className={label}>
            يظهر لمين
            <select value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value })} className={input}>
              {Object.entries(SEGMENTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {f.segment === 'plan' && (
            <select value={f.plan_id} onChange={(e) => setF({ ...f, plan_id: e.target.value })} required className={input}>
              <option value="">اختار الباقة</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name_ar} ({p.audience === 'parent' ? 'أولياء أمور' : 'أخصائيين'})
                </option>
              ))}
            </select>
          )}
          {f.segment === 'user' && <input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required type="email" dir="ltr" placeholder="client@email.com" className={input} />}

          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              يبدأ يوم (فاضي = دلوقتي)
              <input type="date" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} className={input} />
            </label>
            <label className={label}>
              ينتهي يوم (اختياري)
              <input type="date" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} className={input} />
            </label>
          </div>
          {(BROADCASTABLE.includes(f.segment) || f.segment === 'user') && (
            <label className="flex items-center gap-2 text-sm font-bold text-gray-700 cursor-pointer">
              <input type="checkbox" checked={f.notify} onChange={(e) => setF({ ...f, notify: e.target.checked })} className="w-4 h-4 accent-indigo-600" />
              ابعت كمان إشعار (الجرس) بالعرض
            </label>
          )}
          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
          {msg && <p className="text-xs font-bold text-emerald-700">{msg}</p>}
          <button type="submit" disabled={busy || !f.title.trim()} className="w-full py-3 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} نشر العرض
          </button>
        </form>

        <div className="xl:col-span-3 space-y-3">
          <p className="text-sm font-black text-gray-900 flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-indigo-600" /> معاينة: كده هيظهر عند العميل
          </p>
          <PromoCard p={preview} />
          {f.display !== 'banner' && (
            <button type="button" onClick={() => setPopPreview((n) => n + 1)} className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold flex items-center gap-2">
              <Eye className="w-4 h-4" /> شوف البوب أب ({f.popup_seconds.toLocaleString('ar-EG')} ثانية)
            </button>
          )}
          {popPreview > 0 && <PromoPopup key={popPreview} preview={{ ...preview, id: `pop-${popPreview}`, popup_seconds: f.popup_seconds }} onDone={() => setPopPreview(0)} />}
          <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-3 items-start">
            <p className="text-[11px] font-bold text-gray-500 sm:pt-2">على الموبايل:</p>
            <div className="max-w-[360px] w-full">
              <PromoCard p={{ ...preview, id: 'preview-m' }} />
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-black text-gray-900">العروض</h3>
        {list === null ? (
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
        ) : list.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لسه مفيش عروض.</p>
        ) : (
          list.map((b) => {
            const [st, cls] = status(b);
            return (
              <div key={b.id} className={`bg-white rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${b.is_active ? 'border-gray-200' : 'border-dashed opacity-70'}`}>
                <span className="w-12 h-12 rounded-xl shrink-0 hidden sm:block" style={{ background: PROMO_STYLES[b.style]?.bg }} aria-hidden />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-black text-gray-900 break-words">
                    {b.title} <span className={`text-[11px] font-black px-2 py-0.5 rounded-full align-middle ${cls}`}>{st}</span>
                  </p>
                  <p className="text-xs text-gray-500 flex flex-wrap gap-x-3 gap-y-1">
                    <span className="flex items-center gap-1">
                      <Users className="w-3 h-3" /> {SEGMENTS[b.segment] || b.segment}
                      {b.plan_id ? ` (${plans.find((p) => p.id === b.plan_id)?.name_ar || b.plan_id})` : ''}
                    </span>
                    <span>{DISPLAYS.find((d) => d[0] === (b.display || 'banner'))?.[1]}{b.display !== 'banner' ? ` (${b.popup_seconds || 8} ث)` : ''}</span>
                    <span className="flex items-center gap-1">
                      <CalendarClock className="w-3 h-3" /> {new Date(b.starts_at).toLocaleDateString('ar-EG')} ← {b.ends_at ? new Date(b.ends_at).toLocaleDateString('ar-EG') : 'من غير نهاية'}
                    </span>
                    {b.coupon_code && (
                      <span dir="ltr" className="font-mono">
                        {b.coupon_code}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" onClick={async () => (await sb.from('promo_banners').update({ is_active: !b.is_active }).eq('id', b.id), load())} className="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold flex items-center gap-1">
                    <Power className="w-3.5 h-3.5" /> {b.is_active ? 'إيقاف' : 'تشغيل'}
                  </button>
                  <button type="button" aria-label="حذف العرض" onClick={async () => confirm('حذف العرض؟') && (await sb.from('promo_banners').delete().eq('id', b.id), load())} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
