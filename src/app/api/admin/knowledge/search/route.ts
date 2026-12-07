import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { searchKnowledge } from '@/lib/ai/knowledge/rag';

/** تجربة البحث في المكتبة: الأدمن يكتب سؤال ويشوف المقاطع اللي الـ AI هياخدها */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const { q } = await req.json().catch(() => ({}));
  try {
    const hits = await searchKnowledge(String(q || ''), 8, 0);
    return NextResponse.json({ hits });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'فشل البحث' }, { status: 502 });
  }
}
