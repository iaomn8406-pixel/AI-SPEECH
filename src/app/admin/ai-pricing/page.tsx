'use client';

import React, { useMemo, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import AdminHero from '@/components/admin/AdminHero';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { PRICES, PRICES_CHECKED_AT, RECOMMENDED, SOURCES, USE_LABELS, type UseCase } from '@/lib/site/ai-pricing';
import { Calculator, Award, ExternalLink, AlertTriangle, CheckCircle2 } from 'lucide-react';

const USES: UseCase[] = ['chat', 'realtime', 'transcribe', 'tts', 'image'];

/** كل استخدام: بيتعمل فيه إيه في المنصة، وبيتحاسب إزاي، والتكلفة الفعلية بتتحسب على إيه */
const TAB_INFO: Record<UseCase, { title: string; what: string; unit: string; per: string }> = {
  chat: {
    title: 'الشات والكتابة',
    what: 'المستشار الذكي لولي الأمر، بناء الجلسات والكتب، التقييم، وتقارير الأخصائي.',
    unit: 'لكل مليون توكن: سعر للنص اللي بيدخل (السؤال) وسعر للنص اللي بيخرج (الرد). المليون توكن ≈ 600 ألف كلمة عربي.',
    per: 'لكل 1000 رسالة',
  },
  realtime: {
    title: 'المكالمة اللحظية',
    what: 'مكالمة الصوت المباشرة مع سارة (الطفل أو ولي الأمر).',
    unit: 'بالدقيقة (صوت داخل من المستخدم + صوت خارج من سارة).',
    per: 'للدقيقة',
  },
  transcribe: {
    title: 'تحويل الصوت لنص',
    what: 'سماع نطق الطفل في الجلسات وتصحيحه، والإملاء الصوتي.',
    unit: 'بالدقيقة من صوت الطفل.',
    per: 'للدقيقة',
  },
  tts: {
    title: 'صوت سارة',
    what: 'نطق كلام سارة في الجلسات والكتب والتقييم (تحويل النص لصوت).',
    unit: 'بالدقيقة من الصوت اللي بيطلع.',
    per: 'للدقيقة',
  },
  image: {
    title: 'رسم الصور',
    what: 'صور أنشطة الجلسات وصفحات الكتب والصور التوضيحية في المكالمة.',
    unit: 'بالصورة الواحدة (مقاس 1K).',
    per: 'للصورة',
  },
};

/** التكلفة الفعلية: رسالة شات ≈ 1500 توكن داخل + 400 خارج، والباقي بالدقيقة أو الصورة */
function practicalCost(p: (typeof PRICES)[number]): number | null {
  if (p.use === 'chat') return p.input != null && p.output != null ? ((p.input * 1500 + p.output * 400) / 1_000_000) * 1000 : null;
  if (p.use === 'image') return p.perImage ?? null;
  return p.perMinute ?? null;
}

/** الأدمن: أسعار كل مزود في كل استخدام + الموديل المرشح + حاسبة تكلفة شهرية */
export default function AiPricingPage() {
  useStoreVersion();
  const rate = AppStore.getSettings().usd_egp_rate || 50;
  const [tab, setTab] = useState<UseCase>('chat');
  const [usage, setUsage] = useState({ callMinutes: 3000, chats: 5000, sessions: 30, books: 10, pagesPerBook: 12, ttsMinutes: 1500, sttMinutes: 1500 });

  const pick = (use: UseCase) => PRICES.find((p) => p.model === RECOMMENDED[use].model)!;
  const estimate = useMemo(() => {
    const chat = pick('chat');
    // تقدير تقريبي للتوكنز: رسالة شات ~1.5k دخل + 400 خرج، جلسة ~4k دخل + 8k خرج، كتاب ~3k دخل + 6k خرج
    const tok = (inp: number, out: number) => ((chat.input || 0) * inp + (chat.output || 0) * out) / 1_000_000;
    const img = pick('image').perImage || 0;
    const rows = [
      { label: 'المكالمات اللحظية', usd: usage.callMinutes * (pick('realtime').perMinute || 0) },
      { label: 'رسائل الشات والمستشار', usd: usage.chats * tok(1500, 400) },
      { label: 'جلسات بالـ AI (مع 8 صور لكل جلسة)', usd: usage.sessions * (tok(4000, 8000) + 8 * img) },
      { label: 'كتب مصورة', usd: usage.books * (tok(3000, 6000) + (usage.pagesPerBook + 1) * img) },
      { label: 'نطق الكلام', usd: usage.ttsMinutes * (pick('tts').perMinute || 0) },
      { label: 'تحويل الصوت لنص', usd: usage.sttMinutes * (pick('transcribe').perMinute || 0) },
    ];
    return { rows, total: rows.reduce((a, r) => a + r.usd, 0) };
  }, [usage]);

  const fmt = (usd: number) => `$${usd < 1 ? usd.toFixed(3) : usd.toFixed(2)}`;
  const egp = (usd: number) => `${Math.round(usd * rate).toLocaleString('ar-EG')} ج.م`;
  const fmtUsd = (usd: number) => `$${usd < 0.1 ? usd.toFixed(4) : usd < 1 ? usd.toFixed(3) : usd.toFixed(2)}`;
  // المبالغ الصغيرة (قروش) بنعرضها بكسور عشان ماتطلعش صفر
  const egpPrecise = (usd: number) => {
    const v = usd * rate;
    return `${v < 10 ? v.toLocaleString('ar-EG', { maximumFractionDigits: 2 }) : Math.round(v).toLocaleString('ar-EG')} ج.م`;
  };
  const field = (key: keyof typeof usage, label: string) => (
    <label className="space-y-1">
      <span className="block text-xs font-bold text-gray-600">{label}</span>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        value={usage[key]}
        onChange={(e) => setUsage((u) => ({ ...u, [key]: Math.max(0, Number(e.target.value) || 0) }))}
        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold"
        dir="ltr"
      />
    </label>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6 pb-24 lg:pb-8">
        <AdminHero
          icon={Calculator}
          title="أسعار الذكاء الاصطناعي"
          description={`أسعار OpenAI و Gemini لكل استخدام في المنصة، والموديل الأرخص اللي شغله كويس في كل حاجة. الأسعار اتراجعت من الصفحات الرسمية يوم ${PRICES_CHECKED_AT} وبتتغير، فراجعها قبل أي قرار كبير.`}
        />
        <AdminNav />

        {/* الترشيحات */}
        <section className="space-y-3">
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" /> الأفضل والأرخص لكل استخدام
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {USES.map((u) => {
              const r = RECOMMENDED[u];
              const row = pick(u);
              return (
                <div key={u} className="bg-white rounded-2xl border border-gray-200 p-4 space-y-2">
                  <p className="text-xs font-bold text-gray-500">{USE_LABELS[u]}</p>
                  <p className="font-black text-gray-900 flex flex-wrap items-center gap-2">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${r.provider === 'OpenAI' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'}`}>{r.provider}</span>
                    <span dir="ltr">{r.model}</span>
                  </p>
                  <p className="text-xs font-bold text-indigo-700">{row.price}</p>
                  <p className="text-xs text-gray-600 leading-relaxed">{r.why}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* جدول الأسعار */}
        <section className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
          <div className="flex gap-1 p-2 border-b overflow-x-auto">
            {USES.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setTab(u)}
                className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${tab === u ? 'bg-slate-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                {TAB_INFO[u].title}
              </button>
            ))}
          </div>
          {/* الاستخدام ده بيتعمل فيه إيه وبيتحاسب إزاي */}
          <div className="p-4 sm:p-5 bg-slate-50 border-b space-y-1.5">
            <p className="text-sm font-black text-gray-900">{USE_LABELS[tab]}</p>
            <p className="text-xs text-gray-600 leading-relaxed">{TAB_INFO[tab].what}</p>
            <p className="text-xs font-bold text-indigo-700">طريقة الحساب: {TAB_INFO[tab].unit}</p>
          </div>
          <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-2.5 text-[11px] font-black text-gray-500 border-b">
            <span className="col-span-3">الموديل</span>
            <span className="col-span-3">السعر الرسمي</span>
            <span className="col-span-3">التكلفة الفعلية التقريبية</span>
            <span className="col-span-3">ملاحظة</span>
          </div>
          <ul className="divide-y">
            {PRICES.filter((p) => p.use === tab).map((p) => {
              const usd = practicalCost(p);
              return (
                <li key={p.model} className="p-4 sm:px-5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 md:items-center">
                  <div className="md:col-span-3 min-w-0 flex items-center gap-2">
                    <div className="min-w-0">
                      <p className="font-black text-sm text-gray-900 break-all" dir="ltr">
                        {p.model}
                      </p>
                      <p className="text-[11px] font-bold text-gray-400">
                        {p.provider}
                        {RECOMMENDED[tab].model === p.model && <span className="text-amber-600"> • ⭐ الموصى به</span>}
                      </p>
                    </div>
                  </div>
                  <div className="md:col-span-3">
                    <span className="md:hidden text-[10px] font-bold text-gray-400 block">السعر الرسمي</span>
                    <p className="text-xs font-bold text-gray-700 leading-relaxed">
                      {p.use === 'chat' && p.input != null && p.output != null ? (
                        <>
                          <span dir="ltr">${p.input}</span> للسؤال • <span dir="ltr">${p.output}</span> للرد
                          <span className="block text-[10px] text-gray-400">لكل مليون توكن</span>
                        </>
                      ) : (
                        p.price
                      )}
                    </p>
                  </div>
                  <div className="md:col-span-3">
                    <span className="md:hidden text-[10px] font-bold text-gray-400 block">التكلفة الفعلية التقريبية</span>
                    {usd !== null ? (
                      <p className="text-sm font-black text-indigo-700">
                        {fmtUsd(usd)} <span className="text-xs font-bold text-gray-500">{TAB_INFO[tab].per}</span>
                        <span className="block text-[11px] font-bold text-gray-500">≈ {egpPrecise(usd)}</span>
                      </p>
                    ) : (
                      <p className="text-xs text-gray-400">—</p>
                    )}
                  </div>
                  <div className="md:col-span-3 space-y-1">
                    {p.verified ? (
                      <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> من الصفحة الرسمية
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> محتاج تأكيد
                      </span>
                    )}
                    {p.note && <p className="text-[11px] text-gray-500">{p.note}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* الحاسبة */}
        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-4">
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <Calculator className="w-5 h-5 text-indigo-600" /> تكلفتك الشهرية المتوقعة بالموديلات المرشحة
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {field('callMinutes', 'دقايق مكالمات لحظية')}
            {field('chats', 'رسائل شات')}
            {field('sessions', 'جلسات بالـ AI')}
            {field('books', 'كتب مصورة')}
            {field('pagesPerBook', 'صفحات الكتاب')}
            {field('ttsMinutes', 'دقايق نطق كلام')}
            {field('sttMinutes', 'دقايق تحويل صوت لنص')}
          </div>
          <ul className="divide-y rounded-2xl border border-gray-100">
            {estimate.rows.map((r) => (
              <li key={r.label} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-700">{r.label}</span>
                <span className="font-bold text-gray-900 shrink-0">
                  {fmt(r.usd)} <span className="text-xs text-gray-400">({egp(r.usd)})</span>
                </span>
              </li>
            ))}
            <li className="px-4 py-3 flex items-center justify-between gap-3 bg-indigo-50 rounded-b-2xl">
              <span className="font-black text-indigo-900">الإجمالي في الشهر</span>
              <span className="font-black text-indigo-900 shrink-0">
                {fmt(estimate.total)} <span className="text-xs">({egp(estimate.total)})</span>
              </span>
            </li>
          </ul>
          <p className="text-[11px] text-gray-500">تقدير تقريبي بسعر صرف {rate} ج.م للدولار (من إعدادات الباقات). الاستخدام الحقيقي بيختلف حسب طول الرسايل والمكالمات.</p>
        </section>

        <section className="flex flex-wrap gap-3">
          {SOURCES.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="px-4 py-2.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-gray-700 flex items-center gap-1.5">
              <ExternalLink className="w-3.5 h-3.5" /> {s.label}
            </a>
          ))}
        </section>
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
