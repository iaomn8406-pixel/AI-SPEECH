import { createAdminClient } from '@/lib/supabase/admin';
import { clinicalKnowledge, type KnowledgeKind } from '@/lib/ai/knowledge';
import type { AuthedContext } from '@/lib/api/guard';

export type AIProviderType = 'gemini' | 'openai' | 'anthropic' | 'custom';

export interface ResolvedAIConfig {
  provider: AIProviderType;
  apiKey: string;
  model: string;
  baseUrl?: string;
  source: 'dashboard' | 'env';
}

const DEFAULT_MODELS: Record<AIProviderType, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-haiku-5-5',
  custom: 'deepseek-chat',
};

function validKey(k?: string | null): k is string {
  return Boolean(k && k.trim().length > 10 && !k.includes('...') && !k.includes('your-'));
}

export type AnyProvider = AIProviderType | 'elevenlabs';

const ENV_KEYS: Record<AnyProvider, string | undefined> = {
  gemini: process.env.GEMINI_API_KEY,
  openai: process.env.OPENAI_API_KEY,
  anthropic: process.env.ANTHROPIC_API_KEY,
  custom: undefined,
  elevenlabs: process.env.ELEVENLABS_API_KEY,
};

/** كل إعدادات المنصة العامة (غير السرية) */
export async function getPlatformSettings(): Promise<Record<string, unknown>> {
  const admin = createAdminClient();
  if (!admin) return {};
  const { data } = await admin.from('platform_settings').select('key, value');
  return Object.fromEntries((data || []).map((r) => [r.key, r.value]));
}

/** مفتاح مزود معيّن: من لوحة التحكم أولاً ثم من متغيرات البيئة */
export async function getProviderKey(provider: AnyProvider): Promise<{ apiKey: string; baseUrl?: string; model?: string } | null> {
  const admin = createAdminClient();
  if (admin) {
    const { data } = await admin.from('ai_secrets').select('api_key, base_url, model').eq('provider', provider).maybeSingle();
    if (data && validKey(data.api_key)) return { apiKey: data.api_key, baseUrl: data.base_url || undefined, model: data.model || undefined };
  }
  const env = ENV_KEYS[provider];
  return validKey(env) ? { apiKey: env } : null;
}

/**
 * مصدر مفتاح الـ AI (بالترتيب):
 * 1) المفتاح اللي الأدمن حفظه من لوحة التحكم (جدول ai_secrets — محتاج SUPABASE_SERVICE_ROLE_KEY)
 * 2) متغيرات البيئة GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY
 */
export async function getAIConfig(): Promise<ResolvedAIConfig | null> {
  const admin = createAdminClient();
  let preferred: AIProviderType = 'gemini';
  let preferredModel = '';

  if (admin) {
    const { data: settings } = await admin
      .from('platform_settings')
      .select('key, value')
      .in('key', ['ai_provider', 'ai_model']);
    for (const s of settings || []) {
      if (s.key === 'ai_provider' && typeof s.value === 'string') preferred = s.value as AIProviderType;
      if (s.key === 'ai_model' && typeof s.value === 'string') preferredModel = s.value;
    }
    const { data: secret } = await admin
      .from('ai_secrets')
      .select('provider, api_key, base_url, model')
      .eq('provider', preferred)
      .maybeSingle();
    if (secret && validKey(secret.api_key)) {
      return {
        provider: preferred,
        apiKey: secret.api_key,
        model: secret.model || preferredModel || DEFAULT_MODELS[preferred],
        baseUrl: secret.base_url || undefined,
        source: 'dashboard',
      };
    }
  }

  const envOrder: Array<[AIProviderType, string | undefined]> = [
    ['gemini', process.env.GEMINI_API_KEY],
    ['openai', process.env.OPENAI_API_KEY],
    ['anthropic', process.env.ANTHROPIC_API_KEY],
  ];
  // جرّب المزود المفضل أولاً
  envOrder.sort((a, b) => (a[0] === preferred ? -1 : b[0] === preferred ? 1 : 0));
  for (const [provider, key] of envOrder) {
    if (validKey(key)) {
      return {
        provider,
        apiKey: key,
        model: provider === preferred && preferredModel ? preferredModel : DEFAULT_MODELS[provider],
        source: 'env',
      };
    }
  }
  return null;
}

