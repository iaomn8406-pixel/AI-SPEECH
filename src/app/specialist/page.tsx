'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import PageHero from '@/components/common/PageHero';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';
import PromoBanners from '@/components/site/PromoBanner';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { isValidVideoUrl, resolveVideoSource } from '@/lib/video-url';
import SessionNoteRecorder from '@/components/specialist/SessionNoteRecorder';
import ScheduleTab from '@/components/specialist/ScheduleTab';
import CoursesTab from '@/components/specialist/CoursesTab';
import SessionsTab from '@/components/specialist/SessionsTab';
import ReviewsSection from '@/components/market/ReviewsSection';
import HomeworkCard from '@/components/parent/HomeworkCard';
import KidProgressPanel from '@/components/specialist/KidProgressPanel';
import EarningsTab from '@/components/specialist/EarningsTab';
import ArticulationScreen from '@/components/specialist/ArticulationScreen';
import WeeklyReportCard from '@/components/parent/WeeklyReportCard';
import type { Child, ChildGoal } from '@/types/models';
import {
  Stethoscope,
  CheckCircle,
  FileText,
  Users,
  Edit3,
  Save,
  Copy,
  Check,
  Video,
  Upload,
  Plus,
  Printer,
  MessageSquare,
  Send,
  Eye,
  Heart,
  Trash2,
  Brain,
  Loader2,
  Lock,
  Globe,
  UserCheck,
  Share2,
  Baby,
  Target,
  Crown,
  X,
  CalendarDays,
  GraduationCap,
  Star,
  Wand2,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';

type Tab = 'children' | 'schedule' | 'earnings' | 'sessions' | 'courses' | 'videos' | 'posts' | 'reviews' | 'profile';

const LEVELS: Array<{ key: keyof Child; label: string }> = [
  { key: 'pronunciation_level', label: 'النطق' },
  { key: 'speech_level', label: 'الكلام' },
  { key: 'comprehension_level', label: 'الاستيعاب' },
  { key: 'communication_level', label: 'التواصل' },
  { key: 'reading_level', label: 'القراءة' },
  { key: 'writing_level', label: 'الكتابة' },
  { key: 'social_level', label: 'اجتماعي' },
];

function ageOf(dob: string) {
  return Math.max(1, Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 86400000)));
}

