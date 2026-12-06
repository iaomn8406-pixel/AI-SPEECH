'use client';

import React, { useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import PageHero from '@/components/common/PageHero';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import FollowButton from '@/components/common/FollowButton';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import type { SpecialistDirectoryEntry } from '@/types/models';
import { Stethoscope, CheckCircle2, Heart, Copy, Check, Award, MessageSquare, Video, Users, Search, Baby, LogIn } from 'lucide-react';
import Link from 'next/link';

export default function SpecialistsPage() {
  const { ready, version } = useStoreVersion();
  const [specialists, setSpecialists] = useState<SpecialistDirectoryEntry[] | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<'all' | 'following'>('all');
  const [query, setQuery] = useState('');

  const loggedIn = AppStore.isLoggedIn();
  const posts = AppStore.getSpecialistPosts().filter((p) => !p.is_hidden);
  const followedIds = AppStore.getFollowedSpecialistIds();

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'following') setFeedFilter('following');
  }, []);

  useEffect(() => {
    if (!ready) return;
    AppStore.listSpecialists().then(setSpecialists);
  }, [ready, version]);

  const copy = (code: string, id: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const shown = (specialists || []).filter((s) =>
    query.trim() ? `${s.full_name} ${s.specialization || ''} ${s.clinic_name || ''}`.includes(query.trim()) : true
  );
  const filteredPosts = feedFilter === 'following' ? posts.filter((p) => followedIds.includes(p.specialist_id)) : posts;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-10">
        <PageHero
          art="specialists"
          tone="emerald"
          fallback="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900"
          badge={<><Stethoscope className="w-3.5 h-3.5 text-emerald-300" /> دليل أخصائيي النطق والتخاطب</>}
          title="تابع أخصائي طفلك واستفد من نصائحه"
          description="تابع الأخصائي عشان يوصلك إشعار بكل فيديو ونصيحة جديدة، أو استخدم كود العيادة عشان يتابع تقدم طفلك بنفسه."
        >
          <Link
            href="/videos"
            className="px-5 py-2.5 bg-white/15 hover:bg-white/25 backdrop-blur-md text-white font-bold text-sm rounded-2xl border border-white/20 flex items-center gap-2"
          >
            <Video className="w-4 h-4 text-yellow-300" />
            <span>فيديوهات الأخصائيين</span>
          </Link>
        </PageHero>

        {!loggedIn && ready && (
          <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-indigo-900 font-bold">سجّل الدخول لمتابعة الأخصائيين ورؤية نصائحهم الحصرية.</p>
            <Link href="/login?next=/specialists" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 justify-center">
              <LogIn className="w-4 h-4" /> تسجيل الدخول
            </Link>
          </div>
        )}

        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xl sm:text-2xl font-black text-gray-900 flex items-center gap-2">
              <Award className="w-6 h-6 text-emerald-600" />
              <span>الأخصائيون على المنصة</span>
            </h2>
            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث بالاسم أو التخصص أو العيادة"
                className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm"
              />
            </div>
          </div>

          {specialists === null ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[0, 1].map((i) => (
                <div key={i} className="h-44 rounded-3xl bg-white border border-gray-100 animate-pulse" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لا يوجد أخصائيون مسجلون بعد.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {shown.map((spec) => (
                <div key={spec.id} className="bg-white rounded-3xl border border-gray-200/90 p-5 sm:p-6 shadow-xs hover:shadow-lg transition-all flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-emerald-100 to-teal-50 border border-emerald-200 flex items-center justify-center text-3xl shrink-0">
                        👩‍⚕️
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Link href={`/specialists/${spec.id}`} className="font-black text-base sm:text-lg text-gray-900 truncate hover:text-emerald-700">
                            {spec.full_name}
                          </Link>
                          {spec.is_verified && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" /> موثّق
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-gray-500 truncate">{spec.specialization || 'أخصائي تخاطب'}</p>
                        {spec.clinic_name && <p className="text-[11px] text-gray-400 truncate">{spec.clinic_name}</p>}
                      </div>
                    </div>
                    {loggedIn && <FollowButton specialistId={spec.id} size="sm" />}
                  </div>

                  {spec.bio && <p className="text-xs text-gray-600 leading-relaxed line-clamp-3">{spec.bio}</p>}

                  <div className="flex flex-wrap items-center gap-2">
                    {spec.reviews_count > 0 && (
                      <span className="text-xs font-bold text-amber-600 flex items-center gap-1">★ {spec.avg_rating} ({spec.reviews_count})</span>
                    )}
                    {spec.has_booking && (
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        حجز أونلاين{spec.min_price ? ` من ${spec.min_price.toLocaleString('ar-EG')} ج.م` : ''}
                      </span>
                    )}
                    <Link href={`/specialists/${spec.id}`} className="mr-auto text-xs font-black text-emerald-700 hover:underline">
                      الملف الكامل والحجز ←
                    </Link>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-gray-500">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {spec.followers_count} متابع
                    </span>
                    <span className="flex items-center gap-1">
                      <Baby className="w-3.5 h-3.5" /> {spec.children_count} طفل
                    </span>
                    <span className="flex items-center gap-1">
                      <Video className="w-3.5 h-3.5" /> {spec.videos_count} فيديو
                    </span>
                  </div>

                  {spec.promo_code && (
                    <div className="bg-slate-50 p-3 rounded-2xl border border-gray-100 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] text-gray-500 font-bold">كود العيادة للربط:</p>
                        <p dir="ltr" className="font-mono text-sm font-black text-emerald-800 tracking-wider text-right">
                          {spec.promo_code}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copy(spec.promo_code || '', spec.id)}
                        className="px-3 py-1.5 bg-white text-gray-700 border border-gray-200 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0"
                      >
                        {copiedId === spec.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === spec.id ? 'تم' : 'نسخ'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {loggedIn && (
          <section className="space-y-5 pt-4 border-t border-gray-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-xl sm:text-2xl font-black text-gray-900 flex items-center gap-2">
                <MessageSquare className="w-6 h-6 text-indigo-600" />
                <span>نصائح الأخصائيين</span>
              </h2>
              <div className="inline-flex bg-slate-200/70 p-1 rounded-xl text-xs font-bold text-slate-700 self-start">
                <button
                  type="button"
                  onClick={() => setFeedFilter('all')}
                  className={`px-4 py-1.5 rounded-lg ${feedFilter === 'all' ? 'bg-white text-indigo-600 shadow-xs' : ''}`}
                >
                  الكل ({posts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFeedFilter('following')}
                  className={`px-4 py-1.5 rounded-lg ${feedFilter === 'following' ? 'bg-white text-indigo-600 shadow-xs' : ''}`}
                >
                  من أتابعهم
                </button>
              </div>
            </div>

            {filteredPosts.length === 0 ? (
              <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لا توجد نصائح هنا بعد.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredPosts.map((post) => {
                  const liked = AppStore.isPostLiked(post.id);
                  return (
                    <div key={post.id} className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-200 shadow-xs space-y-3 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-2xl p-1 bg-emerald-50 rounded-xl">👩‍⚕️</span>
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-sm text-gray-900 truncate">{post.specialist_name}</h4>
                              <p className="text-[11px] text-gray-500 truncate">{post.specialist_title}</p>
                            </div>
                          </div>
                          <span className="text-[11px] text-gray-400 shrink-0">{new Date(post.created_at).toLocaleDateString('ar-EG')}</span>
                        </div>
                        <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">{post.content_ar}</p>
                      </div>
                      <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {post.tags?.map((t) => (
                            <span key={t} className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                              #{t}
                            </span>
                          ))}
                          {post.visibility === 'followers' && (
                            <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-bold">للمتابعين</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => AppStore.togglePostLike(post.id)}
                          className={`flex items-center gap-1 text-xs font-bold shrink-0 ${liked ? 'text-rose-600' : 'text-gray-500'}`}
                        >
                          <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} /> {post.likes_count}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <Footer />
      <MobileNav />
    </div>
  );
}
