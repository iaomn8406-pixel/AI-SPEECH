import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPlatformSettings, getProviderKey } from '@/lib/ai/server-config';
import { VOICE_CATALOG, listElevenLabsVoices } from '@/lib/ai/media';

const VOICE_PROVIDERS = ['browser', 'gemini', 'openai', 'elevenlabs'];

export async function GET(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const s = await getPlatformSettings();
  const keys = {
    gemini: Boolean(await getProviderKey('gemini')),
    openai: Boolean(await getProviderKey('openai')),
    elevenlabs: Boolean(await getProviderKey('elevenlabs')),
  };
  let elevenVoices: Array<{ id: string; label: string; preview?: string }> = [];
  const wantEleven = req.nextUrl.searchParams.get('eleven') === '1';
  if (wantEleven) {
    const k = await getProviderKey('elevenlabs');
    if (k) elevenVoices = await listElevenLabsVoices(k.apiKey).catch(() => []);
  }
  return NextResponse.json({
    settings: {
      voice_provider: s.voice_provider || 'browser',
      voice_model: s.voice_model || '',
      voice_name: s.voice_name || '',
      voice_same_as_text: s.voice_same_as_text === true,
      audio_ai_provider: s.audio_ai_provider || 'auto',
      image_provider: s.image_provider || 'auto',
      image_model: s.image_model || '',
      text_provider: s.ai_provider || 'gemini',
      realtime_provider: s.realtime_provider || 'auto',
      realtime_model_gemini: s.realtime_model_gemini || 'gemini-live-2.5-flash-preview',
      realtime_model_openai: s.realtime_model_openai || 'gpt-realtime',
      realtime_voice_gemini: s.realtime_voice_gemini || 'Kore',
      realtime_voice_openai: s.realtime_voice_openai || 'marin',
      realtime_max_minutes: Number(s.realtime_max_minutes) || 10,
    },
    keys,
    catalog: { ...VOICE_CATALOG, elevenlabs: { ...VOICE_CATALOG.elevenlabs, voices: elevenVoices } },
  });
}

export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const b = await req.json().catch(() => ({}));
  if (b.voice_provider && !VOICE_PROVIDERS.includes(b.voice_provider)) return NextResponse.json({ error: 'مزود غير صالح' }, { status: 400 });

  // مفتاح صوت منفصل (مثلاً ElevenLabs أو OpenAI مختلف عن الكتابة)
  if (typeof b.apiKey === 'string' && b.apiKey.trim() && ['gemini', 'openai', 'elevenlabs'].includes(b.voice_provider)) {
    const admin = createAdminClient();
    if (!admin) return NextResponse.json({ error: 'أضف SUPABASE_SERVICE_ROLE_KEY لحفظ المفاتيح.' }, { status: 400 });
    const { error } = await admin.from('ai_secrets').upsert({ provider: b.voice_provider, api_key: b.apiKey.trim(), updated_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const now = new Date().toISOString();
  const rows = [
    ['voice_provider', b.voice_provider],
    ['voice_model', b.voice_model],
    ['voice_name', b.voice_name],
    ['voice_same_as_text', typeof b.voice_same_as_text === 'boolean' ? b.voice_same_as_text : undefined],
    ['audio_ai_provider', ['auto', 'gemini', 'openai'].includes(b.audio_ai_provider) ? b.audio_ai_provider : undefined],
    ['image_provider', ['auto', 'gemini', 'openai', 'none'].includes(b.image_provider) ? b.image_provider : undefined],
    ['image_model', b.image_model],
    ['realtime_provider', ['auto', 'gemini', 'openai', 'off'].includes(b.realtime_provider) ? b.realtime_provider : undefined],
    ['realtime_model_gemini', b.realtime_model_gemini],
    ['realtime_model_openai', b.realtime_model_openai],
    ['realtime_voice_gemini', b.realtime_voice_gemini],
    ['realtime_voice_openai', b.realtime_voice_openai],
    ['realtime_max_minutes', Number.isFinite(Number(b.realtime_max_minutes)) ? Math.min(30, Math.max(1, Number(b.realtime_max_minutes))) : undefined],
  ]
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([key, value]) => ({ key: String(key), value: typeof value === 'string' ? value.slice(0, 120) : value, updated_at: now }));
  const { error } = await ctx.supabase.from('platform_settings').upsert(rows);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
