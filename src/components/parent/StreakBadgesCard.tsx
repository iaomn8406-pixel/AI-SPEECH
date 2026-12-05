'use client';

import React from 'react';
import { Flame, Trophy, Star } from 'lucide-react';
import { computeBadges, computeStreak } from '@/lib/progress/streak';
import type { SessionResult } from '@/types/models';

/** سلسلة الأيام + النجوم + الشارات — من نتائج الطفل الحقيقية */
export default function StreakBadgesCard({ results, childName }: { results: SessionResult[]; childName: string }) {
  const s = computeStreak(results);
  const badges = computeBadges(results);
  const earned = badges.filter((b) => b.earned).length;

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-100 shadow-xs space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl bg-gradient-to-br from-orange-50 to-amber-50 border border-orange-100 p-3 text-center">
          <Flame className={`w-7 h-7 mx-auto ${s.current > 0 ? 'text-orange-500' : 'text-gray-300'}`} />
          <p className="text-2xl font-black text-orange-600">{s.current}</p>
          <p className="text-[11px] font-bold text-gray-500">أيام ورا بعض</p>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-yellow-50 to-amber-50 border border-yellow-100 p-3 text-center">
          <Star className="w-7 h-7 mx-auto text-amber-500 fill-amber-400" />
          <p className="text-2xl font-black text-amber-600">{s.stars}</p>
          <p className="text-[11px] font-bold text-gray-500">نجمة</p>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-violet-50 to-indigo-50 border border-violet-100 p-3 text-center">
          <Trophy className="w-7 h-7 mx-auto text-violet-600" />
          <p className="text-2xl font-black text-violet-700">
            {earned}/{badges.length}
          </p>
          <p className="text-[11px] font-bold text-gray-500">شارة</p>
        </div>
      </div>

      <p className={`text-sm font-bold rounded-2xl px-4 py-2.5 ${s.trainedToday ? 'bg-emerald-50 text-emerald-800' : 'bg-orange-50 text-orange-800'}`}>
        {s.trainedToday
          ? `برافو! ${childName} اتدرب النهارده ✓`
          : s.current > 0
            ? `${childName} عنده سلسلة ${s.current} أيام — جلسة واحدة النهارده تحافظ عليها 🔥`
            : `ابدأ سلسلة جديدة مع ${childName} بجلسة النهارده!`}
      </p>

      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
        {badges.map((b) => (
          <div
            key={b.id}
            title={`${b.title}: ${b.description}`}
            className={`rounded-2xl p-2 text-center border transition-all ${b.earned ? 'bg-violet-50 border-violet-200' : 'bg-gray-50 border-gray-100 grayscale opacity-60'}`}
          >
            <div className="text-2xl">{b.icon}</div>
            <p className="text-[10px] font-bold text-gray-700 leading-tight mt-1">{b.title}</p>
            {!b.earned && b.progress && (
              <div className="mt-1 h-1 bg-gray-200 rounded-full overflow-hidden">
                <div className="h-full bg-violet-500" style={{ width: `${(b.progress.current / b.progress.target) * 100}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
