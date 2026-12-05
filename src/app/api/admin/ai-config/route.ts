import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAIConfig, isSafeBaseUrl } from '@/lib/ai/server-config';

const PROVIDERS = ['gemini', 'openai', 'anthropic', 'custom'] as const;
const mask = (k: string) => (k.length > 10 ? `${k.slice(0, 6)}••••••${k.slice(-4)}` : '••••');

export async function GET() {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const admin = createAdminClient();
  const stored: Record<string, { masked: string; base_url: string | null; model: string | null }> = {};
  if (admin) {
    const { data } = await admin.from('ai_secrets').select('provider, api_key, base_url, model');
    for (const r of data || []) stored[r.provider] = { masked: mask(r.api_key), base_url: r.base_url, model: r.model };
  }
  const active = await getAIConfig();
  return NextResponse.json({
    serviceRoleConfigured: Boolean(admin),
    stored,
    env: {
      gemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.length > 10),
      openai: Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.length > 10),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.length > 10),
    },
    active: active ? { provider: active.provider, model: active.model, source: active.source } : null,
  });
}

export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const body = await req.json().catch(() => ({}));
  const provider = PROVIDERS.includes(body.provider) ? (body.provider as (typeof PROVIDERS)[number]) : null;
  if (!provider) return NextResponse.json({ error: 'مزود غير صالح' }, { status: 400 });
  const model = typeof body.model === 'string' ? body.model.trim().slice(0, 120) : '';
  const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

  if (provider === 'custom' && baseUrl && !isSafeBaseUrl(baseUrl)) {
    return NextResponse.json({ error: 'رابط الـ API لازم يكون https ولعنوان عام.' }, { status: 400 });
  }

  // المزود والموديل الافتراضي (إعدادات عامة غير سرية)
  await ctx.supabase.from('platform_settings').upsert([
    { key: 'ai_provider', value: provider, updated_at: new Date().toISOString() },
    ...(model ? [{ key: 'ai_model', value: model, updated_at: new Date().toISOString() }] : []),
  ]);

  if (apiKey || body.removeKey) {
    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: 'لحفظ المفتاح من اللوحة لازم تضيف SUPABASE_SERVICE_ROLE_KEY في متغيرات البيئة. أو ضع المفتاح مباشرة في GEMINI_API_KEY.' },
        { status: 400 }
      );
    }
    if (body.removeKey) {
      await admin.from('ai_secrets').delete().eq('provider', provider);
    } else {
      const { error } = await admin.from('ai_secrets').upsert({
        provider,
        api_key: apiKey,
        base_url: provider === 'custom' ? baseUrl || null : null,
        model: model || null,
        updated_at: new Date().toISOString(),
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
