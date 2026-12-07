import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import type { Session, SessionActivity, SpecializationSlug } from '@/types/models';

const SLUGS: SpecializationSlug[] = ['speech-language', 'articulation', 'dyslexia-reading', 'social-communication', 'behavioral-emotional'];
const TYPES = ['listen_repeat', 'choose_correct', 'pronunciation_practice', 'complete_sentence', 'interactive_question', 'social_scenario', 'phonemic_awareness'];

function templateSession(id: string, childName: string, skill: string, age: number, slug: SpecializationSlug): Session {
  return {
    id,
    stage_id: 'custom-stage',
    specialization_slug: slug,
    title_ar: `جلسة مخصصة: ${skill} لـ ${childName}`,
    title_en: `Personalized Session for ${childName}`,
    description_ar: `جلسة تم إنشاؤها خصيصاً لمساعدة ${childName} على إتقان (${skill}) بأسلوب مرح وتدريجي.`,
    description_en: 'Personalized therapy session.',
    duration_minutes: 12,
    difficulty: 'beginner',
    target_age_range: `${age}-${age + 2} سنوات`,
    target_skills_ar: [skill, 'الاستماع الإيجابي', 'الثقة بالنفس'],
    order_number: 99,
    is_published: true,
    is_generated: true,
    activities: [
      {
        id: `${id}-1`,
        session_id: id,
        order_number: 1,
        type: 'listen_repeat',
        title_ar: `اسمع وكرر: ${skill}`,
        instruction_ar: `اسمع النطق الجميل وكرر معي بصوتك: "${skill}"`,
        prompt_content: skill,
        expected_speech_target: skill,
        visual_cue: '🌟',
        hint_ar: 'افتح فمك بهدوء وكرر الكلمة ببطء.',
        success_feedback_ar: `رائع جداً يا ${childName}! نطقك يزداد وضوحاً!`,
        encouragement_feedback_ar: 'محاولة شجاعة! هيا نجربها معاً مرة ثانية.',
      },
    ],
  };
}

export async function POST(req: NextRequest) {
  const ctx = await requireUser(['parent', 'specialist', 'admin']);
  if (ctx instanceof NextResponse) return ctx;

  const body = await req.json().catch(() => ({}));
  const childName = String(body.childName || 'البطل').slice(0, 60);
  const targetSkill = String(body.targetSkill || 'الكلمات والتعبير').slice(0, 120);
  const age = Math.min(14, Math.max(2, Number(body.age) || 5));
  const slug: SpecializationSlug = SLUGS.includes(body.specializationSlug) ? body.specializationSlug : 'speech-language';
  const makePublic = Boolean(body.isPublic) && ctx.profile.role === 'admin';

  if (ctx.profile.role === 'parent') {
    const blocked = await checkFeature(ctx, 'ai_session_generator', 'month');
    if (blocked) return blocked;
  }

  const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  let session = templateSession(id, childName, targetSkill, age, slug);
  const cfg = await getAIConfig();
  let tokens = 0;

  if (cfg) {
    try {
      const prompt = `صمم جلسة تخاطب/تأهيل تفاعلية لطفل اسمه ${childName} عمره ${age} سنوات، المهارة المستهدفة: "${targetSkill}"، التخصص: ${slug}.
أرجع JSON فقط بالشكل:
{"title_ar": "...", "description_ar": "...", "target_skills_ar": ["..."], "activities": [
 {"type": "واحد من: ${TYPES.join(', ')}", "title_ar": "...", "instruction_ar": "تعليمات قصيرة يقرأها الطفل", "prompt_content": "الكلمة أو الجملة", "expected_speech_target": "الكلمة المتوقع نطقها أو null", "visual_cue": "إيموجي واحد", "hint_ar": "...", "success_feedback_ar": "...", "encouragement_feedback_ar": "...", "options": [{"text_ar": "...", "is_correct": true}] }
]}
- من 4 إلى 6 أنشطة متدرجة الصعوبة، لغة عربية بسيطة ودافئة باللهجة المصرية الخفيفة.
- options مطلوبة فقط لنوع choose_correct (2 إلى 3 اختيارات واحد منها صحيح).`;
      const out = await aiChat(cfg, [{ role: 'user', content: prompt }], { temperature: 0.8, maxTokens: 2500, json: true, knowledge: 'builder', ctx });
      tokens = out.tokens;
      const raw = out.content.replace(/^```(json)?/m, '').replace(/```\s*$/m, '');
      const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      if (Array.isArray(parsed.activities) && parsed.activities.length > 0) {
        const activities: SessionActivity[] = parsed.activities.slice(0, 8).map((a: Record<string, unknown>, i: number) => ({
          id: `${id}-${i + 1}`,
          session_id: id,
          order_number: i + 1,
          type: (TYPES.includes(String(a.type)) ? a.type : 'listen_repeat') as SessionActivity['type'],
          title_ar: String(a.title_ar || 'نشاط'),
          instruction_ar: String(a.instruction_ar || ''),
          prompt_content: String(a.prompt_content || targetSkill),
          expected_speech_target: a.expected_speech_target ? String(a.expected_speech_target) : undefined,
          visual_cue: String(a.visual_cue || '⭐').slice(0, 8),
          hint_ar: a.hint_ar ? String(a.hint_ar) : undefined,
          success_feedback_ar: String(a.success_feedback_ar || 'أحسنت!'),
          encouragement_feedback_ar: String(a.encouragement_feedback_ar || 'حاول مرة أخرى!'),
          options: Array.isArray(a.options)
            ? (a.options as Array<Record<string, unknown>>).slice(0, 4).map((o, j) => ({
                id: `${id}-${i + 1}-o${j}`,
                text_ar: String(o.text_ar || ''),
                is_correct: Boolean(o.is_correct),
              }))
            : undefined,
        }));
        session = {
          ...session,
          title_ar: String(parsed.title_ar || session.title_ar).slice(0, 140),
          description_ar: String(parsed.description_ar || session.description_ar).slice(0, 500),
          target_skills_ar: Array.isArray(parsed.target_skills_ar) ? parsed.target_skills_ar.map(String).slice(0, 5) : session.target_skills_ar,
          duration_minutes: Math.max(8, activities.length * 3),
          activities,
        };
      }
    } catch (err) {
      console.error('generate-session AI error:', err instanceof Error ? err.message : err);
    }
  }

  const { error } = await ctx.supabase.from('custom_sessions').insert({ id, data: session, is_public: makePublic, created_by: ctx.user.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logUsage(ctx, 'ai_session_generator', { provider: cfg?.provider, model: cfg?.model, tokens });

  return NextResponse.json({ session, usedAI: tokens > 0 });
}
