'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import AdminHero from '@/components/admin/AdminHero';
import { AppStore } from '@/lib/store/app-store';
import { PAY_METHODS } from '@/lib/payments/manual';
import type { Audience, Plan, PlanFeature, PlatformFeature, PlatformSettings } from '@/types/models';
import { Coins, Save, Plus, Power, Star, Trash2, Loader2, CheckCircle2, Sparkles, Settings2, Crown } from 'lucide-react';

export default function AdminPlansPage() {
  const [audience, setAudience] = useState<Audience>('parent');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [features, setFeatures] = useState<PlatformFeature[]>([]);
  const [matrix, setMatrix] = useState<PlanFeature[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [payToggles, setPayToggles] = useState({ online: true, manual: true });
  const [commission, setCommission] = useState(15);

  useEffect(() => {
    AppStore.supabase
      ?.from('platform_settings')
      .select('key, value')
      .in('key', ['online_payment_enabled', 'manual_payment_enabled', 'commission_percent'])
      .then(({ data }) => {
        const m = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
        setPayToggles({ online: m.online_payment_enabled !== false, manual: m.manual_payment_enabled !== false });
        if (m.commission_percent !== undefined) setCommission(Number(m.commission_percent) || 0);
      });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await AppStore.loadPricing();
    setPlans(data.plans);
    setFeatures(data.features);
    setMatrix(data.planFeatures);
    setSettings(data.settings);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(''), 2500);
  };

  const sb = AppStore.supabase!;

  const saveSettings = async () => {
    if (!settings) return;
    const rows = [
      { key: 'usd_egp_rate', value: Number(settings.usd_egp_rate) || 50 },
      { key: 'default_currency', value: settings.default_currency },
      { key: 'payment_instructions', value: settings.payment_instructions },
      { key: 'manual_pay_numbers', value: (settings.manual_pay_numbers || []).filter((n) => n.number.trim()).map((n) => ({ number: n.number.trim(), methods: n.methods })) },
      { key: 'admin_whatsapp', value: (settings.admin_whatsapp || '').trim() },
      { key: 'yearly_discount_note', value: settings.yearly_discount_note },
      { key: 'online_payment_enabled', value: payToggles.online },
      { key: 'manual_payment_enabled', value: payToggles.manual },
      { key: 'commission_percent', value: Math.min(90, Math.max(0, commission)) },
    ].map((r) => ({ ...r, updated_at: new Date().toISOString() }));
    const { error } = await sb.from('platform_settings').upsert(rows);
    flash(error ? error.message : 'تم حفظ الإعدادات ✓');
  };

  const savePlan = async (p: Plan) => {
    const { error } = await sb
      .from('plans')
      .update({
        name_ar: p.name_ar,
        description_ar: p.description_ar,
        price_monthly_usd: Number(p.price_monthly_usd) || 0,
        price_yearly_usd: Number(p.price_yearly_usd) || 0,
        is_active: p.is_active,
        is_highlighted: p.is_highlighted,
        is_default: p.is_default,
        sort_order: p.sort_order,
      })
      .eq('id', p.id);
    flash(error ? error.message : `تم حفظ باقة ${p.name_ar} ✓`);
  };

  const addPlan = async () => {
    const name = prompt('اسم الباقة الجديدة:');
    if (!name) return;
    const id = `${audience === 'parent' ? 'parent' : 'spec'}-${Date.now().toString(36)}`;
    const { error } = await sb.from('plans').insert({
      id,
      audience,
      name_ar: name,
      description_ar: '',
      price_monthly_usd: 5,
      price_yearly_usd: 50,
      sort_order: plans.filter((p) => p.audience === audience).length + 1,
    });
    if (error) return flash(error.message);
    load();
  };

  const deletePlan = async (p: Plan) => {
    if (!confirm(`حذف باقة ${p.name_ar}؟ (لو عليها اشتراكات، الأفضل إيقافها بدل الحذف)`)) return;
    const { error } = await sb.from('plans').delete().eq('id', p.id);
    if (error) return flash('لا يمكن حذفها لوجود اشتراكات عليها — قم بإيقافها بدلاً من ذلك.');
    load();
  };

  const setCell = async (planId: string, featureKey: string, patch: Partial<PlanFeature>) => {
    const current = matrix.find((m) => m.plan_id === planId && m.feature_key === featureKey) || {
      plan_id: planId,
      feature_key: featureKey,
      included: false,
      limit_value: null,
    };
    const next = { ...current, ...patch };
    setMatrix((m) => [...m.filter((x) => !(x.plan_id === planId && x.feature_key === featureKey)), next]);
    const { error } = await sb.from('plan_features').upsert(next);
    if (error) flash(error.message);
  };

  const saveFeature = async (f: PlatformFeature) => {
    const { error } = await sb
      .from('features')
      .update({ name_ar: f.name_ar, description_ar: f.description_ar, is_enabled: f.is_enabled, limit_label: f.limit_label, icon: f.icon })
      .eq('key', f.key);
    flash(error ? error.message : 'تم الحفظ ✓');
  };

  const toggleFeature = async (f: PlatformFeature) => {
    const updated = { ...f, is_enabled: !f.is_enabled };
    setFeatures((list) => list.map((x) => (x.key === f.key ? updated : x)));
    await saveFeature(updated);
  };

  const audPlans = plans.filter((p) => p.audience === audience).sort((a, b) => a.sort_order - b.sort_order);
  const audFeatures = features.filter((f) => f.audience === audience).sort((a, b) => a.sort_order - b.sort_order);
  const rate = Number(settings?.usd_egp_rate) || 50;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <AdminHero
          icon={Crown}
          title="الباقات والأسعار والمميزات"
          description="الأسعار بتتحط بالدولار، والسعر بالجنيه بيتحسب تلقائياً من سعر الصرف اللي تحدده. أي تعديل بيظهر فوراً في صفحة الأسعار."
        />
        <AdminNav />

        {toast && (
          <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] bg-slate-900 text-white text-sm font-bold px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" /> {toast}
          </div>
        )}

        {loading || !settings ? (
          <div className="flex justify-center p-12">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          </div>
        ) : (
          <>
            {/* Currency & payment settings */}
            <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-4">
              <h2 className="font-black text-gray-900 flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-500" /> العملة وطريقة الدفع
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="space-y-1">
                  <span className="text-xs font-bold text-gray-700">سعر الدولار بالجنيه المصري</span>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    value={settings.usd_egp_rate}
                    onChange={(e) => setSettings({ ...settings, usd_egp_rate: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold"
                  />
                  <span className="text-[11px] text-gray-400">مثال: باقة بـ 10$ = {Math.ceil(10 * rate).toLocaleString('ar-EG')} ج.م</span>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-bold text-gray-700">العملة الافتراضية للزوار</span>
                  <select
                    value={settings.default_currency}
                    onChange={(e) => setSettings({ ...settings, default_currency: e.target.value as 'EGP' | 'USD' })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                  >
                    <option value="EGP">جنيه مصري</option>
                    <option value="USD">دولار أمريكي</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-bold text-gray-700">ملاحظة الاشتراك السنوي</span>
                  <input
                    value={settings.yearly_discount_note}
                    onChange={(e) => setSettings({ ...settings, yearly_discount_note: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-gray-700">تعليمات الدفع (تظهر للعميل عند طلب الاشتراك)</span>
                <textarea
                  rows={3}
                  value={settings.payment_instructions}
                  onChange={(e) => setSettings({ ...settings, payment_instructions: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                />
              </label>
              {/* أرقام التحويل اليدوي + واتساب الإيصالات */}
              <div className="space-y-3 p-4 rounded-2xl border border-gray-200">
                <p className="text-sm font-black text-gray-900">أرقام التحويل اليدوي</p>
                <p className="text-xs text-gray-500">اكتب كل رقم واختار هو بيستقبل إيه. الأرقام دي بتظهر للعميل وقت الاشتراك ومعاها زرار نسخ.</p>
                {(settings.manual_pay_numbers || []).map((n, i) => (
                  <div key={i} className="p-3 rounded-xl bg-gray-50 space-y-2">
                    <div className="flex gap-2">
                      <input
                        value={n.number}
                        onChange={(e) => {
                          const list = [...(settings.manual_pay_numbers || [])];
                          list[i] = { ...n, number: e.target.value };
                          setSettings({ ...settings, manual_pay_numbers: list });
                        }}
                        dir="ltr"
                        inputMode="tel"
                        placeholder="01xxxxxxxxx أو حساب InstaPay"
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm font-mono"
                      />
                      <button
                        type="button"
                        aria-label="حذف الرقم"
                        onClick={() => setSettings({ ...settings, manual_pay_numbers: (settings.manual_pay_numbers || []).filter((_, j) => j !== i) })}
                        className="px-3 rounded-xl border border-rose-200 text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {PAY_METHODS.map((m) => {
                        const on = n.methods.includes(m);
                        return (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              const list = [...(settings.manual_pay_numbers || [])];
                              list[i] = { ...n, methods: on ? n.methods.filter((x) => x !== m) : [...n.methods, m] };
                              setSettings({ ...settings, manual_pay_numbers: list });
                            }}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border ${on ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-200 text-gray-700'}`}
                          >
                            {m}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, manual_pay_numbers: [...(settings.manual_pay_numbers || []), { number: '', methods: ['فودافون كاش'] }] })}
                  className="px-4 py-2 rounded-xl border border-dashed border-gray-300 text-sm font-bold text-gray-700 flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> إضافة رقم
                </button>
                <label className="block space-y-1 max-w-sm">
                  <span className="text-xs font-bold text-gray-700">رقم واتساب لاستلام إيصالات التحويل</span>
                  <input
                    value={settings.admin_whatsapp || ''}
                    onChange={(e) => setSettings({ ...settings, admin_whatsapp: e.target.value })}
                    dir="ltr"
                    inputMode="tel"
                    placeholder="01xxxxxxxxx"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-mono"
                  />
                  <span className="block text-[11px] text-gray-500">بعد ما العميل يطلب الاشتراك بيظهرله زرار يفتح واتساب على الرقم ده برسالة فيها اسمه وإيميله ورقم حسابه والباقة، ويبعت صورة الإيصال.</span>
                </label>
              </div>
              <label className="block space-y-1 max-w-xs">
                <span className="text-xs font-bold text-gray-700">عمولة المنصة من الجلسات والكورسات (%)</span>
                <input type="number" min={0} max={90} value={commission} onChange={(e) => setCommission(Number(e.target.value))} className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold" />
              </label>
              <div className="flex flex-wrap gap-4 text-sm font-bold">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={payToggles.online} onChange={(e) => setPayToggles({ ...payToggles, online: e.target.checked })} className="w-5 h-5 accent-indigo-600" />
                  الدفع الأونلاين (Paymob)
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={payToggles.manual} onChange={(e) => setPayToggles({ ...payToggles, manual: e.target.checked })} className="w-5 h-5 accent-indigo-600" />
                  التحويل اليدوي (InstaPay / محافظ)
                </label>
              </div>
              <button type="button" onClick={saveSettings} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm flex items-center gap-2">
                <Save className="w-4 h-4" /> حفظ الإعدادات
              </button>
            </section>

            <div className="inline-flex bg-white border border-gray-200 p-1 rounded-xl text-sm font-bold">
              {(['parent', 'specialist'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAudience(a)}
                  className={`px-5 py-2 rounded-lg ${audience === a ? 'bg-indigo-600 text-white' : 'text-gray-600'}`}
                >
                  {a === 'parent' ? 'باقات أولياء الأمور' : 'باقات الأخصائيين'}
                </button>
              ))}
            </div>

            {/* Plans */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-black text-gray-900">الباقات</h2>
                <button type="button" onClick={addPlan} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5">
                  <Plus className="w-4 h-4" /> باقة جديدة
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {audPlans.map((p) => (
                  <PlanEditor key={p.id} plan={p} rate={rate} onSave={savePlan} onDelete={deletePlan} />
                ))}
              </div>
            </section>

            {/* Features matrix */}
            <section className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
              <div className="p-5 border-b border-gray-100">
                <h2 className="font-black text-gray-900 flex items-center gap-2">
                  <Settings2 className="w-5 h-5 text-indigo-600" /> المميزات وتوزيعها على الباقات
                </h2>
                <p className="text-xs text-gray-500 mt-1">
                  زر التشغيل يقفل/يفتح الميزة على المنصة كلها. في كل باقة: علّم الميزة لو متاحة، واكتب الحد (فاضي = بلا حدود).
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs text-gray-500 font-bold">
                      <th className="text-right p-3 w-[38%]">الميزة</th>
                      {audPlans.map((p) => (
                        <th key={p.id} className="p-3 text-center">
                          {p.name_ar}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {audFeatures.map((f) => (
                      <FeatureRow key={f.key} feature={f} plans={audPlans} matrix={matrix} onToggle={toggleFeature} onSave={saveFeature} onCell={setCell} />
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}

function PlanEditor({ plan, rate, onSave, onDelete }: { plan: Plan; rate: number; onSave: (p: Plan) => void; onDelete: (p: Plan) => void }) {
  const [p, setP] = useState(plan);
  useEffect(() => setP(plan), [plan]);
  const input = 'w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm';
  return (
    <div className={`bg-white rounded-3xl border p-5 space-y-3 ${p.is_highlighted ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-gray-200'} ${p.is_active ? '' : 'opacity-60'}`}>
      <div className="flex items-center justify-between gap-2">
        <input value={p.name_ar} onChange={(e) => setP({ ...p, name_ar: e.target.value })} className="font-black text-lg bg-transparent border-b border-dashed border-gray-300 focus:outline-hidden min-w-0 flex-1" />
        <code className="text-[10px] text-gray-400">{p.id}</code>
      </div>
      <textarea value={p.description_ar} onChange={(e) => setP({ ...p, description_ar: e.target.value })} rows={2} placeholder="وصف قصير" className={input} />
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] font-bold text-gray-600 space-y-1">
          شهري ($)
          <input type="number" min={0} step="0.01" value={p.price_monthly_usd} onChange={(e) => setP({ ...p, price_monthly_usd: Number(e.target.value) })} className={input} />
          <span className="text-gray-400 font-normal">≈ {Math.ceil(Number(p.price_monthly_usd) * rate).toLocaleString('ar-EG')} ج.م</span>
        </label>
        <label className="text-[11px] font-bold text-gray-600 space-y-1">
          سنوي ($)
          <input type="number" min={0} step="0.01" value={p.price_yearly_usd} onChange={(e) => setP({ ...p, price_yearly_usd: Number(e.target.value) })} className={input} />
          <span className="text-gray-400 font-normal">≈ {Math.ceil(Number(p.price_yearly_usd) * rate).toLocaleString('ar-EG')} ج.م</span>
        </label>
      </div>
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        <button type="button" onClick={() => setP({ ...p, is_active: !p.is_active })} className={`px-3 py-1.5 rounded-lg flex items-center gap-1 ${p.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
          <Power className="w-3.5 h-3.5" /> {p.is_active ? 'مفعّلة' : 'موقوفة'}
        </button>
        <button type="button" onClick={() => setP({ ...p, is_highlighted: !p.is_highlighted })} className={`px-3 py-1.5 rounded-lg flex items-center gap-1 ${p.is_highlighted ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>
          <Star className="w-3.5 h-3.5" /> الأكثر طلباً
        </button>
        <button type="button" onClick={() => setP({ ...p, is_default: !p.is_default })} className={`px-3 py-1.5 rounded-lg flex items-center gap-1 ${p.is_default ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'}`} title="الباقة اللي بياخدها أي مستخدم جديد">
          <Sparkles className="w-3.5 h-3.5" /> الافتراضية المجانية
        </button>
      </div>
      <label className="text-[11px] font-bold text-gray-600 flex items-center gap-2">
        الترتيب
        <input type="number" value={p.sort_order} onChange={(e) => setP({ ...p, sort_order: Number(e.target.value) })} className="w-20 px-2 py-1 rounded-lg border border-gray-200 text-sm" />
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={() => onSave(p)} className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-1.5">
          <Save className="w-4 h-4" /> حفظ
        </button>
        <button type="button" onClick={() => onDelete(p)} aria-label="حذف" className="px-3 rounded-xl bg-rose-50 text-rose-600">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function FeatureRow({
  feature,
  plans,
  matrix,
  onToggle,
  onSave,
  onCell,
}: {
  feature: PlatformFeature;
  plans: Plan[];
  matrix: PlanFeature[];
  onToggle: (f: PlatformFeature) => void;
  onSave: (f: PlatformFeature) => void;
  onCell: (planId: string, featureKey: string, patch: Partial<PlanFeature>) => void;
}) {
  const [f, setF] = useState(feature);
  useEffect(() => setF(feature), [feature]);
  const dirty = f.name_ar !== feature.name_ar || f.description_ar !== feature.description_ar || f.limit_label !== feature.limit_label;

  return (
    <tr className={feature.is_enabled ? '' : 'bg-slate-50 opacity-70'}>
      <td className="p-3 align-top">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => onToggle(feature)}
            title={feature.is_enabled ? 'إيقاف الميزة على المنصة' : 'تشغيل الميزة'}
            className={`mt-1 w-10 h-6 rounded-full relative shrink-0 transition-colors ${feature.is_enabled ? 'bg-emerald-500' : 'bg-gray-300'}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${feature.is_enabled ? 'right-0.5' : 'right-[18px]'}`} />
          </button>
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span>{f.icon}</span>
              <input value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} className="font-bold text-gray-900 bg-transparent border-b border-dashed border-transparent hover:border-gray-300 focus:border-indigo-400 focus:outline-hidden flex-1 min-w-0" />
              {feature.is_ai && <span className="text-[9px] font-black bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded">AI</span>}
            </div>
            <input value={f.description_ar} onChange={(e) => setF({ ...f, description_ar: e.target.value })} className="w-full text-[11px] text-gray-500 bg-transparent border-b border-dashed border-transparent hover:border-gray-300 focus:outline-hidden" />
            <input value={f.limit_label || ''} onChange={(e) => setF({ ...f, limit_label: e.target.value || null })} placeholder="وحدة الحد (مثال: رسالة يومياً)" className="w-full text-[11px] text-indigo-600 bg-transparent border-b border-dashed border-transparent hover:border-gray-300 focus:outline-hidden" />
            {dirty && (
              <button type="button" onClick={() => onSave(f)} className="text-[11px] font-bold text-white bg-indigo-600 px-2 py-0.5 rounded">
                حفظ
              </button>
            )}
          </div>
        </div>
      </td>
      {plans.map((p) => {
        const cell = matrix.find((m) => m.plan_id === p.id && m.feature_key === feature.key);
        const included = Boolean(cell?.included);
        return (
          <td key={p.id} className="p-3 text-center align-top">
            <div className="flex flex-col items-center gap-1.5">
              <input type="checkbox" checked={included} onChange={(e) => onCell(p.id, feature.key, { included: e.target.checked })} className="w-5 h-5 accent-indigo-600" aria-label={`${feature.name_ar} في ${p.name_ar}`} />
              {included && (
                <input
                  type="number"
                  min={0}
                  placeholder="∞"
                  defaultValue={cell?.limit_value ?? ''}
                  onBlur={(e) => onCell(p.id, feature.key, { limit_value: e.target.value === '' ? null : Number(e.target.value) })}
                  className="w-16 px-1.5 py-1 rounded-lg border border-gray-200 text-center text-xs"
                  title="الحد (فاضي = بلا حدود)"
                />
              )}
            </div>
          </td>
        );
      })}
    </tr>
  );
}
