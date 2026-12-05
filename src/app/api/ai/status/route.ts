import { NextResponse, connection } from 'next/server';
import { getAIConfig, getProviderKey } from '@/lib/ai/server-config';
import { getAudioAI, getVoiceConfig, hasImageAI } from '@/lib/ai/media';

/** حالة خدمات الـ AI (بدون أي مفاتيح) — الواجهة بتختار على أساسها */
export async function GET() {
  await connection();
  const [text, voice, audio, image, gemini, openai] = await Promise.all([
    getAIConfig(),
    getVoiceConfig(),
    getAudioAI(),
    hasImageAI(),
    getProviderKey('gemini'),
    getProviderKey('openai'),
  ]);
  return NextResponse.json({
    configured: Boolean(text),
    voice: voice.provider === 'browser' ? 'browser' : 'server',
    audio: Boolean(audio),
    image,
    realtime: Boolean(gemini || openai),
  });
}
