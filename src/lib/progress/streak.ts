/** سلسلة الأيام والشارات — بتتحسب من نتائج الجلسات الحقيقية (بتوقيت القاهرة) */

export interface Badge {
  id: string;
  icon: string;
  title: string;
  description: string;
  earned: boolean;
  progress?: { current: number; target: number };
}

const CAIRO = 'Africa/Cairo';

export function dayKey(d: Date | string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
}

function prevDay(key: string): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export interface StreakInfo {
  current: number;
  longest: number;
  trainedToday: boolean;
  activeDays: number;
  /** نجوم: كل جلسة بتدي من 1 لـ 3 نجوم حسب الدقة */
  stars: number;
}

export function computeStreak(results: Array<{ completed_at: string; accuracy_percentage: number }>, now = new Date()): StreakInfo {
  const days = new Set(results.map((r) => dayKey(r.completed_at)));
  const today = dayKey(now);
  const yesterday = prevDay(today);

  let current = 0;
  let cursor = days.has(today) ? today : days.has(yesterday) ? yesterday : '';
  while (cursor && days.has(cursor)) {
    current++;
    cursor = prevDay(cursor);
  }

  const sorted = [...days].sort();
  let longest = 0;
  let run = 0;
  let last = '';
  for (const d of sorted) {
    run = last && prevDay(d) === last ? run + 1 : 1;
    longest = Math.max(longest, run);
    last = d;
  }

  const stars = results.reduce((a, r) => a + (r.accuracy_percentage >= 90 ? 3 : r.accuracy_percentage >= 70 ? 2 : 1), 0);
  return { current, longest, trainedToday: days.has(today), activeDays: days.size, stars };
}

export function computeBadges(results: Array<{ completed_at: string; accuracy_percentage: number; session_id: string }>): Badge[] {
  const s = computeStreak(results);
  const total = results.length;
  const perfect = results.filter((r) => r.accuracy_percentage >= 100).length;
  const distinct = new Set(results.map((r) => r.session_id)).size;
  const mk = (id: string, icon: string, title: string, description: string, current: number, target: number): Badge => ({
    id,
    icon,
    title,
    description,
    earned: current >= target,
    progress: { current: Math.min(current, target), target },
  });
  return [
    mk('first', '🌱', 'أول خطوة', 'أكمل أول جلسة', total, 1),
    mk('streak3', '🔥', '3 أيام ورا بعض', 'اتدرب 3 أيام متتالية', s.longest, 3),
    mk('streak7', '🏅', 'أسبوع بطل', 'اتدرب 7 أيام متتالية', s.longest, 7),
    mk('streak30', '👑', 'شهر كامل', 'اتدرب 30 يوم متتالي', s.longest, 30),
    mk('ten', '⭐', '10 جلسات', 'أكمل 10 جلسات', total, 10),
    mk('fifty', '🚀', '50 جلسة', 'أكمل 50 جلسة', total, 50),
    mk('perfect', '💯', 'نطق مثالي', 'جلسة بدقة 100%', perfect, 1),
    mk('explorer', '🧭', 'مستكشف', 'جرّب 5 جلسات مختلفة', distinct, 5),
    mk('stars100', '🌟', '100 نجمة', 'اجمع 100 نجمة', s.stars, 100),
  ];
}
