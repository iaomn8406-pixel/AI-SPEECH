import { aiChat, getAIConfig, getPlatformSettings, getProviderKey, type AnyProvider } from './server-config';
import { pcm16ToWav } from './wav';
import { createAdminClient } from '@/lib/supabase/admin';

// ============================================================================
// الصوت (TTS) — مزود مستقل عن الكتابة، أو نفس مزود الكتابة لو الأدمن فعّل ده
// ============================================================================

export type VoiceProvider = 'browser' | 'gemini' | 'openai' | 'elevenlabs';
export { VOICE_RECOMMENDED, VOICE_MODEL_NOTES } from './voice-presets';

export const VOICE_CATALOG: Record<Exclude<VoiceProvider, 'browser'>, { models: string[]; voices: Array<{ id: string; label: string }> }> = {
  gemini: {
    models: ['gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-2.5-pro-preview-tts'],
    voices: [
      { id: 'Kore', label: 'Kore — أنثوي واثق' },
      { id: 'Aoede', label: 'Aoede — أنثوي دافئ' },
      { id: 'Leda', label: 'Leda — أنثوي شاب' },
      { id: 'Despina', label: 'Despina — أنثوي ناعم' },
      { id: 'Laomedeia', label: 'Laomedeia — أنثوي مرح' },
      { id: 'Sulafat', label: 'Sulafat — أنثوي هادئ' },
      { id: 'Achernar', label: 'Achernar — أنثوي رقيق' },
      { id: 'Zephyr', label: 'Zephyr — مشرق' },
      { id: 'Puck', label: 'Puck — ذكوري مرح' },
      { id: 'Charon', label: 'Charon — ذكوري رزين' },
      { id: 'Fenrir', label: 'Fenrir — ذكوري حماسي' },
      { id: 'Orus', label: 'Orus — ذكوري ثابت' },
    ],
  },
  openai: {
    models: ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'],
    voices: [
      { id: 'nova', label: 'Nova — أنثوي ودود' },
      { id: 'shimmer', label: 'Shimmer — أنثوي ناعم' },
      { id: 'coral', label: 'Coral — أنثوي دافئ' },
      { id: 'sage', label: 'Sage — هادئ' },
      { id: 'alloy', label: 'Alloy — محايد' },
      { id: 'ash', label: 'Ash — ذكوري' },
      { id: 'echo', label: 'Echo — ذكوري' },
      { id: 'onyx', label: 'Onyx — ذكوري عميق' },
      { id: 'fable', label: 'Fable — حكائي' },
    ],
  },
  elevenlabs: {
    models: ['eleven_flash_v2_5', 'eleven_multilingual_v2', 'eleven_turbo_v2_5'],
    voices: [], // بتتجاب من حساب ElevenLabs نفسه
  },
};

/** توجيه النطق: هادي وبطيء وواضح لطفل صغير، وبنفس لهجة الكلام */
const KID_VOICE_DIRECTION =
  'اتكلمي بصوت أخصائية تخاطب دافية ومبتسمة بتكلم طفل عنده من 3 لـ 7 سنين: بطء خفيف، نطق كل حرف بوضوح، وقفات قصيرة بين الجمل، ونبرة مشجعة. اتكلمي بنفس لهجة الكلام المكتوب بالظبط (لو مصري يبقى مصري صريح، لو خليجي خليجي، لو إنجليزي إنجليزي أمريكي بسيط).';

export interface VoiceConfig {
  provider: VoiceProvider;
  model: string;
  voice: string;
  apiKey?: string;
}

const TEXT_PROVIDERS_WITH_TTS = ['gemini', 'openai'];

export async function getVoiceConfig(): Promise<VoiceConfig> {
  const s = await getPlatformSettings();
  let provider = (s.voice_provider as VoiceProvider) || 'browser';
  if (s.voice_same_as_text === true) {
    const textProvider = String(s.ai_provider || 'gemini');
    provider = TEXT_PROVIDERS_WITH_TTS.includes(textProvider) ? (textProvider as VoiceProvider) : 'browser';
  }
  if (provider === 'browser') return { provider, model: '', voice: '' };
  const key = await getProviderKey(provider as AnyProvider);
  if (!key) return { provider: 'browser', model: '', voice: '' };
  const catalog = VOICE_CATALOG[provider];
  return {
    provider,
    model: String(s.voice_model || '') || catalog.models[0],
    voice: String(s.voice_name || '') || catalog.voices[0]?.id || '',
    apiKey: key.apiKey,
  };
}

