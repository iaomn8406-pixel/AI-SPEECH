import { NextRequest, NextResponse } from 'next/server';
import { AIProviderFactory } from '@/lib/ai/providers/factory';
import { isSafeBaseUrl } from '@/lib/ai/server-config';
import { requireUser } from '@/lib/api/guard';

export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;

  const { provider, apiKey, baseUrl } = await req.json().catch(() => ({}));
  if (!provider || typeof apiKey !== 'string' || !apiKey.trim()) {
    return NextResponse.json({ success: false, message: 'المزود ومفتاح API مطلوبان' }, { status: 400 });
  }

  try {
    if (provider === 'custom') {
      const target = String(baseUrl || '').replace(/\/+$/, '');
      if (!isSafeBaseUrl(target)) {
        return NextResponse.json({ success: false, message: 'رابط الـ API لازم يكون https ولعنوان عام.' }, { status: 400 });
      }
      const res = await fetch(`${target}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, redirect: 'error' });
      return NextResponse.json(
        res.ok
          ? { success: true, message: 'تم الاتصال بالمزود المخصص بنجاح!' }
          : { success: false, message: `استجاب السيرفر برمز (${res.status})، تأكد من المفتاح والرابط.` }
      );
    }

    if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      });
      return NextResponse.json(
        res.ok ? { success: true, message: 'مفتاح Anthropic Claude صالح!' } : { success: false, message: `المفتاح مرفوض (${res.status}).` }
      );
    }

    const adapter = AIProviderFactory.getAdapter(provider);
    if (!adapter) return NextResponse.json({ success: false, message: 'المزود غير مدعوم' }, { status: 400 });
    return NextResponse.json(await adapter.testConnection(apiKey));
  } catch (err: unknown) {
    return NextResponse.json({ success: false, message: err instanceof Error ? err.message : 'خطأ غير متوقع' }, { status: 500 });
  }
}
