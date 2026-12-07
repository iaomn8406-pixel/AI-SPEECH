import { NextRequest, NextResponse } from 'next/server';
import { dailyCap, featureAllowed, logUsage, requireUser } from '@/lib/api/guard';
import { aiChat, getAIConfig } from '@/lib/ai/server-config';
import { bookBuilderPrompt } from '@/lib/ai/prompts';
import { maxBookPages, normalizeBook } from '@/lib/books/normalize';

export const maxDuration = 300;

const FEATURE: Record<string, string> = { parent: 'ai_books', specialist: 'spec_books' };

/** شات مع الـ AI لتأليف كتاب مصور (أو تعديله) */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin', 'specialist', 'parent']);
  if (ctx instanceof NextResponse) return ctx;
  const role = ctx.profile.role;
  if (role !== 'admin') {
    if (!(await featureAllowed(ctx, FEATURE[role]))) {
      return NextResponse.json({ error: 'الكتب المصورة مش متاحة في باقتك.', code: 'feature_locked' }, { status: 402 });
    }
    const capped = await dailyCap(ctx, 'book_builder', 60);
    if (capped) return capped;
  }
  const b = await req.json().catch(() => ({}));
  const list = (Array.isArray(b.messages) ? b.messages : [])
    .slice(-16)
    .filter((m: { role?: string; content?: string }) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string');
  const messages = list.map((m: { role: 'user' | 'assistant'; content: string }, i: number) => ({
    role: m.role,
    content: m.content.slice(0, i === list.length - 1 ? 100000 : 6000),
  }));
  if (messages.length === 0) return NextResponse.json({ error: 'اكتب فكرة الكتاب' }, { status: 400 });

  const cfg = await getAIConfig();
  if (!cfg) return NextResponse.json({ error: 'مفيش مفتاح ذكاء اصطناعي متفعّل على المنصة حالياً.' }, { status: 400 });
  const maxPages = maxBookPages(role);
  try {
    const out = await aiChat(cfg, [{ role: 'system', content: bookBuilderPrompt(maxPages) }, ...messages], {
      temperature: 0.8,
      maxTokens: cfg.provider === 'gemini' ? 40000 : 16000,
      json: true, knowledge: 'book', ctx });
    await logUsage(ctx, 'book_builder', { provider: cfg.provider, model: cfg.model, tokens: out.tokens });
    const raw = out.content.replace(/^```(json)?/m, '').replace(/```\s*$/m, '');
    let parsed: { reply?: string; book?: Record<string, unknown> | null } = {};
    try {
      parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    } catch {
      return NextResponse.json({ reply: raw.slice(0, 1500), book: null });
    }
    const book = parsed.book && Array.isArray(parsed.book.pages) && parsed.book.pages.length ? normalizeBook(parsed.book, maxPages) : null;
    return NextResponse.json({ reply: String(parsed.reply || '').replace(/\*/g, ''), book });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'فشل' }, { status: 502 });
  }
}
