'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import FollowButton from '@/components/common/FollowButton';
import BookingWidget from '@/components/market/BookingWidget';
import ReviewsSection from '@/components/market/ReviewsSection';
import Stars from '@/components/market/Stars';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { getCourses } from '@/lib/market';
import type { Course, SpecialistDirectoryEntry } from '@/types/models';
import { BadgeCheck, Users, Baby, Video, MessageCircle, GraduationCap, Copy, Check, Loader2, ArrowRight } from 'lucide-react';

function SpecialistProfilePage() {
  const { ready } = useStoreVersion();
  const params = useParams();
  const id = String(params?.id || '');
  const [spec, setSpec] = useState<SpecialistDirectoryEntry | null | undefined>(undefined);
  const [courses, setCourses] = useState<Course[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!ready) return;
    AppStore.listSpecialists().then((l) => setSpec(l.find((s) => s.id === id) || null));
    getCourses(id).then((c) => setCourses(c.filter((x) => x.is_published))).catch(() => setCourses([]));
  }, [ready, id]);

  const me = AppStore.getProfile();
  const videos = AppStore.getEducationalVideos().filter((v) => v.specialist_id === id).slice(0, 6);

  if (spec === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
      </div>
    );
  }
  if (spec === null) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-4">
        <p className="font-black">الأخصائي غير موجود</p>
        <Link href="/specialists" className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm">
          دليل الأخصائيين
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <Link href="/specialists" className="text-sm font-bold text-gray-500 inline-flex items-center gap-1 hover:text-emerald-700">
          <ArrowRight className="w-4 h-4" /> كل الأخصائيين
        </Link>

        <section className="bg-gradient-to-l from-emerald-800 via-teal-800 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-white/15 border border-white/20 flex items-center justify-center text-5xl shrink-0 animate-float">👩‍⚕️</div>
            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-2xl sm:text-3xl font-black flex items-center gap-2 flex-wrap">
                {spec.full_name}
                {spec.is_verified && <BadgeCheck className="w-6 h-6 text-emerald-300" />}
              </h1>
              <p className="text-emerald-100 text-sm">{spec.specialization || 'أخصائي تخاطب'}</p>
              {spec.clinic_name && <p className="text-emerald-200/80 text-xs">{spec.clinic_name}</p>}
              <div className="flex flex-wrap items-center gap-3 pt-2 text-xs font-bold">
                {spec.reviews_count > 0 && (
                  <span className="flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
                    <Stars value={spec.avg_rating || 0} /> {spec.avg_rating} ({spec.reviews_count})
                  </span>
                )}
                <span className="flex items-center gap-1 bg-white/10 px-3 py-1.5 rounded-xl">
                  <Users className="w-3.5 h-3.5" /> {spec.followers_count} متابع
                </span>
                <span className="flex items-center gap-1 bg-white/10 px-3 py-1.5 rounded-xl">
                  <Baby className="w-3.5 h-3.5" /> {spec.children_count} طفل
                </span>
                <span className="flex items-center gap-1 bg-white/10 px-3 py-1.5 rounded-xl">
                  <Video className="w-3.5 h-3.5" /> {spec.videos_count} فيديو
                </span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-5">
            {me && <FollowButton specialistId={spec.id} />}
            {me && me.id !== spec.id && (
              <Link href={`/messages?to=${spec.id}`} className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-black flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4" /> مراسلة
              </Link>
            )}
            {spec.promo_code && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(spec.promo_code || '');
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-black flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} كود العيادة: <span dir="ltr">{spec.promo_code}</span>
              </button>
            )}
          </div>
        </section>

        {spec.bio && (
          <section className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6" data-reveal>
            <h2 className="font-black text-gray-900 mb-2">نبذة</h2>
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{spec.bio}</p>
          </section>
        )}

        {spec.has_booking && <BookingWidget specialistId={spec.id} specialistName={spec.full_name} />}

        {courses.length > 0 && (
          <section className="space-y-3" data-reveal>
            <h2 className="font-black text-gray-900 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-indigo-600" /> الكورسات
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {courses.map((c) => (
                <Link key={c.id} href={`/courses/${c.id}`} className="bg-white rounded-3xl border border-gray-200 p-5 flex gap-4 card-lift">
                  <span className="w-14 h-14 rounded-2xl bg-indigo-50 flex items-center justify-center text-3xl shrink-0">{c.cover_emoji}</span>
                  <span className="min-w-0">
                    <span className="block font-black text-gray-900 truncate">{c.title}</span>
                    <span className="block text-xs text-gray-500 line-clamp-2">{c.description}</span>
                    <span className="block text-sm font-black text-indigo-700 mt-1">{c.price_egp > 0 ? `${c.price_egp.toLocaleString('ar-EG')} ج.م` : 'مجاني'}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {videos.length > 0 && (
          <section className="space-y-3" data-reveal>
            <h2 className="font-black text-gray-900 flex items-center gap-2">
              <Video className="w-5 h-5 text-pink-600" /> فيديوهات
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {videos.map((v) => (
                <Link key={v.id} href={`/videos?v=${v.id}`} className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-3 card-lift">
                  <span className="text-3xl">{v.thumbnail_emoji}</span>
                  <span className="text-sm font-bold text-gray-900 line-clamp-2">{v.title_ar}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <ReviewsSection specialistId={spec.id} />
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <SpecialistProfilePage />
    </Suspense>
  );
}
