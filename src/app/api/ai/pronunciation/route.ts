import { NextRequest, NextResponse } from 'next/server';
import { dailyCap, decodeAudio, logUsage, requireUser } from '@/lib/api/guard';
import { judgePronunciation } from '@/lib/ai/media';

/** تقييم نطق الطفل من التسجيل الصوتي الحقيقي */
export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const body = await req.json().catch(() => ({}));
  const wav = decodeAudio(body.audio);
  const target = typeof body.target === 'string' ? body.target.slice(0, 200) : '';
  if (!wav || !target) return NextResponse.json({ error: 'التسجيل والكلمة المطلوبة مطلوبين' }, { status: 400 });
  const capped = await dailyCap(ctx, 'pronunciation_check', 400);
  if (capped) return capped;

  try {
    const verdict = await judgePronunciation(wav, target, String(body.childName || 'البطل').slice(0, 40));
    await logUsage(ctx, 'pronunciation_check', { childId: typeof body.childId === 'string' ? body.childId : null });
    return NextResponse.json(verdict);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'no_audio_ai') return NextResponse.json({ error: 'no_audio_ai' }, { status: 503 });
    console.error('pronunciation error:', msg);
    return NextResponse.json({ error: 'تعذر تحليل الصوت الآن' }, { status: 502 });
  }
}
