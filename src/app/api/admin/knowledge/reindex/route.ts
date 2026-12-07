import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentEmbedModel, invalidateLibraryCache, rememberEmbedModel } from '@/lib/ai/knowledge/rag';

/** إعادة فهرسة كل المكتبة (مثلاً بعد تغيير مزود الذكاء الاصطناعي) */
export async function POST() {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'مفتاح الخدمة مش متضبط' }, { status: 500 });
  await admin.from('platform_settings').delete().eq('key', 'knowledge_embed_model');
  const model = await currentEmbedModel();
  if (!model) return NextResponse.json({ error: 'محتاج مفتاح OpenAI أو Gemini' }, { status: 400 });
  await rememberEmbedModel(model);
  await admin.from('knowledge_chunks').delete().neq('id', 0);
  // النص المستخرج بيفضل محفوظ، فبنعيد البصمات بس
  await admin.from('knowledge_docs').update({ status: 'pending', processed_chunks: 0, error: null }).neq('status', 'error').not('raw_text', 'is', null);
  invalidateLibraryCache();
  return NextResponse.json({ ok: true, model });
}