export default function SpecialistDashboardPage() {
  const { version } = useStoreVersion();
  const profile = AppStore.getProfile();
  const [tab, setTab] = useState<Tab>('children');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (t) setTab(t);
  }, []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [locked, setLocked] = useState<{ key: string; name: string } | null>(null);
  const [followersCount, setFollowersCount] = useState(0);

  const children = AppStore.getChildren();
  const selected = children.find((c) => c.id === selectedId) || children[0] || null;
  const myVideos = AppStore.getEducationalVideos().filter((v) => v.specialist_id === profile?.id);
  const myPosts = AppStore.getSpecialistPosts().filter((p) => p.specialist_id === profile?.id);
  const childLimit = AppStore.checkFeature('spec_children');

  useEffect(() => {
    AppStore.listSpecialists().then((list) => {
      setFollowersCount(list.find((s) => s.id === profile?.id)?.followers_count || 0);
    });
  }, [profile?.id, version]);

  const copy = (text: string, which: 'code' | 'link') => {
    navigator.clipboard?.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(null), 2000);
  };

  const inviteLink =
    typeof window !== 'undefined' && profile?.promo_code
      ? `${window.location.origin}/register?code=${encodeURIComponent(profile.promo_code)}`
      : '';

  if (!profile) return null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <PromoBanners />
        {/* Header */}
        <PageHero
          art="specialist-dashboard"
          tone="emerald"
          fallback="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900"
          badge={<><Stethoscope className="w-3.5 h-3.5 text-emerald-300" /> {profile.is_verified ? 'أخصائي موثّق ✓' : 'بوابة الأخصائي'}</>}
          title={<>أهلاً {profile.full_name}</>}
          description={`${profile.specialization || 'أخصائي تخاطب'}${profile.clinic_name ? ` • ${profile.clinic_name}` : ''}`}
        >
          {[
            [Baby, `${children.length} طفل`],
            [Users, `${followersCount} متابع`],
            [Video, `${myVideos.length} فيديو`],
          ].map(([Icon, label], i) => {
            const I = Icon as typeof Baby;
            return (
              <span key={i} className="bg-white/15 backdrop-blur-md border border-white/20 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
                <I className="w-3.5 h-3.5" /> {label as string}
              </span>
            );
          })}
          <Link href="/account" className="bg-amber-400/25 border border-amber-300/30 text-amber-100 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5" /> باقتي
          </Link>
        </PageHero>

        {/* كود الدعوة — تحت البانر عشان الصورة تفضل ظاهرة */}
        <div className="bg-white rounded-3xl border border-emerald-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-emerald-700 font-bold">كود الدعوة الخاص بك</p>
            <p dir="ltr" className="font-mono text-xl sm:text-2xl font-black text-emerald-800 tracking-wider text-right">
              {profile.promo_code || '—'}
            </p>
            <p className="text-[11px] text-gray-500">ولي الأمر يدخله وقت التسجيل فيرتبط طفله بك ويتابعك تلقائياً</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copy(profile.promo_code || '', 'code')}
              className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied === 'code' ? 'تم النسخ' : 'نسخ الكود'}
            </button>
            <button
              type="button"
              onClick={() => copy(inviteLink, 'link')}
              className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied === 'link' ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              {copied === 'link' ? 'تم النسخ' : 'رابط الدعوة'}
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-white rounded-2xl border border-gray-200 overflow-x-auto">
          {(
            [
              ['children', 'الحالات', Baby],
              ['schedule', 'المواعيد والحجوزات', CalendarDays],
              ['earnings', 'أرباحي', Wallet],
              ['sessions', 'جلساتي', Wand2],
              ['courses', 'الكورسات', GraduationCap],
              ['videos', 'فيديوهاتي', Video],
              ['posts', 'النصائح', MessageSquare],
              ['reviews', 'التقييمات', Star],
              ['profile', 'ملفي العام', Edit3],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex-1 min-w-[90px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                tab === key ? 'bg-emerald-600 text-white shadow' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {tab === 'children' &&
          (children.length === 0 ? (
            <div className="bg-white rounded-3xl p-8 sm:p-12 border border-dashed border-emerald-200 text-center space-y-3">
              <Baby className="w-12 h-12 mx-auto text-emerald-300" />
              <h2 className="text-lg font-black text-gray-900">لا يوجد أطفال مرتبطين بك بعد</h2>
              <p className="text-sm text-gray-600 max-w-md mx-auto">
                شارك كود الدعوة أو رابط الدعوة مع أولياء الأمور. بمجرد تسجيلهم بالكود، أطفالهم هيظهروا هنا وتقدر تتابع تقدمهم وتكتب لهم أهداف.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-white rounded-3xl p-4 border border-gray-200 shadow-sm space-y-2 lg:max-h-[75vh] lg:overflow-y-auto">
                <div className="flex items-center justify-between px-1 pb-1">
                  <h2 className="text-sm font-black text-gray-900">الأطفال ({children.length})</h2>
                  {childLimit.limit !== null && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${children.length > (childLimit.limit || 0) ? 'bg-rose-100 text-rose-700' : 'bg-gray-100 text-gray-600'}`}>
                      حد الباقة: {childLimit.limit}
                    </span>
                  )}
                </div>
                {children.map((c, i) => {
                  const overLimit = childLimit.limit !== null && i >= (childLimit.limit || 0);
                  const rs = AppStore.getSessionResults(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={overLimit}
                      onClick={() => setSelectedId(c.id)}
                      className={`w-full text-right p-3 rounded-2xl border transition-all flex items-center gap-3 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        selected?.id === c.id ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-gray-100 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-2xl">{c.avatar}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-black text-gray-900 truncate">{c.name}</span>
                        <span className="block text-[11px] text-gray-500 truncate">
                          {ageOf(c.date_of_birth)} سنوات • {rs.length} جلسة
                        </span>
                      </span>
                      {overLimit && <Lock className="w-4 h-4 text-gray-400" />}
                    </button>
                  );
                })}
                {childLimit.limit !== null && children.length > (childLimit.limit || 0) && (
                  <Link href="/pricing" className="block text-center text-xs font-bold text-emerald-700 bg-emerald-50 rounded-xl py-2">
                    رقّي باقتك لمتابعة كل الحالات
                  </Link>
                )}
              </div>

              <div className="lg:col-span-2">
                {selected && <ChildPanel key={selected.id} child={selected} onLocked={setLocked} />}
              </div>
            </div>
          ))}

        {tab === 'earnings' && <EarningsTab />}
        {tab === 'schedule' && <ScheduleTab onLocked={() => setLocked({ key: 'spec_bookings', name: 'الحجز الأونلاين' })} />}
        {tab === 'sessions' && <SessionsTab onLocked={() => setLocked({ key: 'spec_session_builder', name: 'بناء جلسات بالذكاء الاصطناعي' })} />}
        {tab === 'courses' && <CoursesTab onLocked={() => setLocked({ key: 'spec_courses', name: 'بيع الكورسات' })} />}
        {tab === 'reviews' && (
          <div className="space-y-3">
            <Link href={`/specialists/${profile.id}`} className="inline-block text-sm font-bold text-emerald-700">
              شوف ملفك العام زي ما أولياء الأمور شايفينه ←
            </Link>
            <ReviewsSection specialistId={profile.id} />
          </div>
        )}
        {tab === 'videos' && <VideosTab onLocked={setLocked} />}
        {tab === 'posts' && <PostsTab posts={myPosts} onLocked={setLocked} />}
        {tab === 'profile' && <ProfileTab />}
      </main>

      <ApiKeyNoticeModal isOpen={Boolean(locked)} onClose={() => setLocked(null)} featureName={locked?.name} featureKey={locked?.key} />
      <Footer />
      <MobileNav />
    </div>
  );
}

