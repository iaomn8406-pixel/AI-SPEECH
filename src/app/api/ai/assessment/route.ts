import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import { parseModelJson } from '@/lib/ai/json';
import { PREBUILT_SESSIONS } from '@/lib/demo/prebuilt-curriculum';
import type { Child, Session } from '@/types/models';
import { DAILY_ACTIVITIES, scorePlacement, type TaskResult, type VoiceResult } from '@/lib/placement/score';

const clamp = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 1)));

/** التقييم المبدئي: إجابات ولي الأمر + عينة صوتية → ملخص + مستويات + خطة 4 أسابيع */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['parent', 'admin']);
  if (ctx instanceof NextResponse) return ctx;
  // تحديد المستوى لازم يشتغل دايماً: لو الباقة خلصت أو الذكاء الاصطناعي مش متاح بنعمل خطة بالقواعد
  const aiBlocked = await checkFeature(ctx, 'ai_assessment', 'month');

  const body = await req.json().catch(() => ({}));
  const { data: childRow } = await ctx.supabase.from('children').select('*').eq('id', String(body.childId || '')).maybeSingle();
  const child = childRow as Child | null;
  if (!child) return NextResponse.json({ error: 'الطفل غير موجود' }, { status: 404 });
  const cfg = aiBlocked ? null : await getAIConfig();
  const tasks: TaskResult[] = (Array.isArray(body.tasks) ? body.tasks : []).slice(0, 20).map((t: Record<string, unknown>) => ({
    id: String(t.id || ''),
    skill: (['comprehension', 'function', 'negation', 'phonology'].includes(String(t.skill)) ? t.skill : 'comprehension') as TaskResult['skill'],
    correct: Boolean(t.correct),
  }));
  const voiceRes: VoiceResult[] = (Array.isArray(body.voiceResults) ? body.voiceResults : []).slice(0, 12).map((v: Record<string, unknown>) => ({ word: String(v.word || ''), correct: Boolean(v.correct) }));
  const ageYears = Math.max(1, Math.floor((Date.now() - new Date(child.date_of_birth).getTime()) / (365.25 * 86400000)));
  const score = scorePlacement({ answers: (body.answers || {}) as Record<string, string | string[]>, tasks, voice: voiceRes, ageYears, childName: child.name });

  const answers = JSON.stringify(body.answers || {}).slice(0, 4000);
  const voice = JSON.stringify(body.voiceResults || []).slice(0, 1500);
  const { data: custom } = await ctx.supabase.from('custom_sessions').select('data');
  const sessions: Session[] = [...PREBUILT_SESSIONS, ...((custom as Array<{ data: Session }>) || []).map((c) => c.data)];
  const catalog = sessions.slice(0, 60).map((s) => `${s.id} | ${s.title_ar} | ${s.specialization_slug} | ${s.target_age_range}`).join('\n');

  const prompt = `أنت أخصائي تخاطب وتنمية طفل خبير. عمل ولي الأمر تقييم مبدئي لطفله في منصة "نُطق".
الطفل: ${child.name}، ${child.gender === 'female' ? 'بنت' : 'ولد'}، تاريخ الميلاد ${child.date_of_birth}، اللهجة ${child.dialect}، المشكلة كما وصفها الأهل: ${child.primary_issue}.
إجابات الاستبيان: ${answers}
نتيجة العينة الصوتية (الكلمة المطلوبة وهل نطقها صح): ${voice}
نتيجة مهام الطفل المباشرة (فهم، وظائف الأشياء، النفي، الوعي الصوتي): ${JSON.stringify(tasks).slice(0, 1500)}
تقدير مبدئي بالقواعد (استخدمه كمرجع وصحّحه لو الإجابات بتقول غير كده): ${JSON.stringify(score.levels)}

الجلسات المتاحة (id | العنوان | التخصص | السن):
${catalog}

المطلوب: تقييم واقعي (مش تشخيص نهائي) وخطة 4 أسابيع عملية للبيت. اكتب بالعامية المصرية البسيطة.
أرجع JSON فقط:
{
 "summary": "ملخص من 3-4 جمل لحالة الطفل",
 "strengths": ["..."], "needs": ["..."],
 "levels": {"speech_level":1-5,"comprehension_level":1-5,"communication_level":1-5,"pronunciation_level":1-5,"reading_level":1-5,"writing_level":1-5,"social_level":1-5},
 "red_flags": ["علامات تستدعي زيارة طبيب/أخصائي فوراً لو موجودة، وإلا قائمة فاضية"],
 "weeks": [
   {"week":1,"focus":"تركيز الأسبوع","goal":"هدف قابل للقياس","daily_activities":["نشاط بيتي 10 دقايق", "..."],"session_ids":["id من القائمة"]},
   {"week":2,...},{"week":3,...},{"week":4,...}
 ],
 "parent_tips": ["نصيحة عملية", "..."]
}
كل أسبوع فيه 3-4 أنشطة يومية و1-3 جلسات من القائمة بالـ id بالظبط.`;

  const validIds = new Set(sessions.map((s) => s.id));
  const saveBasic = async () => {
    const pool = sessions.filter((s) => score.specializations.includes(s.specialization_slug));
    const weeks = [1, 2, 3, 4].map((w) => {
      const spec = score.specializations[(w - 1) % score.specializations.length];
      return {
        week: w,
        focus: score.needs[(w - 1) % Math.max(1, score.needs.length)] || 'تنمية الكلام بالتدريج',
        goal: score.needs[(w - 1) % Math.max(1, score.needs.length)] ? `تحسّن ملحوظ في: ${score.needs[(w - 1) % score.needs.length]}` : 'المواظبة على التدريب اليومي',
        daily_activities: DAILY_ACTIVITIES[spec],
        session_ids: pool.slice((w - 1) * 2, (w - 1) * 2 + 2).map((s) => s.id),
      };
    });
    const planJson = {
      strengths: score.strengths,
      needs: score.needs,
      red_flags: score.red_flags,
      parent_tips: ['خليك هادي ومشجّع، والتدريب يبقى لعب قصير كل يوم', 'امدح المحاولة مش بس الإجابة الصح', 'قلل الشاشات واتكلم معاه أكتر'],
      levels: score.levels,
      weeks,
      focus_categories: score.focus_categories,
      specializations: score.specializations,
      mode: 'basic',
    };
    await ctx.supabase.from('child_plans').update({ is_active: false }).eq('child_id', child.id).eq('is_active', true);
    const { data: saved, error } = await ctx.supabase
      .from('child_plans')
      .insert({ child_id: child.id, assessment: { answers: body.answers || {}, voice: voiceRes, tasks }, summary: score.summary, plan: planJson })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    await ctx.supabase.from('children').update(score.levels).eq('id', child.id);
    return NextResponse.json({ plan: saved, levels: score.levels, mode: 'basic' });
  };
  if (!cfg) {
    try {
      return await saveBasic();
    } catch (err) {
      console.error('basic placement error:', err instanceof Error ? err.message : err);
      return NextResponse.json({ error: 'تعذر حفظ التقييم، جرّب تاني.' }, { status: 500 });
    }
  }

  try {
    const out = await aiChat(cfg, [{ role: 'user', content: prompt }], { temperature: 0.4, maxTokens: 3500, json: true, knowledge: 'clinical', ctx });
    const plan = parseModelJson<Record<string, unknown>>(out.content);
    if (!plan || !Array.isArray(plan.weeks)) throw new Error('bad_json');
    const weeks = (plan.weeks as Array<Record<string, unknown>>).slice(0, 4).map((w, i) => ({
      week: i + 1,
      focus: String(w.focus || ''),
      goal: String(w.goal || ''),
      daily_activities: (Array.isArray(w.daily_activities) ? w.daily_activities : []).map(String).slice(0, 5),
      session_ids: (Array.isArray(w.session_ids) ? w.session_ids : []).map(String).filter((id) => validIds.has(id)).slice(0, 3),
    }));
    const levels = (plan.levels || {}) as Record<string, unknown>;
    const cleanLevels = Object.fromEntries(
      ['speech_level', 'comprehension_level', 'communication_level', 'pronunciation_level', 'reading_level', 'writing_level', 'social_level'].map((k) => [k, clamp(levels[k])])
    );
    const cleanPlan = {
      strengths: (Array.isArray(plan.strengths) ? plan.strengths : []).map(String).slice(0, 6),
      needs: (Array.isArray(plan.needs) ? plan.needs : []).map(String).slice(0, 6),
      red_flags: (Array.isArray(plan.red_flags) ? plan.red_flags : []).map(String).slice(0, 5),
      parent_tips: (Array.isArray(plan.parent_tips) ? plan.parent_tips : []).map(String).slice(0, 6),
      levels: cleanLevels,
      weeks,
      focus_categories: score.focus_categories,
      specializations: score.specializations,
      mode: 'ai',
    };

    // الخطة القديمة بتبقى غير نشطة
    await ctx.supabase.from('child_plans').update({ is_active: false }).eq('child_id', child.id).eq('is_active', true);
    const { data: saved, error } = await ctx.supabase
      .from('child_plans')
      .insert({ child_id: child.id, assessment: { answers: body.answers || {}, voice: voiceRes, tasks }, summary: String(plan.summary || ''), plan: cleanPlan })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    // تحديث المستويات + هدف لكل أسبوع
    await ctx.supabase.from('children').update(cleanLevels).eq('id', child.id);
    await ctx.supabase.from('child_goals').insert(
      weeks.filter((w) => w.goal).map((w) => ({ child_id: child.id, title_ar: `الأسبوع ${w.week}: ${w.goal}`.slice(0, 200), category: 'خطة', approved_by_specialist: false, created_by: ctx.user.id }))
    );
    await logUsage(ctx, 'ai_assessment', { provider: cfg.provider, model: cfg.model, tokens: out.tokens, childId: child.id });
    return NextResponse.json({ plan: saved, levels: cleanLevels });
  } catch (err) {
    // الذكاء الاصطناعي فشل: نكمّل بالخطة المبنية على القواعد بدل ما نسيب ولي الأمر من غير نتيجة
    console.error('assessment AI error, using basic:', err instanceof Error ? err.message : err);
    try {
      return await saveBasic();
    } catch {
      return NextResponse.json({ error: 'تعذر عمل التقييم الآن، جرّب تاني.' }, { status: 502 });
    }
  }
}
