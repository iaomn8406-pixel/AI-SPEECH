import type { Book, BookPage } from '@/types/models';

/** أقصى عدد صفحات حسب الدور: الأدمن براحته، والباقي بحدود */
export function maxBookPages(role: string): number {
  return role === 'admin' ? 60 : role === 'specialist' ? 24 : 16;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const url = (v: unknown) => {
  const u = str(v, 2000);
  return /^(https:\/\/|\/)/.test(u) ? u : undefined;
};

/** بينضف الكتاب اللي جاي من الـ AI أو من المتصفح قبل العرض أو الحفظ */
export function normalizeBook(raw: Record<string, unknown>, maxPages: number): Omit<Book, 'id' | 'created_by' | 'created_at' | 'audience' | 'is_published'> {
  const pages: BookPage[] = (Array.isArray(raw.pages) ? raw.pages : [])
    .slice(0, maxPages)
    .map((p) => p as Record<string, unknown>)
    .map((p) => ({
      text: str(p.text, 1500),
      image_prompt: str(p.image_prompt, 600) || undefined,
      image_url: url(p.image_url),
    }))
    .filter((p) => p.text || p.image_url);
  return {
    title: str(raw.title, 200) || 'كتاب جديد',
    description: str(raw.description, 2000),
    category: str(raw.category, 60) || null,
    age_range: str(raw.age_range, 40) || null,
    cover_url: url(raw.cover_url) || null,
    art_style: str(raw.art_style, 700) || undefined,
    cover_prompt: str(raw.cover_prompt, 600) || undefined,
    pages,
  };
}
