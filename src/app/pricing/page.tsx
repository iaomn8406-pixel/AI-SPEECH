'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { convertPrice, formatPrice, type Currency } from '@/lib/pricing/format';
import type { Audience, Plan, PlanFeature, PlatformFeature, PlatformSettings } from '@/types/models';
import { Check, X, Crown, Loader2, Sparkles, Stethoscope, Users, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import CouponField from '@/components/market/CouponField';
import { receiptWhatsAppLink } from '@/lib/payments/manual';
import { Copy, MessageCircle } from 'lucide-react';

export default function PricingPage() {
  const { ready } = useStoreVersion();
  const profile = AppStore.getProfile();
  const [audience, setAudience] = useState<Audience>('parent');
  const [currency, setCurrency] = useState<Currency>('EGP');
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [data, setData] = useState<{ plans: Plan[]; features: PlatformFeature[]; planFeatures: PlanFeature[]; settings: PlatformSettings } | null>(null);
  const [checkout, setCheckout] = useState<Plan | null>(null);

  useEffect(() => {
    if (!ready) return;
    setCurrency(AppStore.getPreferredCurrency());
    if (profile?.role === 'specialist') setAudience('specialist');
    AppStore.loadPricing().then(setData);
  }, [ready, profile?.role]);

  const changeCurrency = (c: Currency) => {
    setCurrency(c);
    AppStore.setPreferredCurrency(c);
  };

  const plans = useMemo(
    () => (data?.plans || []).filter((p) => p.audience === audience && p.is_active).sort((a, b) => a.sort_order - b.sort_order),
    [data, audience]
  );
  const features = (data?.features || []).filter((f) => f.audience === audience && f.is_enabled).sort((a, b) => a.sort_order - b.sort_order);
  const rate = Number(data?.settings.usd_egp_rate) || 50;
  const currentPlan = AppStore.getPlanId();
  const pending = AppStore.getSubscriptions().find((s) => s.status === 'pending');

  const priceOf = (p: Plan) => convertPrice(cycle === 'yearly' ? p.price_yearly_usd : p.price_monthly_usd, currency, rate);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-700 bg-indigo-50 border border-indigo-100 px-3 py-1 rounded-full">
            <Crown className="w-3.5 h-3.5 text-amber-500" /> الباقات والأسعار
          </span>
          <h1 className="text-3xl sm:text-4xl font-black text-gray-900">اختار الباقة المناسبة لرحلة طفلك</h1>
          <p className="text-sm text-gray-600">ابدأ مجاناً، ورقّي وقت ما تحتاج مميزات أكتر. تقدر تلغي في أي وقت.</p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <div className="inline-flex bg-white border border-gray-200 p-1 rounded-2xl text-sm font-bold shadow-xs">
            <button type="button" onClick={() => setAudience('parent')} className={`px-4 py-2 rounded-xl flex items-center gap-1.5 ${audience === 'parent' ? 'bg-indigo-600 text-white' : 'text-gray-600'}`}>
              <Users className="w-4 h-4" /> لولي الأمر
            </button>
            <button type="button" onClick={() => setAudience('specialist')} className={`px-4 py-2 rounded-xl flex items-center gap-1.5 ${audience === 'specialist' ? 'bg-emerald-600 text-white' : 'text-gray-600'}`}>
              <Stethoscope className="w-4 h-4" /> للأخصائي
            </button>
          </div>
          <div className="inline-flex bg-white border border-gray-200 p-1 rounded-2xl text-sm font-bold shadow-xs">
            <button type="button" onClick={() => setCycle('monthly')} className={`px-4 py-2 rounded-xl ${cycle === 'monthly' ? 'bg-slate-900 text-white' : 'text-gray-600'}`}>
              شهري
            </button>
            <button type="button" onClick={() => setCycle('yearly')} className={`px-4 py-2 rounded-xl ${cycle === 'yearly' ? 'bg-slate-900 text-white' : 'text-gray-600'}`}>
              سنوي
            </button>
          </div>
          <div className="inline-flex bg-white border border-gray-200 p-1 rounded-2xl text-sm font-bold shadow-xs" role="group" aria-label="العملة">
            <button type="button" onClick={() => changeCurrency('EGP')} className={`px-4 py-2 rounded-xl ${currency === 'EGP' ? 'bg-amber-500 text-white' : 'text-gray-600'}`}>
              ج.م
            </button>
            <button type="button" onClick={() => changeCurrency('USD')} className={`px-4 py-2 rounded-xl ${currency === 'USD' ? 'bg-amber-500 text-white' : 'text-gray-600'}`}>
              USD $
            </button>
          </div>
        </div>
        {cycle === 'yearly' && data?.settings.yearly_discount_note && (
          <p className="text-center text-xs font-bold text-emerald-700">{data.settings.yearly_discount_note}</p>
        )}

        {pending && (
          <div className="max-w-2xl mx-auto p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 text-center">
            طلب اشتراكك قيد المراجعة وسيتم تفعيله قريباً. <Link href="/account" className="font-bold underline">متابعة الطلب</Link>
          </div>
        )}

        {!data ? (
          <div className="flex justify-center p-16">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          </div>
        ) : plans.length === 0 ? (
          <p className="text-center text-sm text-gray-500">لا توجد باقات متاحة حالياً.</p>
        ) : (
          <div className={`grid grid-cols-1 gap-5 ${plans.length >= 3 ? 'md:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-2 max-w-4xl mx-auto'}`}>
            {plans.map((p) => {
              const price = priceOf(p);
              const isCurrent = currentPlan === p.id;
              const wrongRole = Boolean(profile && profile.role !== 'admin' && profile.role !== p.audience);
              const monthlyEquivalent = cycle === 'yearly' && price > 0 ? price / 12 : null;
              return (
                <div
                  key={p.id}
                  className={`relative bg-white rounded-3xl p-6 border flex flex-col ${
                    p.is_highlighted ? 'border-indigo-500 shadow-xl shadow-indigo-100 lg:-translate-y-2' : 'border-gray-200 shadow-sm'
                  }`}
                >
                  {p.is_highlighted && (
                    <span className="absolute -top-3 right-1/2 translate-x-1/2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-[11px] font-black px-3 py-1 rounded-full flex items-center gap-1 whitespace-nowrap">
                      <Sparkles className="w-3 h-3" /> الأكثر طلباً
                    </span>
                  )}
                  <h2 className="text-xl font-black text-gray-900">{p.name_ar}</h2>
                  <p className="text-xs text-gray-500 mt-1 min-h-[2rem]">{p.description_ar}</p>
                  <div className="my-5">
                    <span className="text-4xl font-black text-gray-900">{formatPrice(price, currency)}</span>
                    {price > 0 && <span className="text-sm text-gray-500"> / {cycle === 'yearly' ? 'سنة' : 'شهر'}</span>}
                    {monthlyEquivalent && (
                      <p className="text-[11px] text-gray-400 mt-1">≈ {formatPrice(Math.round(monthlyEquivalent * 100) / 100, currency)} شهرياً</p>
                    )}
                  </div>

                  <ul className="space-y-2.5 flex-1 mb-6">
                    {features.map((f) => {
                      const cell = data.planFeatures.find((m) => m.plan_id === p.id && m.feature_key === f.key);
                      const on = Boolean(cell?.included);
                      return (
                        <li key={f.key} className={`flex items-start gap-2 text-sm ${on ? 'text-gray-800' : 'text-gray-400'}`}>
                          {on ? <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> : <X className="w-4 h-4 shrink-0 mt-0.5" />}
                          <span>
                            {f.name_ar}
                            {on && cell?.limit_value != null && (
                              <span className="text-xs text-indigo-600 font-bold">
                                {' '}
                                ({cell.limit_value} {f.limit_label || ''})
                              </span>
                            )}
                            {on && cell?.limit_value == null && f.limit_label && <span className="text-xs text-emerald-600 font-bold"> (بلا حدود)</span>}
                            {f.is_ai && on && <span className="mr-1 text-[9px] font-black bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded">AI</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>

                  {isCurrent ? (
                    <div className="w-full py-3 rounded-2xl bg-emerald-50 text-emerald-700 font-black text-sm text-center flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> باقتك الحالية
                    </div>
                  ) : price === 0 ? (
                    <Link href={profile ? (profile.role === 'specialist' ? '/specialist' : '/parent') : '/register'} className="w-full py-3 rounded-2xl border border-gray-200 text-gray-800 font-black text-sm text-center hover:bg-gray-50">
                      {profile ? 'لوحتي' : 'ابدأ مجاناً'}
                    </Link>
                  ) : !profile ? (
                    <Link href="/register" className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-black text-sm text-center">
                      سجّل واشترك
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={wrongRole || Boolean(pending)}
                      onClick={() => setCheckout(p)}
                      className={`w-full py-3 rounded-2xl font-black text-sm disabled:opacity-50 ${p.is_highlighted ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white' : 'bg-slate-900 text-white'}`}
                    >
                      {wrongRole ? 'غير متاحة لنوع حسابك' : 'اشترك الآن'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <p className="text-center text-[11px] text-gray-400">
          الأسعار بالجنيه محسوبة على سعر صرف {rate} ج.م للدولار وقد تتغير. الأسعار شاملة كل المميزات الموضحة.
        </p>
      </main>

      {checkout && data && (
        <CheckoutModal plan={checkout} cycle={cycle} currency={currency} amount={priceOf(checkout)} instructions={data.settings.payment_instructions} onClose={() => setCheckout(null)} />
      )}

      <Footer />
      <MobileNav />
    </div>
  );
}

function CheckoutModal({
  plan,
  cycle,
  currency,
  amount,
  instructions,
  onClose,
}: {
  plan: Plan;
  cycle: 'monthly' | 'yearly';
  currency: Currency;
  amount: number;
  instructions: string;
  onClose: () => void;
}) {
  const payNumbers = AppStore.getSettings().manual_pay_numbers || [];
  const adminWhatsApp = AppStore.getSettings().admin_whatsapp || '';
  const [copied, setCopied] = useState<string | null>(null);
  const [method, setMethod] = useState(payNumbers[0]?.methods[0] || 'InstaPay');
  const [reference, setReference] = useState('');
  const [payCfg, setPayCfg] = useState<{ online: boolean; manual: boolean } | null>(null);
  const [mode, setMode] = useState<'online' | 'manual'>('online');
  const [phone, setPhone] = useState(AppStore.getProfile()?.phone || '');
  const [coupon, setCoupon] = useState<{ code: string; discount: number } | null>(null);
  // الكوبون بيتحسب بالجنيه؛ لو العرض بالدولار نحوّل الخصم
  const rate = AppStore.getSettings().usd_egp_rate || 50;
  const discountShown = coupon ? (currency === 'USD' ? Math.round((coupon.discount / rate) * 100) / 100 : coupon.discount) : 0;
  const finalAmount = Math.max(0, amount - discountShown);
  const amountEgp = currency === 'USD' ? Math.ceil(amount * rate) : amount;

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((c) => {
        setPayCfg(c);
        setMode(c.online ? 'online' : 'manual');
      })
      .catch(() => setPayCfg({ online: false, manual: true }));
  }, []);

  const payOnline = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/payments/paymob/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_id: plan.id, billing_cycle: cycle, phone, coupon_code: coupon?.code }),
      });
      const d = await res.json();
      if (!res.ok || !d.url) throw new Error(d.error || 'تعذر فتح صفحة الدفع');
      window.location.href = d.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطأ');
      setBusy(false);
    }
  };
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'online') return payOnline();
    if (!adminWhatsApp && reference.trim().length < 3) return setError('اكتب رقم العملية أو رقم المحفظة اللي حولت منها');
    setBusy(true);
    setError('');
    try {
      await AppStore.requestSubscription({ plan_id: plan.id, billing_cycle: cycle, currency, payment_method: method, payment_reference: reference.trim(), coupon_code: coupon?.code });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الطلب');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[92dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {done ? (
          <div className="text-center space-y-3 py-4">
            <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-500" />
            <h3 className="text-lg font-black">تم استلام طلبك!</h3>
            <p className="text-sm text-gray-600">هنراجع التحويل ونفعّل باقتك في أقرب وقت، وهيوصلك إشعار فور التفعيل.</p>
            {(() => {
              const me = AppStore.getProfile();
              const link =
                me && adminWhatsApp
                  ? receiptWhatsAppLink({
                      adminNumber: adminWhatsApp,
                      name: me.full_name,
                      email: me.email,
                      userId: me.id,
                      plan: plan.name_ar,
                      cycle: cycle === 'yearly' ? 'سنوي' : 'شهري',
                      amount: formatPrice(finalAmount, currency),
                      method,
                      reference: reference.trim(),
                    })
                  : null;
              return link ? (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#25D366] text-white text-sm font-black"
                >
                  <MessageCircle className="w-5 h-5" /> ابعت إيصال التحويل على واتساب
                </a>
              ) : null;
            })()}
            <Link href="/account" className="inline-block px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">
              متابعة الطلب
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <h3 className="text-lg font-black">الاشتراك في باقة {plan.name_ar}</h3>
              <p className="text-sm text-gray-600">
                المبلغ المطلوب: <b className="text-indigo-700">{formatPrice(finalAmount, currency)}</b> ({cycle === 'yearly' ? 'سنوي' : 'شهري'})
                {coupon && <span className="text-gray-400 line-through mr-2">{formatPrice(amount, currency)}</span>}
              </p>
            </div>
            <CouponField target="subscriptions" amount={amountEgp} onChange={setCoupon} />
            {!payCfg ? (
              <div className="flex justify-center py-4">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              </div>
            ) : (
              payCfg.online &&
              payCfg.manual && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl text-xs font-bold">
                  <button type="button" onClick={() => setMode('online')} className={`py-2.5 rounded-lg ${mode === 'online' ? 'bg-white shadow' : ''}`}>
                    💳 دفع أونلاين فوري
                  </button>
                  <button type="button" onClick={() => setMode('manual')} className={`py-2.5 rounded-lg ${mode === 'manual' ? 'bg-white shadow' : ''}`}>
                    🏦 تحويل يدوي
                  </button>
                </div>
              )
            )}
            {payCfg && mode === 'online' && (
              <div className="space-y-3">
                <p className="text-sm text-gray-600 leading-relaxed">
                  ادفع بالكارت (فيزا/ماستر/ميزة) أو المحفظة (فودافون كاش وغيرها) عن طريق Paymob، وباقتك هتتفعل أوتوماتيك فور نجاح الدفع.
                  {currency === 'USD' && <b className="block text-indigo-700 mt-1">الدفع بيتم بالجنيه المصري بما يعادل السعر.</b>}
                </p>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-gray-700">رقم الموبايل</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm text-right" />
                </label>
              </div>
            )}
            {payCfg && mode === 'manual' && payNumbers.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-gray-700">حوّل المبلغ على:</p>
                {payNumbers.map((n) => (
                  <div key={n.number} className="p-3 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-black text-lg text-gray-900 font-mono" dir="ltr">
                        {n.number}
                      </p>
                      <p className="text-[11px] font-bold text-indigo-700">{n.methods.join(' • ')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(n.number).catch(() => {});
                        setCopied(n.number);
                        setTimeout(() => setCopied(null), 1500);
                      }}
                      className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold flex items-center gap-1 shrink-0"
                    >
                      {copied === n.number ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      {copied === n.number ? 'اتنسخ' : 'نسخ'}
                    </button>
                  </div>
                ))}
                {adminWhatsApp && <p className="text-[11px] text-gray-500">بعد التحويل اضغط «تأكيد الطلب»، وهيظهرلك زرار تبعت بيه صورة الإيصال على واتساب.</p>}
              </div>
            )}
            {payCfg && mode === 'manual' && instructions && <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 leading-relaxed whitespace-pre-wrap">{instructions}</div>}
            {payCfg && mode === 'manual' && (<>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-gray-700">طريقة الدفع</span>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm">
                {[...new Set([...payNumbers.flatMap((n) => n.methods), 'InstaPay', 'فودافون كاش', 'اتصالات كاش', 'أورنج كاش', 'تحويل بنكي', 'أخرى'])].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-gray-700">رقم العملية / الرقم المحوَّل منه{adminWhatsApp ? ' (اختياري)' : ''}</span>
              <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            </label>
            </>)}
            {error && <p className="text-xs text-rose-600 font-bold">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy || !payCfg || (!payCfg.online && !payCfg.manual)} className="flex-1 py-3 rounded-xl bg-indigo-600 text-white font-black text-sm disabled:opacity-60">
                {busy ? 'جاري التحويل...' : mode === 'online' ? `ادفع ${formatPrice(finalAmount, currency)}` : 'تأكيد طلب الاشتراك'}
              </button>
              <button type="button" onClick={onClose} className="px-4 rounded-xl bg-slate-100 font-bold text-sm">
                إلغاء
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
