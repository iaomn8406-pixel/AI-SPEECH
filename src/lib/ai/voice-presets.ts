/** موديلات الصوت الموصى بيها (ملف مشترك للسيرفر وصفحة الإعدادات) */
/** الموصى بيه لكل مزود (أرخص وأداء كويس للأطفال) + شرح كل موديل — بيظهر في إعدادات الصوت */
export const VOICE_RECOMMENDED: Record<'openai' | 'gemini' | 'elevenlabs', { model: string; voice: string }> = {
  openai: { model: 'gpt-4o-mini-tts', voice: 'coral' },
  gemini: { model: 'gemini-2.5-flash-preview-tts', voice: 'Aoede' },
  elevenlabs: { model: 'eleven_flash_v2_5', voice: '' },
};
export const VOICE_MODEL_NOTES: Record<string, string> = {
  'gpt-4o-mini-tts': '⭐ الموصى به: رخيص (≈ 1.5 سنت للدقيقة)، واضح، وبيلتزم باللهجة والنبرة الهادية للأطفال',
  'tts-1': 'رخيص، بس من غير تحكم في النبرة واللهجة',
  'tts-1-hd': 'جودة أعلى، ضعف سعر tts-1',
  'gemini-2.5-flash-preview-tts': '⭐ الموصى به في Gemini: طبيعي وبيفهم التوجيه',
  'gemini-3.8-flash-lite-tts': 'الأرخص في Gemini (سعره محتاج تأكيد)',
  'gemini-3.8-flash-tts': 'أحدث وأوضح، أغلى شوية',
  'gemini-2.5-pro-preview-tts': 'أعلى جودة في Gemini وأغلى',
  eleven_flash_v2_5: '⭐ الموصى به في ElevenLabs: سريع وأرخص',
  eleven_multilingual_v2: 'أعلى جودة وأغلى',
  eleven_turbo_v2_5: 'سريع',
};

