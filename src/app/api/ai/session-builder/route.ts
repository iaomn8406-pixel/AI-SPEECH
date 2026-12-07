import { NextRequest, NextResponse } from 'next/server';
import { requireUser, logUsage, featureAllowed, dailyCap } from '@/lib/api/guard';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { SESSION_BUILDER_PROMPT } from '@/lib/ai/prompts';
import { normalizeSession } from '@/lib/ai/session-normalize';

// الجلسات الطويلة بتاخد وقت في التوليد
export const maxDuration = 300;

/** حوار مع الـ AI لبناء جلسة كاملة (الأدمن والأخصائي) */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin', 'specialist']);
  if (ctx instanceof NextResponse) return ctx;
  if (ctx.profile.role === 'specialist') {
    if (!(await featureAllowed(ctx, 'spec_session_builder'))) {
      return NextResponse.json({ error: 'بناء الجلسات بالذكاء الاصطناعي مش متاح في باقتك.', code: 'feature_locked' }, { status: 402 });
    }
    const capped = await dailyCap(ctx, 'session_builder', 80);
    if (capped) return capped;
  }
  const b = await req.json().catch(() => ({}));
  const messages = (Array.isArray(b.messages) ? b.messages : [])
    .slice(-20)
    .filter((m: { role?: string; content?: string }) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    // آخر رسالة ممكن تحمل الجلسة الحالية كاملة (جلسات طويلة جداً) فبنسيبلها مساحة أكبر
    .map((m: { role: 'user' | 'assistant'; content: string }, i: number, all: unknown[]) => ({
      role: m.role,
      content: m.content.slice(0, i === all.length - 1 ? 120000 : 6000),
    }));
  if (messages.length === 0) return NextResponse.json({ error: 'اكتب وصف الجلسة' }, { status: 400 });

  const cfg = await getAIConfig();
  if (!cfg) return NextResponse.json({ error: 'مفيش مفتاح ذكاء اصطناعي متفعّل على المنصة حالياً.' }, { status: 400 });

  try {
    const out = await aiChat(cfg, [{ role: 'system', content: SESSION_BUILDER_PROMPT }, ...messages], { temperature: 0.6, maxTokens: cfg.provider === 'gemini' ? 60000 : 16000, json: true, knowledge: 'builder', ctx });
    await logUsage(ctx, 'session_builder', { provider: cfg.provider, model: cfg.model, tokens: out.tokens });
    const raw = out.content.replace(/^```(json)?/m, '').replace(/```\s*$/m, '');
    let parsed: { reply?: string; session?: Record<string, unknown> | null } = {};
    try {
      parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    } catch {
      return NextResponse.json({ reply: raw.slice(0, 1500), session: null });
    }
    const session =
      parsed.session && Array.isArray(parsed.session.activities) && parsed.session.activities.length
        ? normalizeSession(parsed.session, `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
        : null;
    return NextResponse.json({ reply: String(parsed.reply || '').replace(/\*/g, ''), session });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'فشل' }, { status: 502 });
  }
}
