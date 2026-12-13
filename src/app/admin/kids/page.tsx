'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import AdminHero from '@/components/admin/AdminHero';
import SchemaNotice from '@/components/admin/SchemaNotice';
import { AppStore } from '@/lib/store/app-store';
import { normalizeStudent, type StudentFeatures } from '@/lib/practice/settings';
import { normalizeParent, type ParentFeatures } from '@/lib/parent/settings';
import type { Reward } from '@/components/kids/RewardsShop';
import { Gamepad2, Save, CheckCircle2, Loader2, Plus, Trash2, Power, Star } from 'lucide-react';

const TOGGLES: Array<[keyof StudentFeatures, string, string]> = [
  ['enabled', 'ركن البطل كله', 'لو اتقفل، الصفحة بتقول «بيتجهز» ومفيش نجوم بتتوزع.'],
  ['missions', 'مهمة اليوم', 'كلمات كل يوم من الحروف اللي الطفل محتاجها، واللي بيغلط فيه يرجعله.'],
  ['games', 'الألعاب', 'اسمع واختار، صيد الصوت، قول وكسب.'],
  ['mirror', 'وضع المراية', 'كاميرا الطفل زي المراية جنب شرح الحرف — في المهام والجلسات ومكالمة سارة.'],
  ['voice_journal', 'صوتي قبل وبعد', 'تسجيل أسبوعي لنفس الكلمات ومقارنة أول تسجيل بآخر تسجيل.'],
  ['read_along', 'اقرا مع سارة (الكتب)', 'الطفل يقرا صفحة الكتاب بصوته وسارة تسمعه.'],
  ['rewards', 'النجوم والجوايز', 'الطفل بيجمع نجوم ويصرفها على ملصقات وإكسسوارات.'],
  ['call_memory', 'ذاكرة سارة', 'بعد كل مكالمة بيتحفظ ملخص قصير، وسارة بتبدأ منه المكالمة الجاية («فاكر امبارح…»). ولي الأمر بيشوفه ويمسحه.'],
  ['guided_session', 'جلسة منظمة مع سارة', 'فيديو كول بخطة: كلمات الطفل بالترتيب، صور ومراية، وسارة بتسجّل كل كلمة صح ولا لأ، وفي الآخر نتيجة.'],
];

const NUMBERS: Array<[keyof StudentFeatures, string, number, number]> = [
  ['mission_size', 'عدد كلمات مهمة اليوم', 3, 12],
  ['game_rounds', 'عدد جولات اللعبة', 4, 15],
  ['journal_words', 'كلمات «صوتي قبل وبعد»', 3, 8],
  ['stars_correct', 'نجوم الكلمة الصح', 1, 10],
  ['stars_try', 'نجوم المحاولة (حتى لو غلط)', 0, 5],
  ['mission_bonus', 'نجوم إضافية لما المهمة تخلص', 0, 20],
  ['stars_session', 'نجوم الجلسة المكتملة', 0, 20],
  ['daily_star_cap', 'أقصى نجوم للطفل في اليوم', 10, 1000],
  ['guided_words', 'كلمات الجلسة المنظمة', 3, 12],
  ['guided_minutes', 'مدة الجلسة المنظمة (دقايق)', 5, 25],
];

const PARENT_TOGGLES: Array<[keyof ParentFeatures, string, string]> = [
  ['weekly_report', 'التقرير الأسبوعي الذكي', 'كل أسبوع ولي الأمر بيلاقي تقرير: اتحسن في إيه، يركز على إيه، و3 أنشطة للبيت. والأخصائي المتابع بيشوفه.'],
  ['referral', 'ترشيح أخصائي لما يلزم', 'لو التقرير لقى علامات قلق (الدقة نزلت، حروف كتير صعبة...) بيقترح على ولي الأمر يستشير أخصائي.'],
  ['nudges', 'تذكير التدريب', 'لو الطفل ماتدربش كام يوم، ولي الأمر بيوصله إشعار لطيف (مرة في اليوم بالكتير).'],
  ['caregivers', 'العيلة (أكتر من ولي أمر)', 'ولي الأمر يدعو الأب/الأم/الجدة بكود يتابعوا نفس الطفل من حساباتهم.'],
  ['articulation_screen', 'فحص مخارج الحروف (للأخصائي)', 'جدول سريع للأخصائي يفحص كل حرف في أول/نص/آخر الكلمة ويشارك النتيجة مع ولي الأمر.'],
];

