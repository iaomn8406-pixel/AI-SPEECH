import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { getProviderKey } from '@/lib/ai/server-config';
import { synthesizeSpeech, VOICE_CATALOG, type VoiceProvider } from '@/lib/ai/media';

/** الأدمن يسمع الصوت قبل ما يعتمده (بمفتاح محفوظ أو مفتاح لسه مكتوب) */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const b = await req.json().catch(() => ({}));
  const provider = b.provider as VoiceProvider;
  if (!['gemini', 'openai', 'elevenlabs'].includes(provider)) return NextResponse.json({ error: 'اختر مزود صوت' }, { status: 400 });
  const apiKey = (typeof b.apiKey === 'string' && b.apiKey.trim()) || (await getProviderKey(provider as 'gemini'))?.apiKey;
  if (!apiKey) return NextResponse.json({ error: 'لا يوجد مفتاح لهذا المزود — اكتبه أو احفظه أولاً' }, { status: 400 });
  const catalog = VOICE_CATALOG[provider as 'gemini'];
  const text = typeof b.text === 'string' && b.text.trim() ? b.text.trim().slice(0, 400) : 'أهلاً يا بطل! أنا سارة، يلا نتعلم حرف الراء مع بعض. قول ورايا: رَ رُ رِ!';
  try {
    const out = await synthesizeSpeech(text, {
      provider,
      apiKey,
      model: b.model || catalog.models[0],
      voice: b.voice || catalog.voices[0]?.id || '',
    });
    if (!out) return NextResponse.json({ error: 'لا يوجد صوت' }, { status: 400 });
    return new NextResponse(new Uint8Array(out.audio), { headers: { 'Content-Type': out.mime } });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'فشل توليد الصوت' }, { status: 502 });
  }
}
