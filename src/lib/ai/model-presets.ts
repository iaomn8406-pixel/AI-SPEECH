/**
 * الموديلات المرشحة لكل مزود ولكل استخدام (أسعارها من صفحات الأسعار الرسمية 2026-12-06).
 * القايمة الكاملة الحقيقية بتيجي من حساب الأدمن نفسه عن طريق /api/admin/ai-models.
 */
export type ModelProvider = 'gemini' | 'openai' | 'anthropic' | 'custom';
export type ModelKind = 'chat' | 'realtime' | 'image';

export interface ModelPreset {
  id: string;
  note: string;
}

export const MODEL_PRESETS: Record<ModelProvider, Partial<Record<ModelKind, ModelPreset[]>>> = {
  gemini: {
    chat: [
      { id: 'gemini-3.8-flash', note: '⭐ الأفضل توازن (سرعة وجودة وسعر)' },
      { id: 'gemini-3.5-flash-lite', note: 'الأرخص، كويس للشات البسيط' },
      { id: 'gemini-4-hydrogen', note: 'أقوى، وأغلى' },
      { id: 'gemini-4-neon', note: 'الأقوى للمهام الصعبة' },
    ],
    realtime: [{ id: 'gemini-4-live', note: '⭐ المكالمة الصوتية اللحظية، حوالي 2 سنت للدقيقة' }],
    image: [
      { id: 'gemini-nano-banana-2.1', note: '⭐ الأرخص وجودة حلوة لرسوم الأطفال' },
      { id: 'gemini-3.1-flash-image', note: 'جودة أعلى، أغلى' },
      { id: 'gemini-2.5-flash-image', note: 'قديم، هيتقفل مارس 2027' },
    ],
  },
  openai: {
    chat: [
      { id: 'gpt-5-mini', note: '⭐ رخيص جداً وممتاز في بناء الجلسات والكتب' },
      { id: 'gpt-6-luna', note: 'الأرخص، للشات اليومي البسيط' },
      { id: 'gpt-4o-mini', note: 'رخيص ومجرّب' },
      { id: 'gpt-5.4-mini', note: 'أقوى شوية' },
      { id: 'gpt-6.1-terra', note: 'قوي ومتوسط السعر' },
    ],
    realtime: [
      { id: 'gpt-realtime-mini', note: '⭐ الأرخص للمكالمة اللحظية' },
      { id: 'gpt-realtime-2.1', note: 'أعلى جودة، أغلى 3 مرات' },
    ],
    image: [{ id: 'gpt-image-2', note: '⭐ موديل الصور الحالي' }],
  },
  anthropic: {
    chat: [
      { id: 'claude-haiku-5-5', note: '⭐ الأسرع والأرخص من Claude' },
      { id: 'claude-sonnet-5-5', note: 'توازن قوي' },
      { id: 'claude-opus-5-5', note: 'الأقوى، والأغلى' },
    ],
  },
  custom: {
    chat: [
      { id: 'deepseek-chat', note: 'DeepSeek' },
      { id: 'llama-3.3-70b-versatile', note: 'Groq' },
      { id: 'meta-llama/llama-3.3-70b-instruct', note: 'OpenRouter' },
    ],
  },
};

/** فلترة قايمة الموديلات اللي جاية من حساب المزود حسب الاستخدام */
export function matchesKind(provider: ModelProvider, id: string, kind: ModelKind): boolean {
  const m = id.toLowerCase();
  const special = /(embed|tts|transcri|whisper|moderation|audio|search|computer|davinci|babbage|dall-e|aqa|veo|imagen|robotics|learnlm)/;
  if (kind === 'image') return /image/.test(m) && !/embed/.test(m);
  if (kind === 'realtime') return provider === 'gemini' ? /live|native-audio/.test(m) : /realtime/.test(m);
  // chat
  if (/image|live|realtime|native-audio/.test(m) || special.test(m)) return false;
  if (provider === 'openai') return /^(gpt|o\d|chatgpt)/.test(m);
  if (provider === 'gemini') return /^gemini/.test(m);
  return true;
}