/** يحوّل نص لصوت. بيرجع null لو المزود "صوت المتصفح" */
export async function synthesizeSpeech(text: string, cfg: VoiceConfig): Promise<{ audio: Buffer; mime: string } | null> {
  if (cfg.provider === 'browser' || !cfg.apiKey) return null;
  const input = text.slice(0, 1500);

  if (cfg.provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        voice: cfg.voice || 'nova',
        input,
        response_format: 'mp3',
        ...(cfg.model.includes('gpt-4o')
          ? { instructions: KID_VOICE_DIRECTION }
          : { speed: 0.92 }),
      }),
    });
    if (!res.ok) throw new Error(`OpenAI TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { audio: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
  }

  if (cfg.provider === 'gemini') {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${KID_VOICE_DIRECTION}
اقرئي الكلام ده بالظبط من غير ما تزوّدي حاجة:
${input}` }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voice || 'Kore' } } },
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Gemini TTS: ${data?.error?.message || res.status}`);
    const b64 = data?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: { data: string } }) => p.inlineData)?.inlineData?.data;
    if (!b64) throw new Error('Gemini TTS returned no audio');
    return { audio: pcm16ToWav(Buffer.from(b64, 'base64'), 24000), mime: 'audio/wav' };
  }

  // ElevenLabs
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.voice)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'xi-api-key': cfg.apiKey },
    body: JSON.stringify({ text: input, model_id: cfg.model, voice_settings: { stability: 0.6, similarity_boost: 0.8, style: 0.25, speed: 0.92 } }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return { audio: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
}

export async function listElevenLabsVoices(apiKey: string): Promise<Array<{ id: string; label: string; preview?: string }>> {
  const res = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': apiKey } });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}`);
  const data = await res.json();
  return (data.voices || []).map((v: { voice_id: string; name: string; labels?: Record<string, string>; preview_url?: string }) => ({
    id: v.voice_id,
    label: `${v.name}${v.labels?.gender ? ` — ${v.labels.gender}` : ''}${v.labels?.accent ? ` (${v.labels.accent})` : ''}`,
    preview: v.preview_url,
  }));
}

// ============================================================================
// سماع الطفل: تفريغ الكلام + الحكم على النطق من الصوت نفسه
// ============================================================================

export async function getAudioAI(): Promise<{ provider: 'gemini' | 'openai'; apiKey: string; model: string } | null> {
  const s = await getPlatformSettings();
  const pref = String(s.audio_ai_provider || 'auto');
  const order: Array<'gemini' | 'openai'> =
    pref === 'openai' ? ['openai', 'gemini'] : pref === 'gemini' ? ['gemini', 'openai'] : s.ai_provider === 'openai' ? ['openai', 'gemini'] : ['gemini', 'openai'];
  for (const p of order) {
    const key = await getProviderKey(p);
    if (key) return { provider: p, apiKey: key.apiKey, model: p === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini-transcribe' };
  }
  return null;
}

export async function transcribeAudio(wav: Buffer): Promise<string> {
  const ai = await getAudioAI();
  if (!ai) throw new Error('no_audio_ai');
  if (ai.provider === 'openai') {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'speech.wav');
    form.append('model', ai.model);
    form.append('language', 'ar');
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ai.apiKey}` },
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `transcribe ${res.status}`);
    return String(data.text || '').trim();
  }
  const out = await geminiAudio(ai.apiKey, ai.model, wav, 'فرّغ الكلام المنطوق في هذا التسجيل حرفياً كما قيل (بنفس اللهجة ونفس الأخطاء). لو مفيش كلام واضح اكتب فقط: [صمت]. اكتب النص فقط بدون أي شرح.');
  return out.replace('[صمت]', '').trim();
}

export interface PronunciationVerdict {
  heard: string;
  spoke: boolean;
  correct: boolean;
  score: number;
  issue: string;
  feedback: string;
}

/** الحكم على نطق الطفل من الصوت نفسه (مش من النص بس) */
export async function judgePronunciation(wav: Buffer, target: string, childName: string): Promise<PronunciationVerdict> {
  const ai = await getAudioAI();
  if (!ai) throw new Error('no_audio_ai');
  const rubric = `أنت أخصائية تخاطب خبيرة تقيّم نطق طفل عربي اسمه ${childName}.
المطلوب من الطفل نطق: «${target}».
اسمع التسجيل بدقة وقيّم: هل نطق المطلوب فعلاً؟ هل مخارج الحروف صحيحة (انتبه للإبدال مثل ر→ل/غ/ي، س→ث، ك→ت، ق→أ)؟
كن صارماً وعادلاً: لو الصوت صمت أو ضوضاء أو كلام مختلف تماماً فهو غير صحيح. اللهجة المصرية أو الخليجية مقبولة طالما الحرف المستهدف سليم.
أرجع JSON فقط:
{"heard": "ما قاله الطفل حرفياً", "spoke": true/false, "correct": true/false, "score": 0-100, "issue": "وصف قصير للخطأ أو فاضي", "feedback": "جملة تشجيعية قصيرة باللهجة المصرية موجهة للطفل، تذكر التصحيح لو في خطأ"}`;

  if (ai.provider === 'gemini') {
    const raw = await geminiAudio(ai.apiKey, ai.model, wav, rubric, true);
    return parseVerdict(raw);
  }
  // OpenAI: نفرّغ بالحرف ثم يحكم موديل الكتابة
  const heard = await transcribeAudio(wav);
  if (!heard) return { heard: '', spoke: false, correct: false, score: 0, issue: 'لم يُسمع كلام', feedback: 'مسمعتش صوتك يا بطل، قرّب من المايك وقول تاني بصوت عالي.' };
  const cfg = await getAIConfig();
  if (!cfg) throw new Error('no_text_ai');
  const out = await aiChat(cfg, [{ role: 'user', content: `${rubric}\n\nتفريغ ما قاله الطفل (قد يكون مصحَّحاً آلياً): «${heard}»` }], { temperature: 0.1, maxTokens: 300, json: true, knowledge: 'child' });
  const v = parseVerdict(out.content);
  return { ...v, heard: v.heard || heard, spoke: true };
}

async function geminiAudio(apiKey: string, model: string, wav: Buffer, prompt: string, json = false): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } }, { text: prompt }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 400, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Gemini audio ${res.status}`);
  return data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
}

