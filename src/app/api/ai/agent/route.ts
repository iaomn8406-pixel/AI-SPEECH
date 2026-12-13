import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig, getPlatformSettings } from '@/lib/ai/server-config';
import { childAgentPrompt } from '@/lib/ai/prompts';
import { dailyCap, featureAllowed, logUsage, requireUser } from '@/lib/api/guard';
import type { Child } from '@/types/models';
import { memoryBlock } from '@/lib/ai/child-memory';
import { guidedInstructions, parseAgenda } from '@/lib/ai/guided-session';
import { normalizeStudent } from '@/lib/practice/settings';

/** عقل الأخصائية في المكالمة الصوتية مع الطفل */
export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  if (!(await featureAllowed(ctx, 'live_call'))) {
    return NextResponse.json({ error: 'الميزة غير متاحة في باقتك', code: 'feature_locked' }, { status: 402 });
  }
  const capped = await dailyCap(ctx, 'agent_turn', 500);
  if (capped) return capped;

  const body = await req.json().catch(() => ({}));
  const message = typeof body.message === 'string' ? body.message.slice(0, 1000) : '';
  const topic = typeof body.topic === 'string' ? body.topic.slice(0, 120) : 'تأهيل النطق والتخاطب';
  const history = (Array.isArray(body.history) ? body.history : [])
    .slice(-12)
    .filter((m: { role?: string; content?: string }) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m: { role: 'user' | 'assistant'; content: string }) => ({ role: m.role, content: m.content.slice(0, 800) }));

  let child: Child | null = null;
  if (typeof body.childId === 'string') {
    const { data } = await ctx.supabase.from('children').select('*').eq('id', body.childId).maybeSingle();
    child = data as Child | null;
  }

  const cfg = await getAIConfig();
  if (!cfg) {
    return NextResponse.json({ reply: 'معلش يا بطل، أنا مش قادرة أسمعك كويس دلوقتي. جرب كمان شوية!', show_image: false, offline: true });
  }

  // الذاكرة بتتبعت مع أول رسالة بس (التحية)، والخطة مع كل رسالة
  const student = normalizeStudent((await getPlatformSettings()).student_features);
  const agenda = student.guided_session ? parseAgenda(body.agenda) : null;
  let system = childAgentPrompt(child, topic);
  if (child && student.call_memory && !message.trim()) system += await memoryBlock(ctx, child.id, child.name);
  if (agenda && child) {
    system +=
      guidedInstructions(agenda, child.name, false) +
      '\nفي JSON زوّدي: "word_result": {"word": "...", "correct": true} لما تقيّمي كلمة من الخطة (وإلا null)، و "session_complete": true في رسالة الوداع بس.';
  }
  const userTurn = message.trim() ? `الطفل قال: «${message}»` : 'الطفل لسه داخل المكالمة — ابدئي بتحية قصيرة وسؤال بسيط يفتح التدريب.';
  try {
    const out = await aiChat(cfg, [{ role: 'system', content: system }, ...history, { role: 'user', content: userTurn }], {
      temperature: 0.7,
      maxTokens: 400,
      json: true, knowledge: 'child' });
    await logUsage(ctx, 'agent_turn', { provider: cfg.provider, model: cfg.model, tokens: out.tokens, childId: child?.id });
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(out.content.slice(out.content.indexOf('{'), out.content.lastIndexOf('}') + 1));
    } catch {
      parsed = { reply: out.content };
    }
    return NextResponse.json({
      reply: String(parsed.reply || '').replace(/\*/g, '').slice(0, 600) || 'ممكن تقولها تاني يا بطل؟',
      show_image: Boolean(parsed.show_image) && Boolean(parsed.image_prompt),
      image_prompt: String(parsed.image_prompt || '').slice(0, 400),
      image_caption: String(parsed.image_caption || '').slice(0, 80),
      dismiss_image: Boolean(parsed.dismiss_image),
      show_mouth: Boolean(parsed.show_mouth) && typeof parsed.mouth_sound === 'string' && parsed.mouth_sound.length > 0,
      mouth_sound: String(parsed.mouth_sound || '').trim().slice(0, 2),
      mouth_word: String(parsed.mouth_word || '').slice(0, 40),
      word_result:
        parsed.word_result && typeof parsed.word_result === 'object' && typeof (parsed.word_result as { word?: unknown }).word === 'string'
          ? { word: String((parsed.word_result as { word: string }).word).slice(0, 40), correct: Boolean((parsed.word_result as { correct?: unknown }).correct) }
          : null,
      session_complete: Boolean(parsed.session_complete),
      target_word: String(parsed.target_word || '').slice(0, 60),
    });
  } catch (err) {
    console.error('agent error:', err instanceof Error ? err.message : err);
    return NextResponse.json({ reply: 'ثانية واحدة يا بطل، الصوت قطع. قول تاني؟', show_image: false });
  }
}
