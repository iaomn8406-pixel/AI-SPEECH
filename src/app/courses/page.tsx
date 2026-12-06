'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { useStoreVersion } from '@/lib/store/use-store';
import { getCourses } from '@/lib/market';
import type { Course } from '@/types/models';
import { GraduationCap, Loader2, Search, Stethoscope } from 'lucide-react';

export default function CoursesPage() {
  const { ready } = useStoreVersion();
  const [list, setList] = useState<Course[] | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!ready) return;
    getCourses().then((c) => setList(c.filter((x) => x.is_published && !x.is_hidden))).catch(() => setList([]));
  }, [ready]);

  const shown = (list || []).filter((c) => !q.trim() || `${c.title} ${c.description} ${c.author_name}`.includes(q.trim()));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="bg-gradient-to-l from-indigo-700 via-violet-700 to-slate-900 text-white rounded-3xl p-6 sm:p-10 shadow-xl space-y-3">
          <span className="inline-flex items-center gap-2 bg-white/15 px-3 py-1 rounded-full text-xs font-black">
            <GraduationCap className="w-4 h-4" /> كورسات الأخصائيين
          </span>
          <h1 className="text-2xl sm:text-4xl font-black">اتعلم إزاي تدرّب طفلك في البيت خطوة بخطوة</h1>
          <p className="text-sm text-indigo-100 max-w-2xl">كورسات عملية من أخصائيين تخاطب معتمدين. أول درس غالباً مجاني للتجربة.</p>
        </div>
        <div className="relative sm:w-80">
          <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن كورس..." className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm" />
        </div>
        {list === null ? (
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
        ) : shown.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white rounded-3xl p-10 text-center border border-dashed">لسه مفيش كورسات منشورة.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {shown.map((c) => (
              <Link key={c.id} href={`/courses/${c.id}`} className="bg-white rounded-3xl border border-gray-200 overflow-hidden card-lift flex flex-col" data-reveal>
                <div className="aspect-[16/9] bg-gradient-to-br from-indigo-100 via-violet-50 to-pink-100 flex items-center justify-center text-6xl">{c.cover_emoji}</div>
                <div className="p-4 space-y-2 flex-1 flex flex-col">
                  <h2 className="font-black text-gray-900 line-clamp-2">{c.title}</h2>
                  <p className="text-xs text-gray-500 line-clamp-2 flex-1">{c.description}</p>
                  <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                    <span className="text-xs font-bold text-emerald-700 flex items-center gap-1 min-w-0">
                      <Stethoscope className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{c.author_name}</span>
                    </span>
                    <span className="font-black text-indigo-700 shrink-0">{c.price_egp > 0 ? `${c.price_egp.toLocaleString('ar-EG')} ج.م` : 'مجاني'}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
