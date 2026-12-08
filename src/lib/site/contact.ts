/**
 * التواصل والسوشيال ميديا: الأدمن بيحط اللينكات والأرقام من «صفحات الموقع».
 * أي خانة فاضية = الأيقونة بتاعتها مابتظهرش.
 */
export type SocialKey = 'facebook' | 'instagram' | 'tiktok' | 'youtube' | 'x' | 'linkedin' | 'snapchat' | 'telegram' | 'website';

export interface ContactSettings {
  socials: Partial<Record<SocialKey, string>>;
  /** رقم واتساب للتواصل (مش بتاع الإيصالات) */
  whatsapp: string;
  /** رسالة الترحيب في بوب أب واتساب */
  whatsapp_greeting: string;
  /** رسايل جاهزة العميل يختار منها */
  whatsapp_messages: string[];
  /** رقم للاتصال */
  phone: string;
  /** زرار «كلّم سارة» (مكالمة صوتية مع المستشار الذكي) */
  ai_call: boolean;
  /** زرار «فيديو كول مع سارة» */
  ai_video: boolean;
}

export const DEFAULT_WA_MESSAGES = [
  'عايز أعرف المنصة بتساعد طفلي إزاي؟',
  'إيه الفرق بين الباقات؟',
  'حوّلت الاشتراك وعايز أفعّله',
  'عندي مشكلة في الموقع',
];
export const DEFAULT_WA_GREETING = 'أهلاً بيك 👋 إزاي نقدر نساعدك؟ اختار رسالة أو اكتب سؤالك وهنرد عليك على واتساب.';

export const DEFAULT_CONTACT: ContactSettings = {
  socials: {},
  whatsapp: '',
  whatsapp_greeting: '',
  whatsapp_messages: [],
  phone: '',
  ai_call: false,
  ai_video: false,
};

export const SOCIALS: Array<{ key: SocialKey; label: string; placeholder: string; color: string }> = [
  { key: 'facebook', label: 'فيسبوك', placeholder: 'https://facebook.com/...', color: '#1877F2' },
  { key: 'instagram', label: 'إنستجرام', placeholder: 'https://instagram.com/...', color: '#E4405F' },
  { key: 'tiktok', label: 'تيك توك', placeholder: 'https://tiktok.com/@...', color: '#000000' },
  { key: 'youtube', label: 'يوتيوب', placeholder: 'https://youtube.com/@...', color: '#FF0000' },
  { key: 'x', label: 'X (تويتر)', placeholder: 'https://x.com/...', color: '#000000' },
  { key: 'linkedin', label: 'لينكدإن', placeholder: 'https://linkedin.com/company/...', color: '#0A66C2' },
  { key: 'snapchat', label: 'سناب شات', placeholder: 'https://snapchat.com/add/...', color: '#FFFC00' },
  { key: 'telegram', label: 'تليجرام', placeholder: 'https://t.me/...', color: '#26A5E4' },
  { key: 'website', label: 'موقع تاني', placeholder: 'https://...', color: '#12968A' },
];

/** بس روابط https (مايتحطش javascript: أو أي حاجة غريبة) */
export function safeUrl(v: string | undefined): string | null {
  const s = (v || '').trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/** رقم للاتصال: أرقام و + بس */
export function telHref(raw: string): string | null {
  const d = (raw || '').replace(/[^\d+]/g, '');
  return d.replace(/\D/g, '').length >= 6 ? `tel:${d}` : null;
}

export function normalizeContact(v: unknown): ContactSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<ContactSettings>;
  return {
    socials: o.socials && typeof o.socials === 'object' ? o.socials : {},
    whatsapp: typeof o.whatsapp === 'string' ? o.whatsapp : '',
    whatsapp_greeting: typeof o.whatsapp_greeting === 'string' ? o.whatsapp_greeting : '',
    whatsapp_messages: Array.isArray(o.whatsapp_messages) ? o.whatsapp_messages.filter((m) => typeof m === 'string' && m.trim()) : [],
    phone: typeof o.phone === 'string' ? o.phone : '',
    ai_call: o.ai_call === true,
    ai_video: o.ai_video === true,
  };
}