function parseVerdict(raw: string): PronunciationVerdict {
  try {
    const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    const score = Math.max(0, Math.min(100, Number(j.score) || 0));
    return {
      heard: String(j.heard || ''),
      spoke: j.spoke !== false && String(j.heard || '').trim().length > 0,
      correct: Boolean(j.correct) && score >= 60,
      score,
      issue: String(j.issue || ''),
      feedback: String(j.feedback || ''),
    };
  } catch {
    return { heard: '', spoke: false, correct: false, score: 0, issue: 'تعذر التحليل', feedback: 'مسمعتكش كويس يا بطل، جرب تاني.' };
  }
}

// ============================================================================
// الصور التوضيحية
// ============================================================================

export async function generateImage(prompt: string, ownerId: string): Promise<string> {
  const s = await getPlatformSettings();
  const pref = String(s.image_provider || 'auto');
  if (pref === 'none') throw new Error('image_disabled');
  const order: Array<'gemini' | 'openai'> = pref === 'openai' ? ['openai'] : pref === 'gemini' ? ['gemini'] : s.ai_provider === 'openai' ? ['openai', 'gemini'] : ['gemini', 'openai'];

  const fullPrompt = `${prompt}. Style: bright, friendly, high-quality children's educational illustration, soft 3D Pixar-like look, clean simple background, no text, no letters, no watermark, child-safe.`;
  let png: Buffer | null = null;
  let lastErr = '';
  for (const p of order) {
    const key = await getProviderKey(p);
    if (!key) continue;
    try {
      if (p === 'gemini') {
        const custom = String(s.image_model || '');
        // موديل الصور المحفوظ ممكن يكون لمزود تاني (في الوضع التلقائي) فبنستخدمه بس لو يخص Gemini
        const model = /^(gemini|imagen)/.test(custom) ? custom : 'gemini-2.5-flash-image';
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.apiKey },
          body: JSON.stringify({ contents: [{ parts: [{ text: fullPrompt }] }], generationConfig: { responseModalities: ['IMAGE'] } }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || `Gemini image ${res.status}`);
        const b64 = data?.candidates?.[0]?.content?.parts?.find((x: { inlineData?: { data: string } }) => x.inlineData)?.inlineData?.data;
        if (b64) png = Buffer.from(b64, 'base64');
      } else {
        const custom = String(s.image_model || '');
        const model = /^(gpt-image|dall-e)/.test(custom) ? custom : 'gpt-image-2';
        const res = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.apiKey}` },
          body: JSON.stringify({ model, prompt: fullPrompt, size: '1024x1024', n: 1 }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || `OpenAI image ${res.status}`);
        const b64 = data?.data?.[0]?.b64_json;
        if (b64) png = Buffer.from(b64, 'base64');
        else if (data?.data?.[0]?.url) return data.data[0].url;
      }
      if (png) break;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  if (!png) throw new Error(lastErr || 'no_image_ai');

  const admin = createAdminClient();
  if (admin) {
    const path = `${ownerId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
    const { error } = await admin.storage.from('media').upload(path, png, { contentType: 'image/png' });
    if (!error) return admin.storage.from('media').getPublicUrl(path).data.publicUrl;
  }
  return `data:image/png;base64,${png.toString('base64')}`;
}

export async function hasImageAI(): Promise<boolean> {
  const s = await getPlatformSettings();
  if (s.image_provider === 'none') return false;
  return Boolean((await getProviderKey('gemini')) || (await getProviderKey('openai')));
}
