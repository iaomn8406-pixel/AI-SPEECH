'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { X, Crown, Gift, Zap, Ticket, Loader2, Trash2, Copy, Check, RefreshCw, Ban, Route } from 'lucide-react';
import UserJourney from './UserJourney';
import { AppStore } from '@/lib/store/app-store';
import type { Plan, PlatformFeature, Subscription } from '@/types/models';

interface Bonus {
  id: string;
  feature_key: string;
  extra: number;
  expires_at: string | null;
  note: string | null;
  created_at: string;
}
interface Coupon {
  id: string;
  code: string;
  percent_off: number;
  amount_off_egp: number;
  applies_to: string;
  used_count: number;
  max_uses: number | null;
  expires_at: string | null;
  is_active: boolean;
}
export interface ManagedUser {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' }) : 'من غير انتهاء');
const isActive = (s: Subscription) => s.status === 'active' && (!s.expires_at || new Date(s.expires_at) > new Date());

/** إدارة مستخدم واحد: اشتراكه، كريديت إضافي، وعروض خاصة بيه هو بس */
export default function ManageUserModal({
  user,
  plans,
  subs,
  onClose,
  onDone,
}: {
  user: ManagedUser;
  plans: Plan[];
  subs: Subscription[];
  onClose: () => void;
  onDone: () => void;
}) {
  const sb = AppStore.supabase!;
  const [tab, setTab] = useState<'plan' | 'credit' | 'offer' | 'journey'>('plan');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [features, setFeatures] = useState<PlatformFeature[]>([]);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  const options = plans.filter((p) => p.audience === user.role && !p.is_default);
  const mine = subs.filter((s) => s.user_id === user.id);
  const active = mine.find(isActive) || null;

  // الاشتراك
  const [planId, setPlanId] = useState(options[0]?.id || '');
  const [months, setMonths] = useState(1);
  const [price, setPrice] = useState(0);
  // الكريديت
  const [feature, setFeature] = useState('');
  const [extra, setExtra] = useState(5);
  const [bonusDays, setBonusDays] = useState(30);
  const [note, setNote] = useState('');
  // العرض
  const [percent, setPercent] = useState(30);
  const [appliesTo, setAppliesTo] = useState<'all' | 'subscriptions' | 'bookings' | 'courses'>('subscriptions');
  const [offerDays, setOfferDays] = useState(14);

  const loadExtras = useCallback(
    () =>
      Promise.all([
        sb.from('user_bonuses').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        sb.from('coupons').select('*').eq('only_user_id', user.id).order('created_at', { ascending: false }),
      ]).then(([b, c]) => {
        setBonuses((b.data as Bonus[]) || []);
        setCoupons((c.data as Coupon[]) || []);
      }),
    [sb, user.id]
  );

  useEffect(() => {
    AppStore.loadPricing().then((d) => {
      const list = d.features.filter((f) => f.audience === user.role && f.is_enabled);
      setFeatures(list);
      setFeature((cur) => cur || list[0]?.key || '');
    });
    void loadExtras();
  }, [loadExtras, user.role]);

  const notify = (title: string, body: string, link = '/account') => sb.from('notifications').insert({ user_id: user.id, type: 'subscription', title, body, link });
  const done = async (text: string) => {
    setMsg(text);
    onDone();
    await loadExtras();
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'حصل خطأ');
    } finally {
      setBusy(false);
    }
  };

  const grant = () =>
    run(async () => {
      if (!planId) throw new Error('اختار باقة');
      const expires = new Date();
      expires.setMonth(expires.getMonth() + months);
      const { data, error } = await sb
        .from('subscriptions')
        .insert({ user_id: user.id, plan_id: planId, billing_cycle: months >= 12 ? 'yearly' : 'monthly', currency: 'EGP', payment_method: price > 0 ? 'تفعيل من الإدارة' : 'هدية من الإدارة' })
        .select('id')
        .single();
      if (error || !data) throw new Error(error?.message || 'تعذر الإنشاء');
      const up = await sb.from('subscriptions').update({ status: 'active', amount: price, starts_at: new Date().toISOString(), expires_at: expires.toISOString() }).eq('id', data.id);
      if (up.error) throw new Error(up.error.message);
      await notify(price > 0 ? 'تم تفعيل اشتراكك 🎉' : 'وصلتك هدية: باقة مميزة 🎁', `باقة ${plans.find((p) => p.id === planId)?.name_ar || ''} لمدة ${months} شهر`);
      await done('اتفعّلت الباقة ✓');
    });

  const extend = () =>
    run(async () => {
      if (!active) return;
      const base = active.expires_at && new Date(active.expires_at) > new Date() ? new Date(active.expires_at) : new Date();
      base.setMonth(base.getMonth() + months);
      const { error } = await sb.from('subscriptions').update({ expires_at: base.toISOString() }).eq('id', active.id);
      if (error) throw new Error(error.message);
      await notify('اتجدد اشتراكك ✓', `اشتراكك مستمر لحد ${fmt(base.toISOString())}`);
      await done(`اتجدد لحد ${fmt(base.toISOString())} ✓`);
    });

  const cancel = () =>
    run(async () => {
      if (!active || !confirm(`إلغاء اشتراك ${user.full_name}؟ هيرجع للباقة المجانية فوراً.`)) return;
      const { error } = await sb.from('subscriptions').update({ status: 'cancelled' }).eq('id', active.id);
      if (error) throw new Error(error.message);
      await notify('تم إلغاء اشتراكك', 'تواصل معنا لو محتاج أي مساعدة.');
      await done('اتلغى الاشتراك ✓');
    });

  const addBonus = () =>
    run(async () => {
      if (!feature || extra < 1) throw new Error('اختار الميزة والعدد');
      const expires = bonusDays > 0 ? new Date(Date.now() + bonusDays * 86400000).toISOString() : null;
      const { error } = await sb.from('user_bonuses').insert({ user_id: user.id, feature_key: feature, extra, expires_at: expires, note: note.trim() || null });
      if (error) throw new Error(error.message);
      const fname = features.find((f) => f.key === feature)?.name_ar || feature;
      await notify('وصلك رصيد إضافي 🎁', `+${extra} في «${fname}»${expires ? ` لحد ${fmt(expires)}` : ''}`);
      setNote('');
      await done('اتضاف الكريديت ✓');
    });

  const removeBonus = (id: string) =>
    run(async () => {
      const { error } = await sb.from('user_bonuses').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await done('اتشال ✓');
    });

  const addOffer = () =>
    run(async () => {
      if (percent < 1 || percent > 100) throw new Error('نسبة الخصم من 1 لـ 100');
      const code = `NUTQ-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const expires = offerDays > 0 ? new Date(Date.now() + offerDays * 86400000).toISOString() : null;
      // only_user_id: الكوبون بيشتغل لصاحبه بس، ولو بعته لحد تاني مش هيقبل
      const { error } = await sb.from('coupons').insert({
        code,
        description: `عرض خاص لـ ${user.full_name}`,
        percent_off: percent,
        applies_to: appliesTo,
        max_uses: 1,
        only_user_id: user.id,
        expires_at: expires,
      });
      if (error) throw new Error(error.message);
      await notify('عرض خاص ليك إنت بس 🎉', `خصم ${percent}% بكود ${code}${expires ? ` لحد ${fmt(expires)}` : ''}`, '/pricing');
      await done(`اتعمل العرض بكود ${code} ✓`);
    });

  const copy = (t: string) => {
    navigator.clipboard?.writeText(t).catch(() => {});
    setCopied(t);
    setTimeout(() => setCopied(null), 1500);
  };

  const input = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';
  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92dvh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-black text-lg text-gray-900 truncate">{user.full_name}</h3>
            <p className="text-xs text-gray-500 truncate" dir="ltr">
              {user.email}
            </p>
            <p className={`mt-1.5 inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-full ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
              <Crown className="w-3.5 h-3.5" />
              {active ? `مشترك: ${plans.find((p) => p.id === active.plan_id)?.name_ar || active.plan_id} لحد ${fmt(active.expires_at)}` : 'باقة مجانية'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="p-2 rounded-xl hover:bg-gray-100 shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 grid grid-cols-4 gap-1 text-[11px] sm:text-xs font-bold">
          {(
            [
              ['plan', 'الاشتراك', Crown],
              ['credit', 'كريديت إضافي', Zap],
              ['offer', 'عرض خاص', Ticket],
              ['journey', 'الرحلة', Route],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`py-2 sm:py-2.5 rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap ${tab === k ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {tab === 'journey' && <UserJourney userId={user.id} />}
          {tab === 'plan' && (
            <>
              {active && (
                <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 space-y-3">
                  <p className="text-sm font-black text-emerald-800">الاشتراك الحالي</p>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="space-y-1">
                      <span className="block text-[11px] font-bold text-gray-700">مدّه كام شهر</span>
                      <input type="number" min={1} max={36} value={months} onChange={(e) => setMonths(Math.max(1, Number(e.target.value) || 1))} className={`${input} w-24`} />
                    </label>
                    <button type="button" disabled={busy} onClick={extend} className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-60">
                      <RefreshCw className="w-4 h-4" /> تجديد
                    </button>
                    <button type="button" disabled={busy} onClick={cancel} className="px-4 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 text-sm font-bold flex items-center gap-1.5 disabled:opacity-60">
                      <Ban className="w-4 h-4" /> إلغاء الاشتراك
                    </button>
                  </div>
                </div>
              )}
              {options.length === 0 ? (
                <p className="text-sm text-gray-500">مفيش باقات مدفوعة لنوع الحساب ده.</p>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm font-black text-gray-900 flex items-center gap-1.5">
                    <Gift className="w-4 h-4 text-amber-500" /> {active ? 'تفعيل باقة جديدة' : 'تفعيل باقة أو هدية'}
                  </p>
                  <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={input}>
                    {options.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name_ar}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="block text-[11px] font-bold text-gray-700">المدة بالشهور</span>
                      <input type="number" min={1} max={36} value={months} onChange={(e) => setMonths(Math.max(1, Number(e.target.value) || 1))} className={input} />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-bold text-gray-700">المبلغ المدفوع (0 = هدية)</span>
                      <input type="number" min={0} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} className={input} />
                    </label>
                  </div>
                  <button type="button" disabled={busy} onClick={grant} className="w-full py-3 rounded-xl bg-amber-500 text-white text-sm font-black disabled:opacity-60">
                    {price > 0 ? 'تفعيل الاشتراك' : 'منح الباقة هدية 🎁'}
                  </button>
                </div>
              )}
              {mine.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-gray-500">سجل الاشتراكات</p>
                  {mine.slice(0, 6).map((s) => (
                    <p key={s.id} className="text-xs text-gray-700 flex justify-between gap-2">
                      <span className="truncate">
                        {plans.find((p) => p.id === s.plan_id)?.name_ar || s.plan_id} • {s.payment_method || '—'}
                      </span>
                      <span className="shrink-0 font-bold">{s.status === 'active' ? (isActive(s) ? `نشط لحد ${fmt(s.expires_at)}` : 'منتهي') : s.status === 'pending' ? 'بانتظار المراجعة' : s.status === 'cancelled' ? 'ملغي' : s.status}</span>
                    </p>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'credit' && (
            <>
              <p className="text-xs text-gray-500 leading-relaxed">الكريديت بيتضاف على حد باقته في ميزة معيّنة، وبيفتح الميزة حتى لو مش موجودة في باقته، لحد تاريخ الانتهاء.</p>
              <select value={feature} onChange={(e) => setFeature(e.target.value)} className={input}>
                {features.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.icon} {f.name_ar}
                    {f.limit_label ? ` (${f.limit_label})` : ''}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] font-bold text-gray-700">العدد الإضافي</span>
                  <input type="number" min={1} value={extra} onChange={(e) => setExtra(Math.max(1, Number(e.target.value) || 1))} className={input} />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] font-bold text-gray-700">صالح كام يوم (0 = دايماً)</span>
                  <input type="number" min={0} value={bonusDays} onChange={(e) => setBonusDays(Math.max(0, Number(e.target.value) || 0))} className={input} />
                </label>
              </div>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (اختياري): تعويض، هدية..." className={input} />
              <button type="button" disabled={busy || !feature} onClick={addBonus} className="w-full py-3 rounded-xl bg-indigo-600 text-white text-sm font-black disabled:opacity-60">
                إضافة الكريديت
              </button>
              {bonuses.length > 0 && (
                <div className="space-y-1.5">
                  {bonuses.map((b) => (
                    <div key={b.id} className="p-2.5 rounded-xl bg-gray-50 flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate">
                        +{b.extra} {features.find((f) => f.key === b.feature_key)?.name_ar || b.feature_key} • لحد {fmt(b.expires_at)}
                        {b.note ? ` • ${b.note}` : ''}
                      </span>
                      <button type="button" aria-label="حذف" onClick={() => removeBonus(b.id)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'offer' && (
            <>
              <p className="text-xs text-gray-500 leading-relaxed">العرض بيتعمل بكود خصم مربوط بحساب {user.full_name} بس: لو بعته لحد تاني الكود مش هيشتغل معاه، وبيتستخدم مرة واحدة.</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] font-bold text-gray-700">نسبة الخصم %</span>
                  <input type="number" min={1} max={100} value={percent} onChange={(e) => setPercent(Number(e.target.value) || 0)} className={input} />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] font-bold text-gray-700">صالح كام يوم (0 = دايماً)</span>
                  <input type="number" min={0} value={offerDays} onChange={(e) => setOfferDays(Math.max(0, Number(e.target.value) || 0))} className={input} />
                </label>
              </div>
              <select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value as typeof appliesTo)} className={input}>
                <option value="subscriptions">على الاشتراكات</option>
                <option value="bookings">على حجز الجلسات</option>
                <option value="courses">على الكورسات</option>
                <option value="all">على أي حاجة</option>
              </select>
              <button type="button" disabled={busy} onClick={addOffer} className="w-full py-3 rounded-xl bg-pink-600 text-white text-sm font-black disabled:opacity-60">
                إنشاء العرض وإرسال إشعار له
              </button>
              {coupons.length > 0 && (
                <div className="space-y-1.5">
                  {coupons.map((c) => (
                    <div key={c.id} className="p-2.5 rounded-xl bg-gray-50 flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate">
                        <b className="font-mono" dir="ltr">
                          {c.code}
                        </b>{' '}
                        • {Number(c.percent_off) ? `${Number(c.percent_off)}%` : `${Number(c.amount_off_egp)} ج.م`} • {c.used_count >= (c.max_uses || Infinity) ? 'اتستخدم' : `لحد ${fmt(c.expires_at)}`}
                      </span>
                      <button type="button" aria-label="نسخ الكود" onClick={() => copy(c.code)} className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-100 shrink-0">
                        {copied === c.code ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {busy && <Loader2 className="w-5 h-5 animate-spin text-indigo-600 mx-auto" />}
          {msg && <p className="text-sm font-bold text-center text-emerald-700">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
