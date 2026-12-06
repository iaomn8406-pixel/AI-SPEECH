'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { enroll, getCourse, getMyEnrollments } from '@/lib/market';
import CouponField from '@/components/market/CouponField';
import { resolveVideoSource } from '@/lib/video-url';
import type { Course, CourseLesson, Enrollment } from '@/types/models';
import { Lock, PlayCircle, Loader2, CheckCircle2, ArrowRight, Stethoscope, ExternalLink } from 'lucide-react';

function CourseDetailPage() {
  const { ready } = useStoreVersion();
  const params = useParams();
  const id = String(params?.id || '');
  const [course, setCourse] = useState<Course | null | undefined>(undefined);
  const [lessons, setLessons] = useState<CourseLesson[]>([]);
  const [mine, setMine] = useState<Enrollment | null>(null);
  const [playing, setPlaying] = useState<CourseLesson | null>(null);
  const [showPay, setShowPay] = useState(false);
  const [method, setMethod] = useState('InstaPay');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; discount: number } | null>(null);
  const me = AppStore.getProfile();

  const load = async () => {
    const d = await getCourse(id);
    setCourse(d.course);
    setLessons(d.lessons);
    if (AppStore.getProfile()) {
      const e = await getMyEnrollments();
      setMine(e.find((x) => x.course_id === id && x.user_id === AppStore.getProfile()?.id) || null);
    }
  };
  useEffect(() => {
    if (ready) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, id]);

  const join = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!course) return;
    if (course.price_egp > 0 && !showPay) return setShowPay(true);
    const due = Math.max(0, course.price_egp - (coupon?.discount || 0));
    if (due > 0 && ref.trim().length < 3) return setMsg('اكتب رقم عملية التحويل');
    setBusy(true);
    setMsg('');
    try {
      const r = await enroll(course.id, due > 0 ? method : undefined, due > 0 ? ref.trim() : undefined, coupon?.code);
      setMsg(r.status === 'active' ? 'تم الاشتراك ✓' : 'تم إرسال طلبك — هيتفعل بعد تأكيد الدفع');
      setShowPay(false);
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };

  if (course === undefined) return <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto mt-24" />;
  if (course === null) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <p className="font-black">الكورس غير موجود</p>
        <Link href="/courses" className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold">
          كل الكورسات
        </Link>
      </div>
    );
  }

  const enrolled = mine?.status === 'active' || me?.id === course.specialist_id || me?.role === 'admin';
  const src = playing ? resolveVideoSource(playing.video_url) : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <Link href="/courses" className="text-sm font-bold text-gray-500 inline-flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> كل الكورسات
        </Link>
        <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-8 flex flex-col md:flex-row gap-6">
          <div className="w-full md:w-56 aspect-video md:aspect-square rounded-3xl bg-gradient-to-br from-indigo-100 to-pink-100 flex items-center justify-center text-7xl shrink-0 animate-float">{course.cover_emoji}</div>
          <div className="space-y-3 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900">{course.title}</h1>
            <Link href={`/specialists/${course.specialist_id}`} className="text-sm font-bold text-emerald-700 inline-flex items-center gap-1">
              <Stethoscope className="w-4 h-4" /> {course.author_name}
            </Link>
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{course.description}</p>
            <p className="text-2xl font-black text-indigo-700">{course.price_egp > 0 ? `${course.price_egp.toLocaleString('ar-EG')} ج.م` : 'مجاني'}</p>
            {enrolled ? (
              <p className="text-sm font-black text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-5 h-5" /> مشترك — كل الدروس مفتوحة
              </p>
            ) : mine?.status === 'pending' ? (
              <p className="text-sm font-bold text-amber-700">⏳ طلبك قيد المراجعة، هيتفعل بعد تأكيد الدفع</p>
            ) : !me ? (
              <Link href={`/login?next=/courses/${course.id}`} className="inline-block px-6 py-3 rounded-2xl bg-indigo-600 text-white font-black">
                سجّل للاشتراك
              </Link>
            ) : (
              <form onSubmit={join} className="space-y-2">
                {showPay && (
                  <div className="space-y-2 animate-pop-in max-w-sm">
                    <CouponField target="courses" amount={course.price_egp} onChange={setCoupon} />
                    {coupon && <p className="text-sm font-black text-emerald-700">المطلوب بعد الخصم: {Math.max(0, course.price_egp - coupon.discount).toLocaleString('ar-EG')} ج.م</p>}
                    {AppStore.getSettings().payment_instructions && (
                      <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 whitespace-pre-wrap">{AppStore.getSettings().payment_instructions}</div>
                    )}
                    <div className="grid grid-cols-2 gap-2 max-w-sm">
                      <select value={method} onChange={(e) => setMethod(e.target.value)} className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm">
                        {['InstaPay', 'فودافون كاش', 'اتصالات كاش', 'أورنج كاش', 'تحويل بنكي'].map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                      <input value={ref} onChange={(e) => setRef(e.target.value)} dir="ltr" placeholder="رقم العملية" className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
                    </div>
                  </div>
                )}
                <button type="submit" disabled={busy} className="px-6 py-3 rounded-2xl bg-indigo-600 text-white font-black flex items-center gap-2 disabled:opacity-60">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {course.price_egp > 0 ? (showPay ? 'تأكيد الاشتراك' : 'اشترك في الكورس') : 'اشترك مجاناً'}
                </button>
              </form>
            )}
            {msg && <p className="text-xs font-bold text-gray-600">{msg}</p>}
          </div>
        </section>

        {playing && src && (
          <section className="bg-black rounded-3xl overflow-hidden animate-pop-in">
            <div className={src.vertical ? 'aspect-[9/16] max-h-[75dvh] mx-auto' : 'aspect-video'}>
              {src.kind === 'file' ? (
                <video src={src.src} controls playsInline className="w-full h-full" />
              ) : src.kind === 'embed' ? (
                <iframe src={src.src} title={playing.title} className="w-full h-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
              ) : (
                <a href={src.src} target="_blank" rel="noopener noreferrer" className="w-full h-full flex items-center justify-center text-white gap-2 font-bold">
                  <ExternalLink className="w-5 h-5" /> فتح الدرس
                </a>
              )}
            </div>
            <p className="p-4 text-white font-black">{playing.title}</p>
          </section>
        )}

        <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-2">
          <h2 className="font-black text-gray-900 mb-1">الدروس</h2>
          {lessons.length === 0 && <p className="text-sm text-gray-500">الدروس هتظهر بعد الاشتراك.</p>}
          {lessons.map((l, i) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setPlaying(l)}
              className={`w-full text-right p-3 rounded-2xl flex items-center gap-3 transition-colors ${playing?.id === l.id ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
            >
              <PlayCircle className="w-6 h-6 text-indigo-600 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-sm text-gray-900">
                  {i + 1}. {l.title} {l.is_free_preview && !enrolled && <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 rounded">مجاني</span>}
                </span>
                {l.description && <span className="block text-xs text-gray-500 truncate">{l.description}</span>}
              </span>
            </button>
          ))}
          {!enrolled && course.price_egp > 0 && (
            <p className="text-xs text-gray-400 flex items-center gap-1 pt-2">
              <Lock className="w-3.5 h-3.5" /> باقي الدروس بتتفتح بعد الاشتراك
            </p>
          )}
        </section>
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <CourseDetailPage />
    </Suspense>
  );
}
