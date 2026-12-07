import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { getProviderKey } from '@/lib/ai/server-config';
import { matchesKind, type ModelKind, type ModelProvider } from '@/lib/ai/model-presets';

const PROVIDERS: ModelProvider[] = ['gemini', 'openai', 'anthropic', 'custom'];
const KINDS: ModelKind[] = ['chat', 'realtime', 'image'];

/** القايمة الحقيقية للموديلات المتاحة في حساب الأدمن عند المزود (بالمفتاح المحفوظ) */
export async function GET(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const provider = req.nextUrl.searchParams.get('provider') as ModelProvider;
  const kind = (req.nextUrl.searchParams.get('kind') || 'chat') as ModelKind;
  if (!PROVIDERS.includes(provider) || !KINDS.includes(kind)) return NextResponse.json({ error: 'مزود غير معروف' }, { status: 400 });

  const key = await getProviderKey(provider);
  if (!key) return NextResponse.json({ live: null, reason: 'no_key' });

  try {
    let ids: string[] = [];
    if (provider === 'gemini') {
      let pageToken = '';
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000${pageToken ? `&pageToken=${pageToken}` : ''}`, {
          headers: { 'x-goog-api-key': key.apiKey },
          cache: 'no-store',
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d?.error?.message || `gemini ${res.status}`);
        ids.push(...(d.models || []).map((m: { name: string }) => String(m.name).replace(/^models\//, '')));
        pageToken = d.nextPageToken || '';
        if (!pageToken) break;
      }
    } else if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
        headers: { 'x-api-key': key.apiKey, 'anthropic-version': '2023-06-01' },
        cache: 'no-store',
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d?.error?.message || `anthropic ${res.status}`);
      ids = (d.data || []).map((m: { id: string }) => m.id);
    } else {
      const base = (provider === 'custom' ? key.baseUrl : key.baseUrl || 'https://api.openai.com/v1') || '';
      if (!base) return NextResponse.json({ live: null, reason: 'no_base_url' });
      const res = await fetch(`${base.replace(/\/$/, '')}/models`, { headers: { Authorization: `Bearer ${key.apiKey}` }, cache: 'no-store' });
      const d = await res.json();
      if (!res.ok) throw new Error(d?.error?.message || `models ${res.status}`);
      ids = (d.data || []).map((m: { id: string }) => m.id);
    }
    const live = [...new Set(ids)].filter((id) => matchesKind(provider, id, kind)).sort();
    return NextResponse.json({ live });
  } catch (err) {
    return NextResponse.json({ live: null, reason: 'error', error: err instanceof Error ? err.message : 'فشل' });
  }
}
