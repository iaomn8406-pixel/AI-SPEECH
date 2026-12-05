import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { getVoiceConfig, synthesizeSpeech } from '@/lib/ai/media';

/** صوت الأخصائية — 204 يعني استخدم صوت المتصفح */
export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const { text } = await req.json().catch(() => ({}));
  if (typeof text !== 'string' || !text.trim()) return NextResponse.json({ error: 'النص مطلوب' }, { status: 400 });

  const cfg = await getVoiceConfig();
  if (cfg.provider === 'browser') return new NextResponse(null, { status: 204 });
  try {
    const out = await synthesizeSpeech(text.trim(), cfg);
    if (!out) return new NextResponse(null, { status: 204 });
    return new NextResponse(new Uint8Array(out.audio), {
      headers: { 'Content-Type': out.mime, 'Cache-Control': 'private, max-age=86400' },
    });
  } catch (err) {
    console.error('tts error:', err instanceof Error ? err.message : err);
    return new NextResponse(null, { status: 204 });
  }
}
