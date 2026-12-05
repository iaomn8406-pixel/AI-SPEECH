import { NextRequest, NextResponse } from 'next/server';
import { analyzeChildSpeech } from '@/lib/ai/speech';
import { requireUser } from '@/lib/api/guard';

export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const { spokenText, targetText } = await req.json().catch(() => ({}));
  if (typeof spokenText !== 'string' || typeof targetText !== 'string' || !spokenText || !targetText) {
    return NextResponse.json({ error: 'النص المنطوق والنص المستهدف مطلوبان' }, { status: 400 });
  }
  return NextResponse.json(analyzeChildSpeech(spokenText.slice(0, 500), targetText.slice(0, 500)));
}
