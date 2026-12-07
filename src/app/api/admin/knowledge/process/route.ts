import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { getProviderKey } from '@/lib/ai/server-config';
import { chunkText, currentEmbedModel, embedTexts, invalidateLibraryCache, rememberEmbedModel, toVector } from '@/lib/ai/knowledge/rag';

export const maxDuration = 300;

const EMBED_PER_CALL = 300;
const OCR_PAGES_PER_CALL = 12;
const OCR_MAX_BYTES = 18 * 1024 * 1024;
const OCR_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash'];

type Doc = {
  id: string;
  title: string;
  source_type: 'file' | 'text';
  file_path: string | null;
  mime: string | null;
  status: string;
  raw_text: string | null;
  extract_mode: 'auto' | 'ai';
  page_count: number;
  next_page: number;
  processed_chunks: number;
};

async function pdfInfo(buf: Uint8Array) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(buf);
  const { text, totalPages } = await extractText(pdf, { mergePages: true });
  return { text: String(text || ''), pages: totalPages };
}

/** قراءة صفحات من PDF بالذكاء الاصطناعي (للعربي والكتب الممسوحة ضوئياً) */
async function ocrPages(buf: Uint8Array, from: number, to: number): Promise<string> {
  const key = await getProviderKey('gemini');
  if (!key) throw new Error('القراءة بالذكاء الاصطناعي محتاجة مفتاح Gemini');
  const body = JSON.stringify({
    contents: [
      {
        role: 'user',
        parts: [
          { inline_data: { mime_type: 'application/pdf', data: Buffer.from(buf).toString('base64') } },
          {
            text: `Extract ALL the text of pages ${from} to ${to} of this PDF exactly as written, in correct reading order (Arabic right-to-left must stay correct and in logical order). Keep headings and paragraphs, skip page numbers and running headers. Output plain text only, no commentary. If a page has no text, skip it.`,
          },
        ],
      },
    ],
    generationConfig: { temperature: 0, maxOutputTokens: 32000 },
  });
  let lastErr = '';
  for (const model of OCR_MODELS) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.apiKey },
      body,
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      return (d.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('');
    }
    lastErr = d?.error?.message || `ocr ${res.status}`;
    if (res.status !== 404 && res.status !== 400) break;
  }
  throw new Error(lastErr);
}

