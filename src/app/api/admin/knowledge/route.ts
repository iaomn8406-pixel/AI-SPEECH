import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';

const MIMES = ['application/pdf', 'text/plain', 'text/markdown', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

/** إضافة مصدر لمكتبة المعرفة: نص ملصوق أو ملف اترفع على التخزين */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const b = await req.json().catch(() => ({}));
  const title = String(b.title || '').trim().slice(0, 300);
  if (!title) return NextResponse.json({ error: 'اكتب اسم المصدر' }, { status: 400 });

  if (b.type === 'text') {
    const text = String(b.text || '').trim();
    if (text.length < 50) return NextResponse.json({ error: 'النص قصير جداً' }, { status: 400 });
    if (text.length > 3_000_000) return NextResponse.json({ error: 'النص كبير جداً، قسّمه على أكتر من مصدر' }, { status: 400 });
    const { data, error } = await ctx.supabase
      .from('knowledge_docs')
      .insert({ title, source_type: 'text', raw_text: text, char_count: text.length, status: 'pending' })
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ doc: data });
  }

  const path = String(b.path || '');
  const mime = String(b.mime || '');
  if (!/^[\w\-/.]+$/.test(path) || !MIMES.includes(mime)) return NextResponse.json({ error: 'ملف غير مدعوم' }, { status: 400 });
  const { data, error } = await ctx.supabase
    .from('knowledge_docs')
    .insert({ title, source_type: 'file', file_path: path, mime, status: 'pending', extract_mode: b.mode === 'ai' ? 'ai' : 'auto' })
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ doc: data });
}
