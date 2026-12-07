import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import { parseModelJson } from '@/lib/ai/json';
import type { Child } from '@/types/models';

/** الأخصائي بيحكي الجلسة بصوته → تقرير منظم يتحفظ ويتشارك مع ولي الأمر */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['specialist', 'admin']);
  if (ctx instanceof NextResponse) return ctx;
  if (ctx.profile.role === 'specialist') {
    const blocked = await checkFeature(ctx, 'spec_ai_assistant', 'month');
    if (blocked) return blocked;
  }
  const body = await req.json().catch(() => ({}));
  const transcript = String(body.transcript || '').trim().slice(0, 12000);
  if (transcript.length < 20) return NextResponse.json({ error: 'احكي تفاصيل الجلسة الأول' }, { status: 400 });
  const { data: childRow } = await ctx.supabase.from('children').select('*').eq('id', String(body.childId || '')).maybeSingle();
  const child = childRow as Child | null;
  if (!child) return NextResponse.json({ error: 'الطفل غير مرتبط بك' }, { status: 404 });
  const cfg = await getAIConfig();
  if (!cfg) return NextResponse.json({ error: 'الذكاء الاصطناعي غير متاح حالياً' }, { status: 503 });

  const prompt = `أنت مساعد سريري لأخصائي تخاطب. ده تفريغ كلام الأخصائي عن جلسة الطفل ${child.name} (المشكلة: ${child.primary_issue}):
«${transcript}»

حوّله لتقرير جلسة احترافي ومنظم بالعربي (بدون ماركداون). أرجع JSON فقط:
{"summary":"ملخص الجلسة","activities_done":["..."],"observations":["ملاحظات سريرية"],"progress":"التقدم مقارنة بالسابق","challenges":["..."],"home_tasks":["واجب للبيت واضح"],"next_session":"خطة الجلسة الجاية","parent_message":"رسالة قصيرة دافئة لولي الأمر بالعامية","suggested_goals":["هدف قابل للقياس"]}`;
  try {
    const out = await aiChat(cfg, [{ role: 'user', content: prompt }], { temperature: 0.3, maxTokens: 2000, json: true, knowledge: 'clinical', ctx });
    const report = parseModelJson(out.content);
    if (!report) throw new Error('bad_json');
    const { data: saved, error } = await ctx.supabase
      .from('session_notes')
      .insert({ child_id: child.id, specialist_id: ctx.user.id, transcript, report, shared_with_parent: Boolean(body.share) })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    if (body.share) {
      await ctx.supabase.from('children').update({ specialist_notes: String((report as { parent_message?: string }).parent_message || '') || child.specialist_notes }).eq('id', child.id);
    }
    await logUsage(ctx, 'spec_ai_assistant', { provider: cfg.provider, model: cfg.model, tokens: out.tokens, childId: child.id });
    return NextResponse.json({ note: saved });
  } catch (err) {
    console.error('session-note error:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'تعذر عمل التقرير، جرّب تاني.' }, { status: 502 });
  }
}
