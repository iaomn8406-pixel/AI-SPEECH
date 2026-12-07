/**
 * أسعار مزودي الذكاء الاصطناعي (دولار) — اتراجعت من صفحات الأسعار الرسمية يوم 2026-12-06.
 * verified = اتقرت حرفياً من الصفحة الرسمية، false = من ملخص الصفحة ومحتاجة تأكيد.
 * الأسعار بتتغير: راجع الروابط في SOURCES قبل أي قرار كبير.
 */
export const PRICES_CHECKED_AT = '2026-12-06';

export const SOURCES = [
  { label: 'OpenAI — صفحة الأسعار الرسمية', url: 'https://developers.openai.com/api/docs/pricing' },
  { label: 'Google Gemini — صفحة الأسعار الرسمية', url: 'https://ai.google.dev/gemini-api/docs/pricing' },
];

export type UseCase = 'chat' | 'realtime' | 'transcribe' | 'tts' | 'image';

export interface PriceRow {
  provider: 'OpenAI' | 'Gemini';
  model: string;
  use: UseCase;
  /** وصف السعر زي ما هو مكتوب */
  price: string;
  /** للحاسبة: تكلفة الوحدة بالدولار (دقيقة / صورة / مليون توكن) */
  input?: number;
  output?: number;
  perMinute?: number;
  perImage?: number;
  verified: boolean;
  note?: string;
}

export const USE_LABELS: Record<UseCase, string> = {
  chat: 'الشات والكتابة (المستشار، بناء الجلسات والكتب)',
  realtime: 'المكالمة الصوتية اللحظية مع سارة',
  transcribe: 'تحويل صوت الطفل لنص',
  tts: 'نطق الكلام (صوت سارة في الجلسات والكتب)',
  image: 'رسم الصور',
};

