'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import BannerArt from '@/components/common/BannerArt';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { resolveVideoSource } from '@/lib/video-url';
import type { EducationalVideo } from '@/types/models';
import { Video, Play, Heart, Eye, Clock, Stethoscope, X, UserCheck, Globe, Search, Users, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import FollowButton from '@/components/common/FollowButton';

export default function VideosPage() {
  const { version } = useStoreVersion();
  const [category, setCategory] = useState('all');
  const [feed, setFeed] = useState<'all' | 'following'>('all');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<EducationalVideo | null>(null);

  const categories = AppStore.getVideoCategories();
  const followed = AppStore.getFollowedSpecialistIds();
  const linkedSpecialist = AppStore.getProfile()?.linked_specialist_id;
  const videos = AppStore.getEducationalVideos();
  void version;

  // فتح فيديو مباشرة من رابط الإشعار /videos?v=ID
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('v');
    if (!id) return;
    const v = AppStore.getEducationalVideos().find((x) => x.id === id);
    if (v) {
      setActive(v);
      AppStore.recordVideoView(v.id);
    }
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim();
    return videos.filter((v) => {
      if (v.is_hidden && AppStore.getUserRole() !== 'admin') return false;
      if (category !== 'all' && v.category_id !== category) return false;
      if (feed === 'following' && !followed.includes(v.specialist_id) && v.specialist_id !== linkedSpecialist) return false;
      if (q && !`${v.title_ar} ${v.description_ar} ${v.specialist_name}`.includes(q)) return false;
      return true;
    });
  }, [videos, category, feed, followed, linkedSpecialist, query]);

  const open = (v: EducationalVideo) => {
    setActive(v);
    AppStore.recordVideoView(v.id);
    window.history.replaceState(null, '', `/videos?v=${v.id}`);
  };

  const close = () => {
    setActive(null);
    window.history.replaceState(null, '', '/videos');
  };

  const source = active ? resolveVideoSource(active.video_url) : null;
  const canWatch = AppStore.canUse('specialist_videos') || AppStore.getUserRole() !== 'parent';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="relative isolate overflow-hidden min-h-[300px] md:min-h-[260px] bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white p-6 sm:p-10 rounded-3xl shadow-xl">
          <BannerArt name="videos" tone="dark" />
          <div className="space-y-3 relative z-10 max-w-2xl">
            <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 px-3.5 py-1.5 rounded-full text-xs font-black text-pink-200">
              <Video className="w-3.5 h-3.5" />
              مكتبة فيديوهات الأخصائيين
            </div>
            <h1 className="text-2xl sm:text-4xl font-black">تمارين عملية تطبقها مع طفلك في البيت</h1>
            <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
              فيديوهات من أخصائيين معتمدين. تابع الأخصائي المفضل لك عشان يوصلك إشعار بكل فيديو جديد، وتشوف الفيديوهات الخاصة بمتابعيه.
            </p>
          </div>
          <div className="absolute -left-16 -bottom-16 w-72 h-72 bg-pink-500/10 rounded-full blur-3xl pointer-events-none" />
        </div>

        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="inline-flex bg-white border border-gray-200 p-1 rounded-xl text-xs font-bold self-start">
            <button
              type="button"
              onClick={() => setFeed('all')}
              className={`px-4 py-2 rounded-lg flex items-center gap-1.5 ${feed === 'all' ? 'bg-indigo-600 text-white' : 'text-gray-600'}`}
            >
              <Globe className="w-3.5 h-3.5" /> كل الفيديوهات
            </button>
            <button
              type="button"
              onClick={() => setFeed('following')}
              className={`px-4 py-2 rounded-lg flex items-center gap-1.5 ${feed === 'following' ? 'bg-indigo-600 text-white' : 'text-gray-600'}`}
            >
              <UserCheck className="w-3.5 h-3.5" /> من أتابعهم
            </button>
          </div>
          <div className="relative lg:w-72">
            <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن تمرين أو أخصائي..."
              className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm"
            />
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap border ${category === 'all' ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-gray-700 border-gray-200'}`}
          >
            الكل
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap border ${category === c.id ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-gray-700 border-gray-200'}`}
            >
              {c.icon} {c.name_ar}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-3">
            <Video className="w-10 h-10 mx-auto text-gray-300" />
            <p className="text-sm text-gray-600">
              {feed === 'following'
                ? 'لا توجد فيديوهات من الأخصائيين اللي بتتابعهم حالياً.'
                : 'لا توجد فيديوهات في هذا القسم بعد.'}
            </p>
            {feed === 'following' && (
              <Link href="/specialists" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">
                <Users className="w-4 h-4" /> تصفح الأخصائيين وتابعهم
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((v) => {
              const liked = AppStore.isVideoLiked(v.id);
              return (
                <div
                  key={v.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => open(v)}
                  onKeyDown={(e) => e.key === 'Enter' && open(v)}
                  className="bg-white rounded-3xl border border-gray-200 overflow-hidden shadow-xs hover:shadow-lg transition-all cursor-pointer group flex flex-col"
                >
                  <div className="aspect-video bg-gradient-to-br from-indigo-100 via-purple-50 to-pink-100 flex items-center justify-center relative">
                    <span className="text-6xl group-hover:scale-110 transition-transform">{v.thumbnail_emoji || '🎬'}</span>
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="w-14 h-14 rounded-full bg-white/90 text-indigo-700 flex items-center justify-center shadow-lg opacity-90 group-hover:scale-110 transition-transform">
                        <Play className="w-6 h-6 mr-[-2px]" />
                      </span>
                    </span>
                    {v.duration_label && (
                      <span className="absolute bottom-2 left-2 bg-black/70 text-white text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {v.duration_label}
                      </span>
                    )}
                    {v.visibility === 'followers' && (
                      <span className="absolute top-2 right-2 bg-indigo-600 text-white text-[10px] font-black px-2 py-1 rounded-lg flex items-center gap-1">
                        <UserCheck className="w-3 h-3" /> حصري للمتابعين
                      </span>
                    )}
                  </div>
                  <div className="p-4 space-y-2 flex-1 flex flex-col">
                    <h3 className="font-black text-sm text-gray-900 line-clamp-2">{v.title_ar}</h3>
                    <p className="text-xs text-gray-500 line-clamp-2 flex-1">{v.description_ar}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 min-w-0">
                        <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{v.specialist_name}</span>
                      </span>
                      <div className="flex items-center gap-3 text-[11px] text-gray-500 shrink-0">
                        <span className="flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" /> {v.views_count}
                        </span>
                        <button
                          type="button"
                          aria-label="إعجاب"
                          onClick={(e) => {
                            e.stopPropagation();
                            AppStore.toggleVideoLike(v.id);
                          }}
                          className={`flex items-center gap-1 ${liked ? 'text-rose-600' : ''}`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`} /> {v.likes_count}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {active && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-0 sm:p-4" onClick={close}>
          <div className="bg-white w-full h-full sm:h-auto sm:max-w-4xl sm:rounded-3xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-3 sm:p-4 border-b">
              <h3 className="font-black text-sm sm:text-base text-gray-900 truncate">{active.title_ar}</h3>
              <button type="button" onClick={close} aria-label="إغلاق" className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className={`bg-black mx-auto ${source?.vertical ? 'aspect-[9/16] max-h-[70dvh]' : 'aspect-video'} ${source?.kind === 'external' ? 'aspect-video' : ''}`}>
              {!canWatch ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-white gap-3 p-6 text-center">
                  <p className="font-bold">مكتبة الفيديوهات غير متاحة في باقتك الحالية.</p>
                  <Link href="/pricing" className="px-4 py-2 rounded-xl bg-white text-indigo-700 font-bold text-sm">
                    عرض الباقات
                  </Link>
                </div>
              ) : source?.kind === 'file' ? (
                <video src={source.src} controls playsInline className="w-full h-full" />
              ) : source?.kind === 'embed' ? (
                <iframe
                  src={source.src}
                  title={active.title_ar}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : source?.kind === 'external' ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-white p-6 text-center">
                  <p className="text-sm">الفيديو ده منشور على {source.platform}</p>
                  <a href={source.src} target="_blank" rel="noopener noreferrer" className="px-5 py-2.5 rounded-xl bg-white text-indigo-700 font-bold text-sm flex items-center gap-2">
                    <ExternalLink className="w-4 h-4" /> مشاهدة الفيديو
                  </a>
                </div>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white text-sm">رابط الفيديو غير صالح</div>
              )}
            </div>
            <div className="p-4 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-bold text-emerald-700 flex items-center gap-1.5">
                  <Stethoscope className="w-4 h-4" /> {active.specialist_name} • {active.specialist_title}
                </span>
                <FollowButton specialistId={active.specialist_id} />
              </div>
              <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{active.description_ar}</p>
              <a href={active.video_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600">
                <ExternalLink className="w-3.5 h-3.5" /> فتح على {source?.platform || 'المصدر'}
              </a>
              {active.target_audience && <p className="text-xs text-gray-500">الفئة المستهدفة: {active.target_audience}</p>}
            </div>
          </div>
        </div>
      )}

      <Footer />
      <MobileNav />
    </div>
  );
}