/** الأدمن: التحكم في ركن البطل (مرحلة الطالب) والجوايز */
export default function AdminKidsPage() {
  const sb = AppStore.supabase!;
  const [cfg, setCfg] = useState<StudentFeatures>(() => normalizeStudent(AppStore.getSettings().student_features));
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');
  const [rewards, setRewards] = useState<Reward[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [nr, setNr] = useState({ title: '', emoji: '🎁', cost: 20, kind: 'sticker' as Reward['kind'] });
  const [stats, setStats] = useState<{ missions: number; practice: number; stars: number } | null>(null);
  const [pcfg, setPcfg] = useState<ParentFeatures>(() => normalizeParent(AppStore.getSettings().parent_features));
  const [pState, setPState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const loadRewards = useCallback(() => {
    sb.from('rewards')
      .select('*')
      .order('sort')
      .then(({ data, error: e }) => {
        setLoadError(e?.message || '');
        setRewards((data as Reward[]) || []);
      });
  }, [sb]);

  useEffect(() => {
    loadRewards();
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    Promise.all([
      sb.from('mission_days').select('child_id', { count: 'exact', head: true }).not('completed_at', 'is', null).gte('completed_at', since),
      sb.from('practice_log').select('id', { count: 'exact', head: true }).gte('created_at', since),
      sb.from('star_events').select('amount').gt('amount', 0).gte('created_at', since).limit(5000),
    ]).then(([m, p, s]) => {
      if (m.error) return;
      setStats({ missions: m.count || 0, practice: p.count || 0, stars: ((s.data as Array<{ amount: number }>) || []).reduce((a, x) => a + x.amount, 0) });
    });
  }, [sb, loadRewards]);

  const save = async () => {
    setError('');
    setState('saving');
    try {
      await AppStore.setSetting('student_features', normalizeStudent(cfg));
      setState('saved');
      setTimeout(() => setState('idle'), 1800);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
      setState('idle');
    }
  };

  const addReward = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const id = `r-${Date.now().toString(36)}`;
    const { error: err } = await sb.from('rewards').insert({ id, title: nr.title.trim(), emoji: nr.emoji.trim() || '🎁', cost: nr.cost, kind: nr.kind, sort: (rewards?.length || 0) + 1 });
    if (err) return setError(err.message);
    setNr({ ...nr, title: '' });
    loadRewards();
  };

  const input = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6 pb-24 lg:pb-8">
        <AdminHero
          icon={Gamepad2}
          title="ركن البطل والمتابعة"
          description="كل اللي الطفل بيستخدمه بنفسه: مهمة اليوم، الألعاب، وضع المراية، صوتي قبل وبعد، القراية مع سارة، والنجوم والجوايز. شغّل واقفل أي جزء وغيّر الأرقام من هنا."
        />
        <AdminNav />

        {stats && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              ['مهام يومية اتخلصت (7 أيام)', stats.missions],
              ['كلمات اتدرب عليها (7 أيام)', stats.practice],
              ['نجوم اتوزعت (7 أيام)', stats.stars],
            ].map(([l, v]) => (
              <div key={String(l)} className="bg-white rounded-2xl border border-gray-100 p-4">
                <p className="text-[11px] font-bold text-gray-500">{l}</p>
                <p className="text-2xl font-black text-gray-900">{Number(v).toLocaleString('ar-EG')}</p>
              </div>
            ))}
          </div>
        )}

        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-5">
          <h2 className="font-black text-lg text-gray-900">الأجزاء</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {TOGGLES.map(([k, label, hint]) => (
              <label key={k} className={`flex items-start gap-3 p-4 rounded-2xl border cursor-pointer ${k === 'enabled' ? 'md:col-span-2 border-indigo-200 bg-indigo-50/40' : 'border-gray-200'}`}>
                <input type="checkbox" checked={Boolean(cfg[k])} onChange={(e) => setCfg({ ...cfg, [k]: e.target.checked })} className="mt-1 w-5 h-5 accent-indigo-600 shrink-0" />
                <span>
                  <span className="block text-sm font-black text-gray-900">{label}</span>
                  <span className="block text-xs text-gray-500 mt-0.5">{hint}</span>
                </span>
              </label>
            ))}
          </div>

          <h2 className="font-black text-lg text-gray-900 pt-2">الأرقام</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {NUMBERS.map(([k, label, min, max]) => (
              <label key={k} className="text-[11px] font-bold text-gray-600 space-y-1 block">
                {label}
                <input type="number" min={min} max={max} value={Number(cfg[k])} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value) })} className={input} />
              </label>
            ))}
          </div>
          {error && <p className="text-sm font-bold text-rose-600">{error}</p>}
          <button type="button" onClick={save} disabled={state === 'saving'} className="px-6 py-3 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60">
            {state === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : state === 'saved' ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {state === 'saved' ? 'اتحفظ ✓' : 'حفظ الإعدادات'}
          </button>
        </section>

        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-black text-lg text-gray-900">متابعة ولي الأمر والأخصائي</h2>
            <p className="text-xs text-gray-500 mt-1">الحاجات اللي بتساعد العيلة والأخصائي يتابعوا تقدم الطفل.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {PARENT_TOGGLES.map(([k, label, hint]) => (
              <label key={k} className="flex items-start gap-3 p-4 rounded-2xl border border-gray-200 cursor-pointer">
                <input type="checkbox" checked={Boolean(pcfg[k])} onChange={(e) => setPcfg({ ...pcfg, [k]: e.target.checked })} className="mt-1 w-5 h-5 accent-indigo-600 shrink-0" />
                <span>
                  <span className="block text-sm font-black text-gray-900">{label}</span>
                  <span className="block text-xs text-gray-500 mt-0.5">{hint}</span>
                </span>
              </label>
            ))}
          </div>
          <label className="text-[11px] font-bold text-gray-600 space-y-1 block max-w-xs">
            التذكير بعد كام يوم من غير تدريب
            <input type="number" min={1} max={14} value={pcfg.nudge_days} onChange={(e) => setPcfg({ ...pcfg, nudge_days: Number(e.target.value) })} className={input} />
          </label>
          <button
            type="button"
            onClick={async () => {
              setPState('saving');
              try {
                await AppStore.setSetting('parent_features', normalizeParent(pcfg));
                setPState('saved');
                setTimeout(() => setPState('idle'), 1800);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'تعذر الحفظ');
                setPState('idle');
              }
            }}
            disabled={pState === 'saving'}
            className="px-6 py-3 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
          >
            {pState === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : pState === 'saved' ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {pState === 'saved' ? 'اتحفظ ✓' : 'حفظ'}
          </button>
        </section>

        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-4">
          <h2 className="font-black text-lg text-gray-900">الجوايز</h2>
          {loadError ? (
            <SchemaNotice error={loadError} what="ركن البطل" />
          ) : rewards === null ? (
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
          ) : (
            <>
              <form onSubmit={addReward} className="grid grid-cols-2 sm:grid-cols-[5rem_1fr_7rem_9rem_auto] gap-2 items-end">
                <label className="text-[11px] font-bold text-gray-600 space-y-1">
                  إيموجي
                  <input value={nr.emoji} onChange={(e) => setNr({ ...nr, emoji: e.target.value })} maxLength={8} className={`${input} text-center text-xl`} />
                </label>
                <label className="text-[11px] font-bold text-gray-600 space-y-1">
                  اسم الجايزة
                  <input value={nr.title} onChange={(e) => setNr({ ...nr, title: e.target.value })} required maxLength={60} placeholder="مثلاً: قطة لطيفة" className={input} />
                </label>
                <label className="text-[11px] font-bold text-gray-600 space-y-1">
                  بكام نجمة
                  <input type="number" min={1} max={1000} value={nr.cost} onChange={(e) => setNr({ ...nr, cost: Number(e.target.value) })} className={input} />
                </label>
                <label className="text-[11px] font-bold text-gray-600 space-y-1">
                  النوع
                  <select value={nr.kind} onChange={(e) => setNr({ ...nr, kind: e.target.value as Reward['kind'] })} className={input}>
                    <option value="sticker">ملصق</option>
                    <option value="accessory">إكسسوار (يلبسه)</option>
                  </select>
                </label>
                <button type="submit" className="col-span-2 sm:col-span-1 px-4 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-bold flex items-center justify-center gap-1">
                  <Plus className="w-4 h-4" /> إضافة
                </button>
              </form>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {rewards.map((r) => (
                  <div key={r.id} className={`rounded-2xl border p-3 flex items-center gap-3 ${r.is_active === false ? 'border-dashed opacity-60' : 'border-gray-200'}`}>
                    <span className="text-3xl">{r.emoji}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-black text-sm text-gray-900 truncate">{r.title}</p>
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-500" /> {r.cost} • {r.kind === 'accessory' ? 'إكسسوار' : 'ملصق'}
                      </p>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      defaultValue={r.cost}
                      aria-label={`سعر ${r.title}`}
                      onBlur={async (e) => {
                        const v = Number(e.target.value);
                        if (v !== r.cost && v >= 1) {
                          await sb.from('rewards').update({ cost: v }).eq('id', r.id);
                          loadRewards();
                        }
                      }}
                      className="w-16 px-2 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-xs text-center"
                    />
                    <button type="button" aria-label={r.is_active === false ? 'تشغيل' : 'إيقاف'} onClick={async () => (await sb.from('rewards').update({ is_active: r.is_active === false }).eq('id', r.id), loadRewards())} className="p-2 rounded-lg bg-slate-100">
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" aria-label="حذف" onClick={async () => confirm(`حذف «${r.title}»؟ الأطفال اللي خدوها هتتشال منهم.`) && (await sb.from('rewards').delete().eq('id', r.id), loadRewards())} className="p-2 rounded-lg bg-rose-50 text-rose-600">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
