import { NextRequest, NextResponse } from 'next/server';
import { AIOrchestrator } from '@/lib/ai/orchestrator';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { parentConsultantPrompt } from '@/lib/ai/prompts';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import { PREBUILT_SESSIONS } from '@/lib/demo/prebuilt-curriculum';
import type { Child, ChildGoal, Session, SessionResult } from '@/types/models';

const stripMarkdown = (t: string) => t.replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/\*/g, '•');

export async function POST(req: NextRequest) {
  const ctx = await requireUser(['parent', 'admin']);
  if (ctx instanceof NextResponse) return ctx;

  const body = await req.json().catch(() => ({}));
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
  const childId = typeof body.childId === 'string' ? body.childId : null;
  const voiceMode = Boolean(body.voice);
  if (!message) return NextResponse.json({ error: 'الرسالة مطلوبة' }, { status: 400 });

  const blocked = await checkFeature(ctx, 'ai_consultation', 'day');
  if (blocked) return blocked;

  // الطفل بيتجاب من قاعدة البيانات بصلاحيات المستخدم (RLS) — مستحيل يقرأ طفل حد تاني
  let child: Child | null = null;
  if (childId) {
    const { data } = await ctx.supabase.from('children').select('*').eq('id', childId).maybeSingle();
    child = data as Child | null;
  }
  if (!child) {
    const { data } = await ctx.supabase.from('children').select('*').eq('parent_id', ctx.user.id).order('created_at').limit(1);
    child = (data?.[0] as Child) || null;
  }
  if (!child) {
    return NextResponse.json({ error: 'أضف ملف طفلك أولاً حتى يقدر المستشار يساعدك.' }, { status: 400 });
  }

  const [{ data: results }, { data: custom }, { data: history }, { data: goals }] = await Promise.all([
    ctx.supabase.from('session_results').select('*').eq('child_id', child.id).order('completed_at', { ascending: false }).limit(10),
    ctx.supabase.from('custom_sessions').select('data'),
    ctx.supabase
      .from('consultation_messages')
      .select('sender, content')
      .eq('parent_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(10),
    ctx.supabase.from('child_goals').select('*').eq('child_id', child.id),
  ]);
  const sessions: Session[] = [...PREBUILT_SESSIONS, ...((custom as Array<{ data: Session }>) || []).map((c) => c.data)];
  const conversation = ((history as Array<{ sender: string; content: string }>) || [])
    .reverse()
    .filter((m) => m.sender !== 'system')
    .map((m) => ({ role: (m.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant', content: m.content }));

  const cfg = await getAIConfig();
  let reply = AIOrchestrator.generateSimulatedConsultation(child, message, sessions);
  let tokens = 0;
  let usedAI = false;

  if (cfg) {
    try {
      const system =
        parentConsultantPrompt(child, (results as SessionResult[]) || [], (goals as ChildGoal[]) || [], sessions) +
        (voiceMode ? '\n\nالرد ده هيتقال بالصوت في محادثة مباشرة: خليه قصير (3-4 جمل) وطبيعي كأنك بتتكلم.' : '');
      const out = await aiChat(cfg, [{ role: 'system', content: system }, ...conversation, { role: 'user', content: message }], {
        temperature: 0.7,
        maxTokens: 1200, knowledge: 'parent', ctx });
      if (out.content.trim()) {
        const text = stripMarkdown(out.content);
        const match = sessions.find((s) => text.includes(s.title_ar));
        reply = {
          message: text,
          suggestedAction: match
            ? { type: 'view_session', label_ar: `ابدأ جلسة: ${match.title_ar} ✨`, target_id: match.id }
            : reply.suggestedAction,
        };
        tokens = out.tokens;
        usedAI = true;
      }
    } catch (err) {
      console.error('consultation AI error:', err instanceof Error ? err.message : err);
    }
  }

  const { data: saved, error } = await ctx.supabase
    .from('consultation_messages')
    .insert([
      { parent_id: ctx.user.id, child_id: child.id, sender: 'user', content: message },
      { parent_id: ctx.user.id, child_id: child.id, sender: 'assistant', content: reply.message, suggested_action: reply.suggestedAction || null },
    ])
    .select('*');
  if (error) console.error('save consultation failed', error.message);

  await logUsage(ctx, 'ai_consultation', { provider: cfg?.provider, model: cfg?.model, tokens, childId: child.id });

  return NextResponse.json({
    message: reply.message,
    suggestedAction: reply.suggestedAction,
    usedAI,
    saved: saved || [],
  });
}