/** تعليمات الأدمن الإضافية (بتتخزن دقيقة عشان مانضربش القاعدة مع كل رسالة) */
let customCache: { at: number; text: string } | null = null;
export async function getCustomInstructions(): Promise<string> {
  if (customCache && Date.now() - customCache.at < 60_000) return customCache.text;
  const s = await getPlatformSettings().catch(() => ({}) as Record<string, unknown>);
  const text = typeof s.ai_custom_instructions === 'string' ? s.ai_custom_instructions.slice(0, 8000) : '';
  customCache = { at: Date.now(), text };
  return text;
}

/** بيضيف المرجعية العلمية + تعليمات الأدمن لتعليمات النظام (لأي مزود) */
export async function withKnowledge(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  kind: KnowledgeKind,
  ctx?: AuthedContext
) {
  let addition = clinicalKnowledge(kind, await getCustomInstructions());
  // مين اللي بيكلمه: اسمه ودوره وأطفاله ونتيجة تحديد المستوى (بصلاحياته هو بس)
  if (ctx) {
    const { userContextBlock } = await import('@/lib/ai/user-context');
    addition += await userContextBlock(ctx);
  }
  // مكتبة المعرفة: بندوّر بآخر رسالة من المستخدم (السؤال الحالي)
  if (kind !== 'none') {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    const { knowledgeContext } = await import('@/lib/ai/knowledge/rag');
    addition += await knowledgeContext(lastUser);
  }
  if (!addition) return messages;
  const i = messages.findIndex((m) => m.role === 'system');
  if (i === -1) return [{ role: 'system' as const, content: addition.trim() }, ...messages];
  return messages.map((m, j) => (j === i ? { ...m, content: m.content + addition } : m));
}

/** استدعاء موحد للشات مع أي مزود — بيضيف المعرفة السريرية تلقائياً (knowledge: 'none' لإلغائها) */
export async function aiChat(
  cfg: ResolvedAIConfig,
  rawMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  opts: { temperature?: number; maxTokens?: number; json?: boolean; knowledge?: KnowledgeKind; ctx?: AuthedContext } = {}
): Promise<{ content: string; tokens: number }> {
  const messages = await withKnowledge(rawMessages, opts.knowledge ?? 'core', opts.ctx);
  const temperature = opts.temperature ?? 0.7;
  const maxTokens = opts.maxTokens ?? 1200;

  if (cfg.provider === 'gemini') {
    const system = messages.find((m) => m.role === 'system')?.content;
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
        body: JSON.stringify({
          contents,
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
            ...(opts.json ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Gemini error ${res.status}`);
    return {
      content: data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '',
      tokens: data?.usageMetadata?.totalTokenCount || 0,
    };
  }

  if (cfg.provider === 'anthropic') {
    const system = messages.find((m) => m.role === 'system')?.content;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        temperature,
        ...(system ? { system } : {}),
        messages: messages.filter((m) => m.role !== 'system'),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Anthropic error ${res.status}`);
    return {
      content: (data?.content || []).map((b: { text?: string }) => b.text || '').join(''),
      tokens: (data?.usage?.input_tokens || 0) + (data?.usage?.output_tokens || 0),
    };
  }

  // openai + أي مزود متوافق مع OpenAI (DeepSeek, Groq, OpenRouter...)
  const base = (cfg.provider === 'custom' && cfg.baseUrl ? cfg.baseUrl : 'https://api.openai.com/v1').replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `AI error ${res.status}`);
  return { content: data?.choices?.[0]?.message?.content || '', tokens: data?.usage?.total_tokens || 0 };
}

/** يمنع SSRF: نسمح بروابط https عامة بس (أو localhost في التطوير) */
export function isSafeBaseUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (process.env.NODE_ENV !== 'production' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
    if (u.protocol !== 'https:') return false;
    const h = u.hostname;
    if (/^(10|127|169\.254|192\.168)\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === 'metadata.google.internal') return false;
    return true;
  } catch {
    return false;
  }
}
