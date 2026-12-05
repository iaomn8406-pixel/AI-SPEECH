import { NextRequest, NextResponse } from 'next/server';
import { dailyCap, logUsage, requireUser } from '@/lib/api/guard';
import { generateImage } from '@/lib/ai/media';

export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const { prompt } = await req.json().catch(() => ({}));
  if (typeof prompt !== 'string' || prompt.trim().length < 3) return NextResponse.json({ error: 'وصف الصورة مطلوب' }, { status: 400 });
  const capped = await dailyCap(ctx, 'ai_image', 40);
  if (capped) return capped;
  try {
    const url = await generateImage(prompt.trim().slice(0, 600), ctx.user.id);
    await logUsage(ctx, 'ai_image');
    return NextResponse.json({ url });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    console.error('image error:', msg);
    return NextResponse.json({ error: msg === 'no_image_ai' || msg === 'image_disabled' ? 'no_image_ai' : 'تعذر إنشاء الصورة' }, { status: 502 });
  }
}
