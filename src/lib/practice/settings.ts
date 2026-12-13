/** إعدادات ركن البطل (الأدمن بيغيرها من «ركن البطل» في لوحة الإدارة) — key: student_features */
export interface StudentFeatures {
  /** ركن البطل كله */
  enabled: boolean;
  missions: boolean;
  /** عدد الكلمات في مهمة اليوم */
  mission_size: number;
  /** نجوم الكلمة الصح / المحاولة */
  stars_correct: number;
  stars_try: number;
  /** نجوم زيادة لما المهمة تخلص */
  mission_bonus: number;
  games: boolean;
  /** عدد جولات اللعبة */
  game_rounds: number;
  voice_journal: boolean;
  /** كلمات «صوتي قبل وبعد» */
  journal_words: number;
  mirror: boolean;
  read_along: boolean;
  /** نجوم الجلسة المكتملة */
  stars_session: number;
  rewards: boolean;
  daily_star_cap: number;
}

export const DEFAULT_STUDENT: StudentFeatures = {
  enabled: true,
  missions: true,
  mission_size: 6,
  stars_correct: 2,
  stars_try: 1,
  mission_bonus: 5,
  games: true,
  game_rounds: 8,
  voice_journal: true,
  journal_words: 5,
  mirror: true,
  read_along: true,
  stars_session: 3,
  rewards: true,
  daily_star_cap: 150,
};

const clampN = (v: unknown, min: number, max: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d;
};

export function normalizeStudent(v: unknown): StudentFeatures {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<StudentFeatures>;
  const d = DEFAULT_STUDENT;
  const b = (x: unknown, def: boolean) => (typeof x === 'boolean' ? x : def);
  return {
    enabled: b(o.enabled, d.enabled),
    missions: b(o.missions, d.missions),
    mission_size: clampN(o.mission_size, 3, 12, d.mission_size),
    stars_correct: clampN(o.stars_correct, 1, 10, d.stars_correct),
    stars_try: clampN(o.stars_try, 0, 5, d.stars_try),
    mission_bonus: clampN(o.mission_bonus, 0, 20, d.mission_bonus),
    games: b(o.games, d.games),
    game_rounds: clampN(o.game_rounds, 4, 15, d.game_rounds),
    voice_journal: b(o.voice_journal, d.voice_journal),
    journal_words: clampN(o.journal_words, 3, 8, d.journal_words),
    mirror: b(o.mirror, d.mirror),
    read_along: b(o.read_along, d.read_along),
    stars_session: clampN(o.stars_session, 0, 20, d.stars_session),
    rewards: b(o.rewards, d.rewards),
    daily_star_cap: clampN(o.daily_star_cap, 10, 1000, d.daily_star_cap),
  };
}