/** خطوة واحدة من معالجة مصدر: استخراج النص أو عمل بصمات لدفعة مقاطع. المتصفح بيناديها لحد ما تخلص */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'مفتاح الخدمة SUPABASE_SERVICE_ROLE_KEY مش متضبط' }, { status: 500 });
  const { id } = await req.json().catch(() => ({}));
  const { data: doc } = await admin.from('knowledge_docs').select('*').eq('id', String(id || '')).maybeSingle<Doc>();
  if (!doc) return NextResponse.json({ error: 'المصدر مش موجود' }, { status: 404 });
  if (doc.status === 'ready') return NextResponse.json({ status: 'ready' });

  const fail = async (msg: string) => {
    await admin.from('knowledge_docs').update({ status: 'error', error: msg.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', doc.id);
    return NextResponse.json({ status: 'error', error: msg }, { status: 200 });
  };

  try {
    const model = await currentEmbedModel();
    if (!model) return fail('محتاج مفتاح OpenAI أو Gemini عشان المكتبة تشتغل');

    // ١) استخراج النص من الملف
    const extracting =
      doc.source_type === 'file' && (doc.raw_text === null || (doc.extract_mode === 'ai' && (doc.page_count === 0 || doc.next_page <= doc.page_count)));
    if (extracting) {
      const dl = await admin.storage.from('knowledge').download(doc.file_path || '');
      if (dl.error || !dl.data) return fail('تعذر تحميل الملف من التخزين');
      const buf = new Uint8Array(await dl.data.arrayBuffer());

      if (doc.mime !== 'application/pdf') {
        let text = '';
        if (doc.mime?.includes('wordprocessingml')) {
          const mammoth = await import('mammoth');
          text = (await mammoth.extractRawText({ buffer: Buffer.from(buf) })).value;
        } else {
          text = new TextDecoder('utf-8').decode(buf);
        }
        if (text.trim().length < 50) return fail('الملف فاضي أو مفيهوش نص');
        await admin.from('knowledge_docs').update({ raw_text: text, char_count: text.length, status: 'processing', updated_at: new Date().toISOString() }).eq('id', doc.id);
        return NextResponse.json({ status: 'processing', stage: 'extract', done: 1, total: 1 });
      }

      if (doc.extract_mode === 'auto' && doc.raw_text === null) {
        const { text, pages } = await pdfInfo(buf);
        const perPage = text.trim().length / Math.max(1, pages);
        if (perPage < 80) {
          // غالباً كتاب ممسوح ضوئياً: نحوّل للقراءة بالذكاء الاصطناعي لو متاح
          if (!(await getProviderKey('gemini'))) return fail('الملف صور (ممسوح ضوئياً) ومحتاج مفتاح Gemini عشان يتقري');
          if (buf.byteLength > OCR_MAX_BYTES) return fail('الملف الممسوح أكبر من 18 ميجا: قسّمه لأجزاء أصغر');
          await admin.from('knowledge_docs').update({ extract_mode: 'ai', raw_text: '', page_count: pages, next_page: 1, status: 'processing' }).eq('id', doc.id);
          return NextResponse.json({ status: 'processing', stage: 'extract', done: 0, total: pages });
        }
        await admin.from('knowledge_docs').update({ raw_text: text, char_count: text.length, page_count: pages, status: 'processing', updated_at: new Date().toISOString() }).eq('id', doc.id);
        return NextResponse.json({ status: 'processing', stage: 'extract', done: pages, total: pages });
      }

      // قراءة بالذكاء الاصطناعي صفحة بصفحة (دفعات)
      if (buf.byteLength > OCR_MAX_BYTES) return fail('القراءة بالذكاء الاصطناعي بتقبل ملفات لحد 18 ميجا: قسّم الكتاب أو استخدم القراءة العادية');
      let pages = doc.page_count;
      if (!pages) pages = (await pdfInfo(buf)).pages;
      const from = Math.max(1, doc.next_page);
      const to = Math.min(pages, from + OCR_PAGES_PER_CALL - 1);
      const part = await ocrPages(buf, from, to);
      const raw = `${doc.raw_text || ''}${doc.raw_text ? '\n\n' : ''}${part.trim()}`;
      await admin
        .from('knowledge_docs')
        .update({ raw_text: raw, char_count: raw.length, page_count: pages, next_page: to + 1, status: 'processing', updated_at: new Date().toISOString() })
        .eq('id', doc.id);
      return NextResponse.json({ status: 'processing', stage: 'extract', done: to, total: pages });
    }

    // ٢) تقطيع وعمل بصمات المعنى على دفعات
    const chunks = chunkText(doc.raw_text || '');
    if (!chunks.length) return fail('مفيش نص كفاية في المصدر ده');
    const start = doc.processed_chunks;
    const slice = chunks.slice(start, start + EMBED_PER_CALL);
    for (let i = 0; i < slice.length; i += 100) {
      const batch = slice.slice(i, i + 100);
      const vecs = await embedTexts(model, batch, 'doc');
      const rows = batch.map((content, j) => ({ doc_id: doc.id, idx: start + i + j, content, embedding: toVector(vecs[j]), embed_model: model }));
      const { error } = await admin.from('knowledge_chunks').upsert(rows, { onConflict: 'doc_id,idx' });
      if (error) throw new Error(error.message);
    }
    const done = start + slice.length;
    const finished = done >= chunks.length;
    await admin
      .from('knowledge_docs')
      .update({
        processed_chunks: done,
        chunk_count: chunks.length,
        status: finished ? 'ready' : 'processing',
        embed_model: model,
        error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', doc.id);
    if (finished) {
      await rememberEmbedModel(model);
      invalidateLibraryCache();
    }
    return NextResponse.json({ status: finished ? 'ready' : 'processing', stage: 'embed', done, total: chunks.length });
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'فشلت المعالجة');
  }
}
