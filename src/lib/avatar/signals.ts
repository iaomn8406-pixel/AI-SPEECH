/**
 * الإشارات اللي بتحرك شخصية «سارة»: بتتحدث بسرعة كبيرة (كل فريم)
 * فبنحطها في كائن عادي بدل الـ state عشان الصفحة متعملش re-render.
 */
export type AvatarMood = 'neutral' | 'happy' | 'sad' | 'thinking' | 'surprised' | 'listening' | 'encourage';
export type AvatarGesture = 'clap' | 'nod' | 'wave' | 'shake' | 'laugh';

export interface AvatarSignals {
  /** فتحة البق من صوت سارة (0..1) */
  mouth: number;
  /** عرض البق: عالي = "إي"، واطي = "أو" */
  wide: number;
  /** سارة بتتكلم دلوقتي (لو مفيش مستوى صوت بنحرك البق تلقائي) */
  speaking: boolean;
  /** في حد بيتكلم معاها */
  listening: boolean;
  /** مكان وش الطفل قدام الكاميرا (-1 شمال الشاشة .. 1 يمين الشاشة) */
  gazeX: number;
  gazeY: number;
  faceSeen: boolean;
  mood: AvatarMood;
  moodUntil: number;
  gesture: AvatarGesture | null;
  gestureAt: number;
}

export function createSignals(): AvatarSignals {
  return {
    mouth: 0,
    wide: 0.5,
    speaking: false,
    listening: false,
    gazeX: 0,
    gazeY: 0,
    faceSeen: false,
    mood: 'neutral',
    moodUntil: 0,
    gesture: null,
    gestureAt: 0,
  };
}

const GESTURE_FOR: Partial<Record<string, AvatarGesture>> = {
  clap: 'clap',
  nod: 'nod',
  wave: 'wave',
  shake: 'shake',
  laugh: 'laugh',
};
const MOOD_FOR: Partial<Record<string, AvatarMood>> = {
  happy: 'happy',
  clap: 'happy',
  laugh: 'happy',
  sad: 'sad',
  thinking: 'thinking',
  surprised: 'surprised',
  encourage: 'encourage',
  nod: 'encourage',
  wave: 'happy',
};

/** تعبير واحد (من الذكاء الاصطناعي أو من رد الفعل التلقائي) */
export function express(s: AvatarSignals, emotion: string, ms = 3500) {
  const now = performance.now();
  const g = GESTURE_FOR[emotion];
  if (g) {
    s.gesture = g;
    s.gestureAt = now;
  }
  const m = MOOD_FOR[emotion];
  if (m) {
    s.mood = m;
    s.moodUntil = now + ms;
  }
}

export const AVATAR_EMOTIONS = ['happy', 'clap', 'laugh', 'sad', 'thinking', 'surprised', 'encourage', 'nod', 'wave', 'shake'] as const;
