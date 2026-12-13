'use client';

import { AppStore } from '@/lib/store/app-store';
import { DEFAULT_STUDENT, type StudentFeatures } from './settings';
import { ALL_SOUNDS, COMMON_HARD_SOUNDS, WORD_BANK, type PracticeWord } from './words';

export type StarSource = 'session' | 'mission' | 'game' | 'read' | 'voice' | 'call' | 'bonus';
export type PracticeSource = 'mission' | 'game' | 'read' | 'call' | 'session' | 'voice';

export const studentSettings = (): StudentFeatures => AppStore.getSettings().student_features || DEFAULT_STUDENT;
const sb = () => AppStore.supabase;

export interface PracticeRow {
  item: string;
  sound: string | null;
  correct: boolean;
  score: number | null;
  created_at: string;
}

// ---------------------------------------------------------------- النجوم
type Listener = (n: number) => void;
const starListeners = new Set<Listener>();
export function onStars(fn: Listener) {
  starListeners.add(fn);
  return () => starListeners.delete(fn);
}

export async function getStars(childId: string): Promise<number> {
  const c = sb();
  if (!c) return 0;
  const { data } = await c.rpc('child_stars', { p_child: childId });
  return Number(data) || 0;
}

/** بيضيف نجوم (السيرفر بيقص لو عدّى الحد اليومي) وبيبلّغ الشاشات المفتوحة */
export async function awardStars(childId: string, source: StarSource, amount: number, note?: string): Promise<number> {
  const c = sb();
  const n = Math.max(0, Math.min(20, Math.round(amount)));
  if (!c || !n || !studentSettings().rewards) return 0;
  const { data } = await c.from('star_events').insert({ child_id: childId, source, amount: n, note: note?.slice(0, 120) || null }).select('amount');
  const got = Number(data?.[0]?.amount) || 0;
  if (got) {
    const total = await getStars(childId);
    starListeners.forEach((fn) => fn(total));
  }
  return got;
}

// ---------------------------------------------------------------- سجل التدريب
export async function logPractice(childId: string, rows: Array<{ item: string; sound?: string | null; correct: boolean; score?: number | null }>, source: PracticeSource) {
  const c = sb();
  if (!c || !rows.length) return;
  await c.from('practice_log').insert(
    rows.map((r) => ({ child_id: childId, item: r.item.slice(0, 80), sound: r.sound?.slice(0, 8) || null, correct: r.correct, score: r.score ?? null, source }))
  );
}

export async function recentPractice(childId: string, limit = 300): Promise<PracticeRow[]> {
  const c = sb();
  if (!c) return [];
  const { data } = await c.from('practice_log').select('item, sound, correct, score, created_at').eq('child_id', childId).order('created_at', { ascending: false }).limit(limit);
  return (data as PracticeRow[]) || [];
}

// ---------------------------------------------------------------- التكرار المتباعد
const DAY = 86_400_000;

/** دقة كل حرف من السجل */
export function soundStats(rows: PracticeRow[]) {
  const m = new Map<string, { n: number; ok: number }>();
  for (const r of rows) {
    if (!r.sound) continue;
    const x = m.get(r.sound) || { n: 0, ok: 0 };
    x.n++;
    if (r.correct) x.ok++;
    m.set(r.sound, x);
  }
  return [...m.entries()].map(([sound, x]) => ({ sound, attempts: x.n, accuracy: Math.round((x.ok / x.n) * 100) })).sort((a, b) => a.accuracy - b.accuracy);
}

/**
 * الحروف المستهدفة: الحروف اللي دقتها أقل من 75% في السجل + الكلمات اللي غلط فيها في تحديد المستوى،
 * ولو مفيش بيانات: الحروف الصعبة المشهورة.
 */
export function targetSounds(rows: PracticeRow[], placementWrongWords: string[] = []): string[] {
  const weak = soundStats(rows).filter((s) => s.attempts >= 2 && s.accuracy < 75).map((s) => s.sound);
  const fromPlacement = placementWrongWords.flatMap((w) => ALL_SOUNDS.filter((s) => w.includes(s)));
  const set = [...new Set([...weak, ...fromPlacement])].filter((s) => WORD_BANK[s]);
  return set.length ? set.slice(0, 4) : COMMON_HARD_SOUNDS.slice(0, 3);
}

/**
 * الكلمات اللي ميعادها جه: اللي غلط فيها بترجع تاني يوم، واللي صح مرة بترجع بعد يومين،
 * مرتين بعد 4 أيام، وتلاتة ورا بعض = اتقنها (بترجع بعد 10 أيام للمراجعة).
 */
export function dueItems(rows: PracticeRow[], now = Date.now()): string[] {
  const byItem = new Map<string, PracticeRow[]>();
  for (const r of rows) byItem.set(r.item, [...(byItem.get(r.item) || []), r]);
  const due: Array<{ item: string; weight: number }> = [];
  for (const [item, list] of byItem) {
    const last = list[0];
    let streak = 0;
    for (const r of list) {
      if (!r.correct) break;
      streak++;
    }
    const wait = streak === 0 ? 0.5 * DAY : streak === 1 ? 2 * DAY : streak === 2 ? 4 * DAY : 10 * DAY;
    const age = now - new Date(last.created_at).getTime();
    if (age >= wait) due.push({ item, weight: streak === 0 ? 0 : streak });
  }
  return due.sort((a, b) => a.weight - b.weight).map((d) => d.item);
}

/** مهمة اليوم: نص مراجعة للكلمات اللي ميعادها جه، والباقي كلمات جديدة من الحروف المستهدفة */
export function buildMission(rows: PracticeRow[], size: number, placementWrongWords: string[] = [], seed = new Date().toDateString()): PracticeWord[] {
  const bySound = targetSounds(rows, placementWrongWords);
  const all = Object.values(WORD_BANK).flat();
  const find = (w: string) => all.find((x) => x.word === w);
  const review = dueItems(rows)
    .map(find)
    .filter((x): x is PracticeWord => !!x)
    .slice(0, Math.ceil(size / 2));
  const seen = new Set(rows.map((r) => r.item));
  const used = new Set(review.map((r) => r.word));
  // ترتيب ثابت طول اليوم (نفس المهمة لو فتح الصفحة تاني)
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => ((h = (h * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const fresh: PracticeWord[] = [];
  const pools = bySound.map((s) => [...WORD_BANK[s]].sort((a, b) => Number(seen.has(a.word)) - Number(seen.has(b.word)) || rand() - 0.5));
  let i = 0;
  while (review.length + fresh.length < size && pools.some((p) => p.length)) {
    const pool = pools[i % pools.length];
    const w = pool.shift();
    if (w && !used.has(w.word)) {
      used.add(w.word);
      fresh.push(w);
    }
    i++;
  }
  return [...review, ...fresh].slice(0, size);
}

/** الكلمات اللي غلط فيها في اختبار تحديد المستوى */
export async function placementWrongWords(childId: string): Promise<string[]> {
  const c = sb();
  if (!c) return [];
  const { data } = await c.from('child_plans').select('assessment').eq('child_id', childId).eq('is_active', true).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const voice = (data?.assessment as { voice?: Array<{ word: string; correct: boolean }> } | undefined)?.voice || [];
  return voice.filter((v) => !v.correct).map((v) => v.word);
}

/** يوم القاهرة (YYYY-MM-DD) */
export const cairoDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
