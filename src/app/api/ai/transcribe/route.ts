import { NextRequest, NextResponse } from 'next/server';
import { dailyCap, decodeAudio, logUsage, requireUser } from '@/lib/api/guard';
import { transcribeAudio } from '@/lib/ai/media';

export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const body = await req.json().catch(() => ({}));
  const wav = decodeAudio(body.audio);
  if (!wav) return NextResponse.json({ error: 'التسجيل مطلوب' }, { status: 400 });
  const capped = await dailyCap(ctx, 'transcribe', 600);
  if (capped) return capped;
  try {
    const text = await transcribeAudio(wav);
    await logUsage(ctx, 'transcribe');
    return NextResponse.json({ text });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'no_audio_ai') return NextResponse.json({ error: 'no_audio_ai' }, { status: 503 });
    return NextResponse.json({ error: 'تعذر فهم الصوت' }, { status: 502 });
  }
}
