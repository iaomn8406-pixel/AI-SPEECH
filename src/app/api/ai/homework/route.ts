import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import { parseModelJson } from '@/lib/ai/json';
import type { Child } from '@/types/models';

/** واجب منزلي (4 مهام) مخصص للطفل — الصور بتتولد بعدها واحدة واحدة من المتصفح */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['parent', 'specialist', 'admin']);
  if (ctx instanceof NextResponse) return ctx;
  const feature = ctx.profile.role === 'specialist' ? 'spec_ai_assistant' : 'ai_homework';
  if (ctx.profile.role !== 'admin') {
    const blocked = await checkFeature(ctx, feature, 'month');
    if (blocked) return blocked;
  }
  const body = await req.json().catch(() => ({}));
  const { data: childRow } = await ctx.supabase.from('children').select('*').eq('id', String(body.childId || '')).maybeSingle();
  const child = childRow as Child | null;
  if (!child) return NextResponse.json({ error: 'الطفل غير موجود' }, { status: 404 });
  const cfg = await getAIConfig();
  if (!cfg) return NextResponse.json({ error: 'الذكاء الاصطناعي غير متاح حالياً' }, { status: 503 });

  const [{ data: goals }, { data: plan }] = await Promise.all([
    ctx.supabase.from('child_goals').select('title_ar, status').eq('child_id', child.id).neq('status', 'completed').limit(5),
    ctx.supabase.from('child_plans').select('plan, created_at').eq('child_id', child.id).eq('is_active', true).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const focus = String(body.focus || '').slice(0, 200);
  const prompt = `صمم واجب منزلي ممتع لطفل اسمه ${child.name} (${child.gender === 'female' ? 'بنت' : 'ولد'}، ميلاده ${child.date_of_birth}، مشكلته: ${child.primary_issue}، مستوى النطق ${child.pronunciation_level}/5).
${focus ? `التركيز المطلوب: ${focus}` : ''}
الأهداف الحالية: ${(goals || []).map((g) => g.title_ar).join('، ') || 'لا يوجد'}
${plan ? `خطة الأسابيع: ${JSON.stringify((plan.plan as { weeks?: unknown[] })?.weeks || []).slice(0, 1200)}` : ''}

4 مهام قصيرة (كل مهمة دقيقتين) بالعامية المصرية البسيطة، كل مهمة ليها صورة كرتونية واحدة.
أنواع المهام: "say" (الطفل ينطق كلمة)، "find" (يدور على حاجة في البيت)، "do" (حركة أو تمرين فم).
أرجع JSON فقط:
{"title":"عنوان الواجب","items":[{"type":"say|find|do","instruction":"التعليمات للطفل","target_word":"الكلمة لو say وإلا فاضي","image_prompt":"english description of one simple cartoon picture, no text"}]}`;
  try {
    const out = await aiChat(cfg, [{ role: 'user', content: prompt }], { temperature: 0.8, maxTokens: 1500, json: true, knowledge: 'builder', ctx });
    const hw = parseModelJson<{ title?: string; items?: Array<Record<string, unknown>> }>(out.content);
    if (!hw?.items?.length) throw new Error('bad_json');
    const items = hw.items.slice(0, 5).map((it, i) => ({
      id: `t${i + 1}`,
      type: ['say', 'find', 'do'].includes(String(it.type)) ? String(it.type) : 'do',
      instruction: String(it.instruction || '').slice(0, 300),
      target_word: String(it.target_word || '').slice(0, 60),
      image_prompt: String(it.image_prompt || '').slice(0, 400),
      image_url: null as string | null,
      done: false,
    }));
    const due = new Date();
    due.setDate(due.getDate() + 1);
    const { data: saved, error } = await ctx.supabase
      .from('homework')
      .insert({ child_id: child.id, created_by: ctx.user.id, title: String(hw.title || 'واجب النهارده').slice(0, 120), items, due_date: due.toISOString().slice(0, 10) })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    await logUsage(ctx, feature, { provider: cfg.provider, model: cfg.model, tokens: out.tokens, childId: child.id });
    return NextResponse.json({ homework: saved });
  } catch (err) {
    console.error('homework error:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'تعذر عمل الواجب، جرّب تاني.' }, { status: 502 });
  }
}
