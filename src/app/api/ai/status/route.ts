import { NextResponse, connection } from 'next/server';
import { getAIConfig } from '@/lib/ai/server-config';
import { getAudioAI, getVoiceConfig, hasImageAI } from '@/lib/ai/media';

/** حالة خدمات الـ AI (بدون أي مفاتيح) — الواجهة بتختار على أساسها */
export async function GET() {
  await connection();
  const [text, voice, audio, image] = await Promise.all([getAIConfig(), getVoiceConfig(), getAudioAI(), hasImageAI()]);
  return NextResponse.json({
    configured: Boolean(text),
    voice: voice.provider === 'browser' ? 'browser' : 'server',
    audio: Boolean(audio),
    image,
  });
}
