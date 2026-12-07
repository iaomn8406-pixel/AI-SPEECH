'use client';

import React from 'react';
import Link from 'next/link';
import { PlayCircle, Video } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import type { Child } from '@/types/models';

/** أقسام الفيديو المناسبة لو الخطة قديمة ومفيهاش أقسام: بنستنتجها من المستويات */
function categoriesFromLevels(c: Child): string[] {
  const out: string[] = [];
  if (c.pronunciation_level <= 3) out.push('cat-r-sound', 'cat-tongue');
  if (c.speech_level <= 2 || c.comprehension_level <= 2) out.push('cat-early-words');
  if (c.reading_level <= 2) out.push('cat-reading');
  if (c.social_level <= 2) out.push('cat-behavior');
  return out.length ? out : ['cat-early-words'];
}

/** فيديوهات تخص حالة الطفل حسب نتيجة تحديد المستوى */
export default function RecommendedVideos({ child }: { child: Child }) {
  const plan = AppStore.getPlan(child.id);
  if (!plan) return null;
  const cats = plan.plan.focus_categories?.length ? plan.plan.focus_categories : categoriesFromLevels(child);
  const videos = AppStore.getEducationalVideos()
    .filter((v) => cats.includes(v.category_id))
    .sort((a, b) => cats.indexOf(a.category_id) - cats.indexOf(b.category_id))
    .slice(0, 4);
  if (!videos.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-black text-gray-900 flex items-center gap-2">
          <Video className="w-5 h-5 text-indigo-600" /> فيديوهات تناسب {child.name}
        </h2>
        <Link href={`/videos?cat=${cats[0]}`} className="text-xs font-bold text-indigo-600 shrink-0">
          كل الفيديوهات
        </Link>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {videos.map((v) => (
          <Link
            key={v.id}
            href={`/videos?v=${v.id}`}
            className="bg-white rounded-2xl border border-gray-200 p-4 flex items-start gap-3 hover:border-indigo-300 transition-colors"
          >
            <span className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <PlayCircle className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-sm text-gray-900 line-clamp-2">{v.title_ar}</span>
              <span className="block text-[11px] text-gray-500 mt-0.5 truncate">{v.category_name_ar || v.specialist_name}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
