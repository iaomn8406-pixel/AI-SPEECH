import type { Session, SessionActivity, SpecializationSlug } from '@/types/models';

const SLUGS: SpecializationSlug[] = ['speech-language', 'articulation', 'dyslexia-reading', 'social-communication', 'behavioral-emotional'];
const TYPES = ['listen_repeat', 'identify_image', 'choose_correct', 'match_word', 'complete_sentence', 'storytelling', 'picture_description', 'pronunciation_practice', 'interactive_question', 'social_scenario', 'phonemic_awareness'];

/** ينظف الجلسة اللي رجعت من الـ AI ويضمن إنها صالحة للعرض */
export function normalizeSession(raw: Record<string, unknown>, id: string): Session {
  const acts = Array.isArray(raw.activities) ? (raw.activities as Array<Record<string, unknown>>) : [];
  const activities: SessionActivity[] = acts.slice(0, 80).map((a, i) => {
    const type = (TYPES.includes(String(a.type)) ? a.type : 'listen_repeat') as SessionActivity['type'];
    const options = Array.isArray(a.options)
      ? (a.options as Array<Record<string, unknown>>).slice(0, 4).map((o, j) => ({
          id: `${id}-${i + 1}-o${j}`,
          text_ar: String(o.text_ar || ''),
          image_url: o.image_url ? String(o.image_url) : undefined,
          is_correct: Boolean(o.is_correct),
        }))
      : undefined;
    const target = a.expected_speech_target && String(a.expected_speech_target) !== 'null' ? String(a.expected_speech_target) : undefined;
    return {
      id: `${id}-${i + 1}`,
      session_id: id,
      order_number: i + 1,
      type: options && options.length > 1 && !options.some((o) => o.is_correct) ? 'listen_repeat' : type,
      title_ar: String(a.title_ar || `نشاط ${i + 1}`).slice(0, 140),
      instruction_ar: String(a.instruction_ar || '').slice(0, 400),
      prompt_content: String(a.prompt_content || target || '').slice(0, 300),
      expected_speech_target: target,
      visual_cue: String(a.visual_cue || '⭐').slice(0, 8),
      image_url: a.image_url ? String(a.image_url) : undefined,
      image_prompt: a.image_prompt ? String(a.image_prompt).slice(0, 400) : undefined,
      hint_ar: a.hint_ar ? String(a.hint_ar).slice(0, 300) : undefined,
      success_feedback_ar: String(a.success_feedback_ar || 'أحسنت يا بطل!'),
      encouragement_feedback_ar: String(a.encouragement_feedback_ar || 'حاول مرة كمان، أنت قدها!'),
      options,
    };
  });

  const slug = SLUGS.includes(raw.specialization_slug as SpecializationSlug) ? (raw.specialization_slug as SpecializationSlug) : 'speech-language';
  const difficulty = ['beginner', 'intermediate', 'advanced'].includes(String(raw.difficulty)) ? (raw.difficulty as Session['difficulty']) : 'beginner';
  return {
    id,
    stage_id: 'custom-stage',
    specialization_slug: slug,
    title_ar: String(raw.title_ar || 'جلسة مخصصة').slice(0, 140),
    title_en: 'Custom session',
    description_ar: String(raw.description_ar || '').slice(0, 600),
    description_en: '',
    duration_minutes: Math.min(240, Math.max(5, Number(raw.duration_minutes) || activities.length * 3)),
    difficulty,
    target_age_range: String(raw.target_age_range || '4-8 سنوات').slice(0, 40),
    target_skills_ar: Array.isArray(raw.target_skills_ar) ? (raw.target_skills_ar as unknown[]).map(String).slice(0, 6) : [],
    order_number: 99,
    is_published: true,
    is_generated: true,
    activities,
  };
}
