import { createAdminClient } from '@/lib/supabase/admin';
import { getPlatformSettings, getProviderKey } from '@/lib/ai/server-config';

/**
 * مكتبة المعرفة (RAG): الكتب والملفات بتتقطع لمقاطع، وكل مقطع بياخد «بصمة معنى» (embedding)،
 * ومع كل سؤال بنجيب أقرب المقاطع ونديها للذكاء الاصطناعي يجاوب منها.
 */
export const EMBED_DIMS = 768;
export type EmbedModel = 'openai:text-embedding-3-small' | 'gemini:gemini-embedding-001';

const CHUNK = 1200;
const OVERLAP = 150;

/** تقطيع النص لمقاطع على حدود الفقرات والجمل قدر الإمكان */
export function chunkText(text: string): string[] {
  const clean = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const out: string[] = [];
  let i = 0;
  while (i < clean.length) {
    let end = Math.min(clean.length, i + CHUNK);
    if (end < clean.length) {
      const slice = clean.slice(i, end);
      const cut = Math.max(slice.lastIndexOf('\n\n'), slice.lastIndexOf('. '), slice.lastIndexOf('۔'), slice.lastIndexOf('؟ '), slice.lastIndexOf('\n'));
      if (cut > CHUNK * 0.5) end = i + cut + 1;
    }
    const piece = clean.slice(i, end).trim();
    if (piece.length > 40) out.push(piece);
    if (end >= clean.length) break;
    // التداخل يبدأ من أول كلمة كاملة مش من نص كلمة
    let next = Math.max(end - OVERLAP, i + 1);
    const space = clean.indexOf(' ', next);
    if (space !== -1 && space < end) next = space + 1;
    i = next;
  }
  return out;
}

/** الموديل اللي المكتبة متفهرسة بيه (أول مرة بيتحدد حسب المفتاح المتاح، OpenAI أرخص) */
export async function currentEmbedModel(): Promise<EmbedModel | null> {
  const s = await getPlatformSettings();
  const saved = s.knowledge_embed_model as EmbedModel | undefined;
  if (saved === 'openai:text-embedding-3-small' && (await getProviderKey('openai'))) return saved;
  if (saved === 'gemini:gemini-embedding-001' && (await getProviderKey('gemini'))) return saved;
  if (await getProviderKey('openai')) return 'openai:text-embedding-3-small';
  if (await getProviderKey('gemini')) return 'gemini:gemini-embedding-001';
  return null;
}

export async function rememberEmbedModel(model: EmbedModel) {
  const admin = createAdminClient();
  await admin?.from('platform_settings').upsert({ key: 'knowledge_embed_model', value: model, updated_at: new Date().toISOString() });
}

/** بصمات المعنى لمجموعة نصوص (حتى 100 في المرة) */
export async function embedTexts(model: EmbedModel, texts: string[], purpose: 'doc' | 'query'): Promise<number[][]> {
  if (!texts.length) return [];
  if (model === 'openai:text-embedding-3-small') {
    const key = await getProviderKey('openai');
    if (!key) throw new Error('مفتاح OpenAI مش موجود');
    const res = await fetch(`${key.baseUrl || 'https://api.openai.com/v1'}/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.apiKey}` },
      body: JSON.stringify({ model: 'text-embedding-3-small', input: texts, dimensions: EMBED_DIMS }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d?.error?.message || `embeddings ${res.status}`);
    return (d.data as Array<{ embedding: number[]; index: number }>).sort((a, b) => a.index - b.index).map((x) => x.embedding);
  }
  const key = await getProviderKey('gemini');
  if (!key) throw new Error('مفتاح Gemini مش موجود');
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.apiKey },
    body: JSON.stringify({
      requests: texts.map((t) => ({
        model: 'models/gemini-embedding-001',
        content: { parts: [{ text: t }] },
        taskType: purpose === 'doc' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY',
        outputDimensionality: EMBED_DIMS,
      })),
    }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error?.message || `embeddings ${res.status}`);
  // الأبعاد المقصوصة لازم تتطبّع عشان مقارنة جيب التمام تبقى مظبوطة
  return (d.embeddings as Array<{ values: number[] }>).map(({ values }) => {
    const n = Math.sqrt(values.reduce((a, v) => a + v * v, 0)) || 1;
    return values.map((v) => v / n);
  });
}

export const toVector = (v: number[]) => `[${v.map((x) => Number(x.toFixed(6))).join(',')}]`;

let readyCache: { at: number; ready: boolean } | null = null;
async function libraryHasDocs(): Promise<boolean> {
  if (readyCache && Date.now() - readyCache.at < 60_000) return readyCache.ready;
  const admin = createAdminClient();
  if (!admin) return false;
  const { count } = await admin.from('knowledge_docs').select('id', { count: 'exact', head: true }).eq('status', 'ready').eq('is_active', true);
  readyCache = { at: Date.now(), ready: (count || 0) > 0 };
  return readyCache.ready;
}
export function invalidateLibraryCache() {
  readyCache = null;
}

export interface KnowledgeHit {
  doc_id: string;
  title: string;
  content: string;
  similarity: number;
}

/** أقرب مقاطع من المكتبة لسؤال معيّن */
export async function searchKnowledge(query: string, count = 6, minSimilarity = 0.3): Promise<KnowledgeHit[]> {
  const q = query.replace(/\s+/g, ' ').trim().slice(0, 1500);
  if (q.length < 3 || !(await libraryHasDocs())) return [];
  const model = await currentEmbedModel();
  const admin = createAdminClient();
  if (!model || !admin) return [];
  const [vec] = await embedTexts(model, [q], 'query');
  const { data, error } = await admin.rpc('match_knowledge', { p_query: toVector(vec), p_model: model, p_count: count });
  if (error) throw new Error(error.message);
  return ((data as KnowledgeHit[]) || []).filter((h) => h.similarity >= minSimilarity);
}

/** نص المقتطفات اللي بيتلزق في تعليمات النظام (فاضي لو مفيش حاجة مناسبة) */
export async function knowledgeContext(query: string, budget = 6000): Promise<string> {
  try {
    const hits = await searchKnowledge(query);
    if (!hits.length) return '';
    let used = 0;
    const parts: string[] = [];
    for (const h of hits) {
      const piece = `[من: ${h.title}]\n${h.content}`;
      if (used + piece.length > budget) break;
      parts.push(piece);
      used += piece.length;
    }
    return `\n\n# مقتطفات من مكتبة المعرفة الخاصة بالمنصة\nدي فقرات من كتب ومراجع رفعتها إدارة المنصة وليها علاقة بالسؤال. اعتمد عليها في إجابتك لما تكون مناسبة، واذكر اسم المصدر لو مفيد، ومتنسبلهاش كلام مش مكتوب فيها.\n\n${parts.join('\n\n---\n\n')}`;
  } catch (err) {
    console.error('knowledge search error:', err instanceof Error ? err.message : err);
    return '';
  }
}