// ------------------------------------------------------------------ Child panel
function ChildPanel({ child, onLocked }: { child: Child; onLocked: (f: { key: string; name: string }) => void }) {
  useStoreVersion();
  const [notes, setNotes] = useState(child.specialist_notes || '');
  const [levels, setLevels] = useState(() => Object.fromEntries(LEVELS.map((l) => [l.key, Number(child[l.key]) || 1])));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCat, setGoalCat] = useState('نطق');
  const [insight, setInsight] = useState('');
  const [insightBusy, setInsightBusy] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [error, setError] = useState('');

  const goals = AppStore.getGoals(child.id);
  const results = AppStore.getSessionResults(child.id);
  const avg = results.length ? Math.round(results.reduce((a, r) => a + r.accuracy_percentage, 0) / results.length) : 0;

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await AppStore.updateChild(child.id, { specialist_notes: notes, ...levels } as Partial<Child>);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const addGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    if (!AppStore.canUse('spec_goals')) return onLocked({ key: 'spec_goals', name: 'الأهداف العلاجية' });
    try {
      await AppStore.addGoal({ child_id: child.id, title_ar: goalTitle.trim(), category: goalCat });
      setGoalTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة الهدف');
    }
  };

  const updateGoal = async (g: ChildGoal, patch: Partial<ChildGoal>) => {
    try {
      await AppStore.updateGoal(g.id, patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر التحديث');
    }
  };

  const runInsight = async () => {
    if (!AppStore.canUse('spec_ai_assistant')) return onLocked({ key: 'spec_ai_assistant', name: 'المساعد السريري الذكي' });
    setInsightBusy(true);
    setInsight('');
    try {
      const res = await fetch('/api/ai/specialist-insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childId: child.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل التحليل');
      if (data.usedAI) AppStore.noteServerUsage('spec_ai_assistant');
      setInsight(data.summary);
    } catch (err) {
      setInsight(err instanceof Error ? err.message : 'فشل التحليل');
    } finally {
      setInsightBusy(false);
    }
  };

  const openReport = () => {
    if (!AppStore.canUse('spec_reports')) return onLocked({ key: 'spec_reports', name: 'تقارير PDF للطباعة' });
    setShowReport(true);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-4xl">{child.avatar}</span>
            <div className="min-w-0">
              <h2 className="text-xl font-black text-gray-900 truncate">{child.name}</h2>
              <p className="text-xs text-gray-500">
                {ageOf(child.date_of_birth)} سنوات • {child.dialect} • {results.length} جلسة • متوسط الدقة {avg}%
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={runInsight}
              disabled={insightBusy}
              className="px-3 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {insightBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Brain className="w-3.5 h-3.5" />}
              تحليل AI
            </button>
            <button
              type="button"
              onClick={openReport}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center gap-1.5 border border-slate-200 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              تقرير
            </button>
          </div>
        </div>

        <div className="p-4 bg-indigo-50/60 rounded-2xl border border-indigo-100 text-xs space-y-1">
          <p className="font-bold text-indigo-950">المشكلة الأساسية: {child.primary_issue || '—'}</p>
          <p className="text-gray-700 leading-relaxed">ملاحظات ولي الأمر: {child.parent_notes || 'لا توجد'}</p>
        </div>

        {insight && (
          <div className="p-4 bg-violet-50 border border-violet-200 rounded-2xl text-sm text-violet-950 whitespace-pre-wrap leading-relaxed">
            {insight}
          </div>
        )}

        <div>
          <h3 className="text-sm font-black text-gray-900 mb-3">تقييم المستويات (من 5)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
            {LEVELS.map((l) => (
              <label key={l.key} className="flex items-center gap-3 text-xs font-bold text-gray-700">
                <span className="w-16 shrink-0">{l.label}</span>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={levels[l.key as string]}
                  onChange={(e) => setLevels((prev) => ({ ...prev, [l.key]: Number(e.target.value) }))}
                  className="flex-1 accent-emerald-600"
                />
                <span className="w-8 text-center text-emerald-700">{levels[l.key as string]}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-emerald-600" /> ملاحظاتك وتوجيهاتك لولي الأمر
          </h3>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="اكتب توجيهاتك وخطة الأسبوع القادم... (ولي الأمر هيشوفها في ملف الطفل)"
            className="w-full p-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm text-gray-900 focus:outline-hidden focus:border-emerald-600"
          />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ التقييم والملاحظات'}
            </button>
            {saved && (
              <span className="text-xs text-emerald-600 font-bold flex items-center gap-1">
                <CheckCircle className="w-4 h-4" /> تم الحفظ
              </span>
            )}
          </div>
          {error && <p className="text-xs text-rose-600 font-bold">{error}</p>}
        </div>
      </div>

      <SessionNoteRecorder child={child} onLocked={() => onLocked({ key: 'spec_ai_assistant', name: 'المساعد السريري الذكي' })} />

      <HomeworkCard child={child} compact />

      <KidProgressPanel child={child} />
      <WeeklyReportCard childId={child.id} childName={child.name} readOnly />
      <ArticulationScreen child={child} />

      {/* Goals */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-200 shadow-sm space-y-4">
        <h3 className="font-black text-gray-900 flex items-center gap-2">
          <Target className="w-5 h-5 text-emerald-600" /> الأهداف العلاجية
        </h3>
        <form onSubmit={addGoal} className="flex flex-col sm:flex-row gap-2">
          <input
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            placeholder="مثال: نطق الراء في أول الكلمة بدقة 80%"
            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
          />
          <select value={goalCat} onChange={(e) => setGoalCat(e.target.value)} className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm">
            {['نطق', 'لغة', 'قراءة', 'تواصل', 'سلوك'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button type="submit" className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-1">
            <Plus className="w-4 h-4" /> إضافة
          </button>
        </form>
        {goals.length === 0 && <p className="text-xs text-gray-500">لا توجد أهداف بعد.</p>}
        <div className="space-y-2.5">
          {goals.map((g) => (
            <div key={g.id} className="p-4 bg-gray-50 rounded-2xl border border-gray-200/80 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-900">{g.title_ar}</p>
                  <span className="text-[10px] text-gray-500 bg-white px-2 py-0.5 rounded-md border border-gray-200">{g.category}</span>
                  {!g.approved_by_specialist && (
                    <button
                      type="button"
                      onClick={() => updateGoal(g, { approved_by_specialist: true })}
                      className="mr-2 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md"
                    >
                      اقتراح من ولي الأمر — اعتماد
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="حذف الهدف"
                  onClick={() => confirm('حذف الهدف؟') && AppStore.deleteGoal(g.id)}
                  className="p-1.5 text-gray-400 hover:text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={10}
                  defaultValue={g.progress_percentage}
                  onMouseUp={(e) => updateGoal(g, { progress_percentage: Number((e.target as HTMLInputElement).value), status: Number((e.target as HTMLInputElement).value) >= 100 ? 'completed' : 'in_progress' })}
                  onTouchEnd={(e) => updateGoal(g, { progress_percentage: Number((e.target as HTMLInputElement).value), status: Number((e.target as HTMLInputElement).value) >= 100 ? 'completed' : 'in_progress' })}
                  className="flex-1 accent-emerald-600"
                />
                <span className="text-xs font-black text-emerald-700 w-10 text-center">{g.progress_percentage}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Results */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-200 shadow-sm space-y-3">
        <h3 className="font-black text-gray-900 flex items-center gap-2">
          <FileText className="w-5 h-5 text-indigo-600" /> آخر الجلسات
        </h3>
        {results.length === 0 ? (
          <p className="text-xs text-gray-500">لم يكمل الطفل أي جلسة بعد.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {results.slice(0, 8).map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="font-bold text-gray-800 truncate">{r.session_title_ar}</span>
                <span className="shrink-0 text-gray-500">{new Date(r.completed_at).toLocaleDateString('ar-EG')}</span>
                <span className="shrink-0 font-black text-indigo-700 w-12 text-left">{r.accuracy_percentage}%</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {showReport && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-start sm:items-center justify-center p-3 overflow-y-auto print:static print:bg-white print:p-0">
          <div id="print-report" className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-4 print:shadow-none print:rounded-none">
            <div className="flex items-center justify-between print:hidden">
              <h3 className="font-black">تقرير التقدم</h3>
              <button type="button" onClick={() => setShowReport(false)} aria-label="إغلاق">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="border-b pb-3">
              <h2 className="text-2xl font-black">تقرير متابعة: {child.name}</h2>
              <p className="text-xs text-gray-500">
                {new Date().toLocaleDateString('ar-EG')} • الأخصائي: {AppStore.getProfile()?.full_name}
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              {LEVELS.map((l) => (
                <div key={l.key} className="p-2 rounded-xl bg-slate-50 border">
                  <p className="text-gray-500">{l.label}</p>
                  <p className="font-black text-lg">{String(child[l.key])}/5</p>
                </div>
              ))}
            </div>
            <p className="text-sm">
              <b>الجلسات:</b> {results.length} • <b>متوسط الدقة:</b> {avg}%
            </p>
            <div className="text-sm space-y-1">
              <b>الأهداف:</b>
              {goals.map((g) => (
                <p key={g.id}>
                  • {g.title_ar} — {g.progress_percentage}%
                </p>
              ))}
            </div>
            <div className="text-sm">
              <b>ملاحظات الأخصائي:</b>
              <p className="whitespace-pre-wrap">{child.specialist_notes || '—'}</p>
            </div>
            {insight && <div className="text-sm whitespace-pre-wrap border-t pt-3">{insight}</div>}
            <button type="button" onClick={() => window.print()} className="print:hidden w-full py-3 rounded-xl bg-indigo-600 text-white font-bold text-sm flex items-center justify-center gap-2">
              <Printer className="w-4 h-4" /> طباعة / حفظ PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Videos tab
function VideosTab({ onLocked }: { onLocked: (f: { key: string; name: string }) => void }) {
  useStoreVersion();
  const profile = AppStore.getProfile();
  const categories = AppStore.getVideoCategories();
  const videos = AppStore.getEducationalVideos().filter((v) => v.specialist_id === profile?.id);
  const quota = AppStore.checkFeature('spec_video_upload');

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [url, setUrl] = useState('');
  const [duration, setDuration] = useState('');
  const [category, setCategory] = useState(categories[0]?.id || '');
  const [audience, setAudience] = useState('الأطفال من 4 إلى 8 سنوات');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const openModal = () => {
    if (!quota.allowed) return onLocked({ key: 'spec_video_upload', name: 'رفع الفيديوهات' });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) return setError('اكتب عنوان الفيديو');
    if (!isValidVideoUrl(url)) return setError('حط لينك الفيديو كامل (يبدأ بـ https://)');
    setBusy(true);
    try {
      await AppStore.addEducationalVideo({
        title_ar: title.trim(),
        description_ar: desc.trim(),
        category_id: category,
        video_url: url.trim(),
        storage_path: null,
        thumbnail_emoji: categories.find((c) => c.id === category)?.icon || '🎬',
        duration_label: duration.trim() || undefined,
        target_audience: audience.trim() || undefined,
        visibility,
      });
      setOpen(false);
      setTitle('');
      setDesc('');
      setUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الرفع');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-gray-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-gray-900 flex items-center gap-2">
            <Video className="w-5 h-5 text-emerald-600" /> فيديوهاتي
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            ارفع الفيديو على أي منصة (يوتيوب، فيسبوك، تيك توك...) وحط اللينك. الفيديو العام بيظهر لكل مستخدمي المنصة، ومتابعينك بيوصلهم إشعار فوراً.
          </p>
          {quota.limit !== null && (
            <p className="text-[11px] text-gray-400 mt-1">
              هذا الشهر: {quota.used} من {quota.limit}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={openModal}
          className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> إضافة فيديو (لينك)
        </button>
      </div>

      {videos.length === 0 ? (
        <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لم ترفع أي فيديو بعد.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {videos.map((v) => (
            <div key={v.id} className="bg-white rounded-3xl border border-gray-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-3xl">{v.thumbnail_emoji}</span>
                <span
                  className={`text-[10px] font-black px-2 py-1 rounded-full flex items-center gap-1 ${
                    v.visibility === 'followers' ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {v.visibility === 'followers' ? <UserCheck className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                  {v.visibility === 'followers' ? 'للمتابعين' : 'عام'}
                </span>
              </div>
              <h3 className="font-black text-sm text-gray-900 line-clamp-2">{v.title_ar}</h3>
              {v.is_hidden && <p className="text-[11px] text-rose-600 font-bold">أخفته الإدارة</p>}
              {v.approval_status === 'pending' && <p className="text-[11px] text-amber-600 font-bold">⏳ بانتظار مراجعة الإدارة قبل النشر</p>}
              {v.approval_status === 'rejected' && <p className="text-[11px] text-rose-600 font-bold">الفيديو مرفوض من الإدارة</p>}
              <div className="flex items-center gap-3 text-xs text-gray-500">
                <span className="flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" /> {v.views_count}
                </span>
                <span className="flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5" /> {v.likes_count}
                </span>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => AppStore.updateVideo(v.id, { visibility: v.visibility === 'followers' ? 'public' : 'followers' })}
                  className="flex-1 text-xs font-bold py-2 rounded-xl bg-slate-100 hover:bg-slate-200"
                >
                  {v.visibility === 'followers' ? 'اجعله عاماً' : 'للمتابعين فقط'}
                </button>
                <button
                  type="button"
                  aria-label="حذف الفيديو"
                  onClick={() => confirm('حذف الفيديو من المنصة؟') && AppStore.deleteVideo(v.id)}
                  className="px-3 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={() => !busy && setOpen(false)}>
          <form
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-3 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-lg">إضافة فيديو جديد</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">
              ارفع الفيديو على يوتيوب أو فيسبوك أو تيك توك أو إنستجرام أو جوجل درايف، وحط اللينك هنا — هيظهر جوه المنصة مباشرة.
            </p>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الفيديو" required className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            <textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="وصف مختصر وطريقة تطبيق التمرين" rows={3} className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            <input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" placeholder="https://youtube.com/watch?v=..." required className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            {url.trim() && (
              <p className={`text-[11px] font-bold ${isValidVideoUrl(url) ? 'text-emerald-700' : 'text-rose-600'}`}>
                {isValidVideoUrl(url)
                  ? `✓ ${resolveVideoSource(url).platform} — ${resolveVideoSource(url).kind === 'external' ? 'هيتفتح في صفحة المنصة الأصلية' : 'هيتعرض جوه المنصة'}`
                  : 'اللينك مش صحيح'}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm">
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name_ar}
                  </option>
                ))}
              </select>
              <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="المدة (مثال 5:30)" className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            </div>
            <input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="الفئة المستهدفة" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button type="button" onClick={() => setVisibility('public')} className={`p-3 rounded-xl border flex items-center gap-2 justify-center ${visibility === 'public' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-gray-200'}`}>
                <Globe className="w-4 h-4" /> عام للجميع
              </button>
              <button type="button" onClick={() => setVisibility('followers')} className={`p-3 rounded-xl border flex items-center gap-2 justify-center ${visibility === 'followers' ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-gray-200'}`}>
                <UserCheck className="w-4 h-4" /> لمتابعيني فقط
              </button>
            </div>
            {error && <p className="text-xs text-rose-600 font-bold">{error}</p>}
            <button type="submit" disabled={busy} className="w-full py-3 rounded-xl bg-emerald-600 text-white font-black text-sm flex items-center justify-center gap-2 disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {busy ? 'جاري النشر...' : 'نشر الفيديو'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------- Posts tab
function PostsTab({ posts, onLocked }: { posts: ReturnType<typeof AppStore.getSpecialistPosts>; onLocked: (f: { key: string; name: string }) => void }) {
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    if (!AppStore.canUse('spec_posts')) return onLocked({ key: 'spec_posts', name: 'نشر النصائح' });
    setBusy(true);
    setError('');
    try {
      await AppStore.addSpecialistPost({
        content_ar: content.trim(),
        tags: tags.split(/[,،]/).map((t) => t.trim().replace(/^#/, '')).filter(Boolean).slice(0, 5),
        visibility,
      });
      setContent('');
      setTags('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر النشر');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <form onSubmit={submit} className="lg:col-span-2 bg-white rounded-3xl p-5 sm:p-6 border border-gray-200 shadow-sm space-y-3 h-fit">
        <h2 className="font-black text-gray-900 flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-emerald-600" /> نصيحة جديدة
        </h2>
        <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={5} maxLength={5000} placeholder="شارك نصيحة عملية لأولياء الأمور..." className="w-full p-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm" />
        <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="وسوم مفصولة بفاصلة: نطق, قراءة" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
        <select value={visibility} onChange={(e) => setVisibility(e.target.value as 'public' | 'followers')} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm">
          <option value="public">عامة للجميع</option>
          <option value="followers">لمتابعيني فقط</option>
        </select>
        {error && <p className="text-xs text-rose-600 font-bold">{error}</p>}
        <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
          <Send className="w-4 h-4 rotate-180" /> نشر
        </button>
      </form>
      <div className="lg:col-span-3 space-y-3">
        {posts.length === 0 && <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لم تنشر نصائح بعد.</p>}
        {posts.map((p) => (
          <div key={p.id} className="bg-white rounded-3xl p-5 border border-gray-200 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-gray-500">
              <span>{new Date(p.created_at).toLocaleDateString('ar-EG')} • {p.visibility === 'followers' ? 'للمتابعين' : 'عامة'}</span>
              <button type="button" aria-label="حذف" onClick={() => confirm('حذف النصيحة؟') && AppStore.deletePost(p.id)} className="text-gray-400 hover:text-rose-600">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{p.content_ar}</p>
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Heart className="w-3.5 h-3.5" /> {p.likes_count}
              {p.tags?.map((t) => (
                <span key={t} className="bg-slate-100 px-2 py-0.5 rounded-full">
                  #{t}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Profile tab
function ProfileTab() {
  const profile = AppStore.getProfile();
  const [form, setForm] = useState({
    full_name: profile?.full_name || '',
    specialization: profile?.specialization || '',
    clinic_name: profile?.clinic_name || '',
    bio: profile?.bio || '',
    phone: profile?.phone || '',
  });
  const [msg, setMsg] = useState('');
  const dirty = useMemo(
    () =>
      form.full_name !== (profile?.full_name || '') ||
      form.specialization !== (profile?.specialization || '') ||
      form.clinic_name !== (profile?.clinic_name || '') ||
      form.bio !== (profile?.bio || '') ||
      form.phone !== (profile?.phone || ''),
    [form, profile]
  );

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await AppStore.updateProfile(form);
      setMsg('تم حفظ ملفك العام ✓');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'تعذر الحفظ');
    }
  };

  return (
    <form onSubmit={save} className="bg-white rounded-3xl p-5 sm:p-8 border border-gray-200 shadow-sm space-y-4 max-w-2xl">
      <h2 className="font-black text-gray-900">ملفك في دليل الأخصائيين</h2>
      {(
        [
          ['full_name', 'الاسم الظاهر'],
          ['specialization', 'التخصص'],
          ['clinic_name', 'العيادة / المركز'],
          ['phone', 'رقم للتواصل (لن يظهر للعامة)'],
        ] as const
      ).map(([k, label]) => (
        <label key={k} className="block space-y-1">
          <span className="text-xs font-bold text-gray-700">{label}</span>
          <input value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
        </label>
      ))}
      <label className="block space-y-1">
        <span className="text-xs font-bold text-gray-700">نبذة عنك وخبرتك</span>
        <textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={4} className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
      </label>
      <button type="submit" disabled={!dirty} className="px-6 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm disabled:opacity-50">
        حفظ
      </button>
      {msg && <p className="text-xs font-bold text-emerald-700">{msg}</p>}
    </form>
  );
}
