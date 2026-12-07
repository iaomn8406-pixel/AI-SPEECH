import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import type { Child, ChildGoal, SessionResult } from '@/types/models';

/** المساعد السريري للأخصائي: ملخص تقدم الطفل + اقتراح الخطة القادمة */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['specialist', 'admin']);
  if (ctx instanceof NextResponse) return ctx;
  const { childId } = await req.json().catch(() => ({}));
  if (typeof childId !== 'string') return NextResponse.json({ error: 'childId مطلوب' }, { status: 400 });

  if (ctx.profile.role === 'specialist') {
    const blocked = await checkFeature(ctx, 'spec_ai_assistant', 'month');
    if (blocked) return blocked;
  }

  const { data: child } = await ctx.supabase.from('children').select('*').eq('id', childId).maybeSingle();
  if (!child) return NextResponse.json({ error: 'الطفل غير موجود أو غير مرتبط بك' }, { status: 404 });
  const [{ data: results }, { data: goals }] = await Promise.all([
    ctx.supabase.from('session_results').select('*').eq('child_id', childId).order('completed_at', { ascending: false }).limit(20),
    ctx.supabase.from('child_goals').select('*').eq('child_id', childId),
  ]);

  const c = child as Child;
  const rs = (results as SessionResult[]) || [];
  const gs = (goals as ChildGoal[]) || [];
  const avg = rs.length ? Math.round(rs.reduce((a, r) => a + r.accuracy_percentage, 0) / rs.length) : 0;

  const cfg = await getAIConfig();
  if (!cfg) {
    return NextResponse.json({
      summary: `عدد الجلسات: ${rs.length} • متوسط الدقة: ${avg}% • أهداف مكتملة: ${gs.filter((g) => g.status === 'completed').length}/${gs.length}.\n(فعّل مفتاح AI من لوحة الإدارة للحصول على تحليل سريري تفصيلي.)`,
      usedAI: false,
    });
  }

  const prompt = `أنت مساعد سريري لأخصائي تخاطب. حلل بيانات الطفل التالية واكتب تقريراً مختصراً بالعربية (بدون ماركداون) يتضمن:
1) ملخص التقدم 2) نقاط القوة 3) نقاط تحتاج تدريب 4) 3 أهداف مقترحة للأسبوعين القادمين 5) نصيحة لولي الأمر.
الطفل: ${c.name}، تاريخ الميلاد ${c.date_of_birth}، المشكلة: ${c.primary_issue}.
المستويات (من 5): نطق ${c.pronunciation_level}، فهم ${c.comprehension_level}، تواصل ${c.communication_level}، قراءة ${c.reading_level}، اجتماعي ${c.social_level}.
آخر الجلسات: ${rs.slice(0, 10).map((r) => `${r.session_title_ar} (${r.accuracy_percentage}%)`).join('، ') || 'لا يوجد'}.
الأهداف: ${gs.map((g) => `${g.title_ar} [${g.status} ${g.progress_percentage}%]`).join('، ') || 'لا يوجد'}.
ملاحظات ولي الأمر: ${c.parent_notes || '-'}. ملاحظات الأخصائي: ${c.specialist_notes || '-'}.`;

  try {
    const out = await aiChat(cfg, [{ role: 'user', content: prompt }], { temperature: 0.5, maxTokens: 1200, knowledge: 'clinical', ctx });
    await logUsage(ctx, 'spec_ai_assistant', { provider: cfg.provider, model: cfg.model, tokens: out.tokens, childId });
    return NextResponse.json({ summary: out.content.replace(/\*\*/g, ''), usedAI: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'فشل التحليل' }, { status: 502 });
  }
}