export const PRICES: PriceRow[] = [
  // ---------------- الشات والكتابة (لكل مليون توكن: دخل / خرج)
  { provider: 'OpenAI', model: 'gpt-6-luna', use: 'chat', price: '$0.10 دخل / $0.50 خرج', input: 0.1, output: 0.5, verified: true, note: 'أرخص موديل في OpenAI' },
  { provider: 'OpenAI', model: 'gpt-4o-mini', use: 'chat', price: '$0.15 / $0.60', input: 0.15, output: 0.6, verified: true },
  { provider: 'OpenAI', model: 'gpt-5-mini', use: 'chat', price: '$0.25 / $2.00', input: 0.25, output: 2, verified: true, note: 'ممتاز في الـ JSON الطويل (الجلسات والكتب)' },
  { provider: 'OpenAI', model: 'gpt-5.4-mini', use: 'chat', price: '$0.75 / $4.50', input: 0.75, output: 4.5, verified: true },
  { provider: 'OpenAI', model: 'gpt-6.1-terra', use: 'chat', price: '$1.00 / $5.00', input: 1, output: 5, verified: true },
  { provider: 'Gemini', model: 'gemini-3.5-flash-lite', use: 'chat', price: '$0.30 / $2.50', input: 0.3, output: 2.5, verified: true },
  { provider: 'Gemini', model: 'gemini-3.8-flash', use: 'chat', price: '$0.75 / $3.75 لحد 31 ديسمبر، بعدها $1.50 / $7.50', input: 1.5, output: 7.5, verified: true, note: 'السعر هنا بعد 1 يناير 2027. لحد 31 ديسمبر 2026 بنصه: $0.75 للسؤال و$3.75 للرد' },
  { provider: 'Gemini', model: 'gemini-4-hydrogen', use: 'chat', price: '$1.50 / $7.50', input: 1.5, output: 7.5, verified: true },

  // ---------------- المكالمة اللحظية
  { provider: 'Gemini', model: 'gemini-4-live', use: 'realtime', price: 'صوت داخل $0.005/دقيقة + صوت خارج $0.018/دقيقة', perMinute: 0.023, verified: true, note: 'الكاميرا: $0.002/دقيقة زيادة' },
  { provider: 'OpenAI', model: 'gpt-realtime-mini', use: 'realtime', price: 'صوت $10 دخل / $20 خرج لكل مليون توكن', perMinute: 0.03, verified: true, note: 'تقريباً $0.02–0.04 للدقيقة وبتزيد كل ما المكالمة تطول' },
  { provider: 'OpenAI', model: 'gpt-realtime-2.1', use: 'realtime', price: 'صوت $32 دخل / $64 خرج لكل مليون توكن', perMinute: 0.1, verified: true, note: 'تقريباً $0.07–0.15 للدقيقة' },

  // ---------------- تحويل الصوت لنص
  { provider: 'OpenAI', model: 'gpt-4o-mini-transcribe', use: 'transcribe', price: '$0.003 للدقيقة', perMinute: 0.003, verified: true },
  { provider: 'OpenAI', model: 'gpt-4o-transcribe', use: 'transcribe', price: '$0.006 للدقيقة', perMinute: 0.006, verified: true },
  { provider: 'Gemini', model: 'gemini-3.5-transcribe-live', use: 'transcribe', price: '$0.005 للدقيقة + النص الخارج', perMinute: 0.009, verified: true },

  // ---------------- نطق الكلام
  { provider: 'OpenAI', model: 'gpt-4o-mini-tts', use: 'tts', price: '$12 لكل مليون توكن صوت (≈ $0.015 للدقيقة)', perMinute: 0.015, verified: true },
  { provider: 'OpenAI', model: 'tts-1', use: 'tts', price: '$15 لكل مليون حرف', perMinute: 0.015, verified: true },
  { provider: 'Gemini', model: 'gemini-3.8-flash-lite-tts', use: 'tts', price: '$6 لكل مليون توكن صوت (بعد يناير $12)', perMinute: 0.01, verified: false },

  // ---------------- الصور (للصورة الواحدة 1K)
  { provider: 'Gemini', model: 'gemini-nano-banana-2.1', use: 'image', price: '$0.034 للصورة', perImage: 0.034, verified: false },
  { provider: 'Gemini', model: 'gemini-2.5-flash-image', use: 'image', price: '$0.039 للصورة', perImage: 0.039, verified: false, note: 'هيتقفل 15 مارس 2027' },
  { provider: 'Gemini', model: 'gemini-3.1-flash-image', use: 'image', price: '$0.067 للصورة', perImage: 0.067, verified: false },
  { provider: 'OpenAI', model: 'gpt-image-2', use: 'image', price: '$30 لكل مليون توكن صورة (≈ $0.04–0.17 للصورة حسب الجودة)', perImage: 0.06, verified: true },
];

/** الترشيح: أرخص اختيار كويس لكل استخدام في المنصة */
export const RECOMMENDED: Record<UseCase, { model: string; provider: 'OpenAI' | 'Gemini'; why: string }> = {
  chat: { provider: 'OpenAI', model: 'gpt-5-mini', why: 'رخيص جداً وبيكتب JSON طويل مضبوط للجلسات والكتب. للشات اليومي البسيط gpt-6-luna أرخص 5 مرات.' },
  realtime: { provider: 'Gemini', model: 'gemini-4-live', why: 'أرخص مكالمة صوتية (حوالي 2 سنت للدقيقة) وبيفهم العامية كويس، والكاميرا عليه رخيصة.' },
  transcribe: { provider: 'OpenAI', model: 'gpt-4o-mini-transcribe', why: 'أرخص وأدق تحويل صوت لنص للعربي: 0.3 سنت للدقيقة.' },
  tts: { provider: 'OpenAI', model: 'gpt-4o-mini-tts', why: 'صوت طبيعي وسعره متأكد منه. Gemini Lite TTS ممكن يبقى أرخص بس سعره محتاج تأكيد.' },
  image: { provider: 'Gemini', model: 'gemini-nano-banana-2.1', why: 'أرخص صورة كويسة (حوالي 3.4 سنت) ومناسبة لرسوم الأطفال.' },
};
