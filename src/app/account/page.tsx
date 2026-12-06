'use client';

import React, { useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import type { Plan, PlatformFeature } from '@/types/models';
import { Crown, User, Gauge, Receipt, Save, KeyRound } from 'lucide-react';
import Link from 'next/link';
import NotificationPrefsCard from '@/components/common/NotificationPrefsCard';
import ReferralCard from '@/components/common/ReferralCard';

const STATUS: Record<string, [string, string]> = {
  pending: ['بانتظار المراجعة', 'bg-amber-100 text-amber-800'],
  active: ['نشط', 'bg-emerald-100 text-emerald-800'],
  rejected: ['مرفوض', 'bg-rose-100 text-rose-800'],
  cancelled: ['ملغي', 'bg-slate-100 text-slate-700'],
  expired: ['منتهي', 'bg-slate-100 text-slate-500'],
};

export default function AccountPage() {
  useStoreVersion();
  const profile = AppStore.getProfile();
  const subs = AppStore.getSubscriptions();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [features, setFeatures] = useState<PlatformFeature[]>([]);
  const [name, setName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [msg, setMsg] = useState('');
  const [payment, setPayment] = useState<string | null>(null);

  // رجوع من صفحة الدفع: التفعيل بيوصل من Paymob خلال ثواني، فبنحدّث البيانات
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get('payment');
    if (!p) return;
    setPayment(p);
    window.history.replaceState(null, '', '/account');
    if (p === 'success') {
      const t1 = setTimeout(() => AppStore.hydrate(true), 2500);
      const t2 = setTimeout(() => AppStore.hydrate(true), 8000);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, []);

  useEffect(() => {
    AppStore.loadPricing().then((d) => {
      setPlans(d.plans);
      setFeatures(d.features);
    });
  }, []);

  if (!profile) return null;
  const planId = AppStore.getPlanId();
  const plan = plans.find((p) => p.id === planId);
  const active = subs.find((s) => s.status === 'active');
  const myFeatures = features.filter((f) => profile.role === 'admin' || f.audience === profile.role);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await AppStore.updateProfile({ full_name: name.trim(), phone: phone.trim() || null });
      setMsg('تم الحفظ ✓');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'خطأ');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <h1 className="text-2xl sm:text-3xl font-black text-gray-900">حسابي واشتراكي</h1>
        {payment && (
          <div
            className={`p-4 rounded-2xl border text-sm font-bold ${
              payment === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {payment === 'success'
              ? 'تم الدفع بنجاح 🎉 باقتك بتتفعل دلوقتي — لو متحدثتش خلال دقيقة اعمل تحديث للصفحة.'
              : 'العملية متمتش. مفيش أي مبلغ اتخصم لو الدفع فشل — جرّب تاني أو استخدم التحويل اليدوي.'}
          </div>
        )}
        <NotificationPrefsCard />
        {profile.role !== 'admin' && <ReferralCard />}

        <section className="bg-gradient-to-l from-indigo-600 to-purple-700 text-white rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-indigo-200 font-bold flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-yellow-300" /> باقتك الحالية
            </p>
            <p className="text-2xl font-black mt-1">{profile.role === 'admin' ? 'مدير (كل المميزات)' : plan?.name_ar || 'المجانية'}</p>
            {active?.expires_at && <p className="text-xs text-indigo-100 mt-1">تتجدد/تنتهي في {new Date(active.expires_at).toLocaleDateString('ar-EG')}</p>}
          </div>
          {profile.role !== 'admin' && (
            <Link href="/pricing" className="px-5 py-2.5 rounded-xl bg-white text-indigo-700 font-black text-sm text-center">
              ترقية / تغيير الباقة
            </Link>
          )}
        </section>

        {profile.role !== 'admin' && (
          <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-4">
            <h2 className="font-black text-gray-900 flex items-center gap-2">
              <Gauge className="w-5 h-5 text-indigo-600" /> استخدامك للمميزات
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {myFeatures.map((f) => {
                const c = AppStore.checkFeature(f.key);
                const ent = AppStore.getEntitlement(f.key);
                return (
                  <div key={f.key} className={`p-3 rounded-2xl border ${ent.allowed ? 'border-gray-100 bg-slate-50' : 'border-dashed border-gray-200 opacity-60'}`}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-gray-800">
                        {f.icon} {f.name_ar}
                      </span>
                      <span className="text-xs font-bold text-gray-500">
                        {!ent.allowed ? 'غير متاحة' : ent.limit === null ? 'بلا حدود' : `${c.used}/${ent.limit}`}
                      </span>
                    </div>
                    {ent.allowed && ent.limit !== null && (
                      <div className="mt-2 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${Math.min(100, (c.used / Math.max(1, ent.limit)) * 100)}%` }} />
                      </div>
                    )}
                    {ent.limit !== null && f.limit_label && <p className="text-[10px] text-gray-400 mt-1">{f.limit_label}</p>}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-3">
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-amber-500" /> طلبات الاشتراك
          </h2>
          {subs.length === 0 ? (
            <p className="text-sm text-gray-500">لا توجد طلبات اشتراك بعد.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {subs.map((s) => {
                const [label, cls] = STATUS[s.status];
                return (
                  <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-bold text-gray-900">
                        {plans.find((p) => p.id === s.plan_id)?.name_ar || s.plan_id} • {s.billing_cycle === 'yearly' ? 'سنوي' : 'شهري'}
                      </p>
                      <p className="text-xs text-gray-500">
                        {Number(s.amount).toLocaleString('ar-EG')} {s.currency === 'EGP' ? 'ج.م' : '$'} • {new Date(s.created_at).toLocaleDateString('ar-EG')}
                        {s.admin_note ? ` • ${s.admin_note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-black px-2.5 py-1 rounded-full ${cls}`}>{label}</span>
                      {s.status === 'pending' && (
                        <button type="button" onClick={() => AppStore.cancelSubscription(s.id)} className="text-xs font-bold text-rose-600">
                          إلغاء الطلب
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6">
          <form onSubmit={save} className="space-y-3 max-w-md">
            <h2 className="font-black text-gray-900 flex items-center gap-2">
              <User className="w-5 h-5 text-indigo-600" /> بياناتي
            </h2>
            <p dir="ltr" className="text-xs text-gray-500 text-right">
              {profile.email}
            </p>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الموبايل (اختياري)" dir="ltr" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm text-right" />
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm flex items-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ
              </button>
              <Link href="/reset-password" className="px-5 py-2.5 rounded-xl bg-slate-100 font-bold text-sm flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" /> تغيير كلمة المرور
              </Link>
            </div>
            {msg && <p className="text-xs font-bold text-emerald-700">{msg}</p>}
          </form>
        </section>
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
