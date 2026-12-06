import { NextRequest, NextResponse } from 'next/server';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import { maxBookPages, normalizeBook } from '@/lib/books/normalize';
import type { BookAudience } from '@/types/models';

const ALLOWED: Record<string, BookAudience[]> = {
  admin: ['everyone', 'students', 'specialists'],
  specialist: ['my_students', 'followers', 'subscribers'],
  parent: [],
};
const FEATURE: Record<string, string> = { parent: 'ai_books', specialist: 'spec_books' };

/** حفظ كتاب جديد أو تعديل كتاب موجود (RLS بيتأكد من الصلاحيات تاني) */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin', 'specialist', 'parent']);
  if (ctx instanceof NextResponse) return ctx;
  const role = ctx.profile.role;
  const b = await req.json().catch(() => ({}));
  if (!b.book || typeof b.book !== 'object') return NextResponse.json({ error: 'الكتاب ناقص' }, { status: 400 });
  const id = typeof b.id === 'string' && /^[0-9a-f-]{36}$/.test(b.id) ? b.id : null;
  const book = normalizeBook(b.book, maxBookPages(role));
  if (book.pages.length === 0) return NextResponse.json({ error: 'الكتاب لازم يكون فيه صفحة واحدة على الأقل' }, { status: 400 });
  const audience = (Array.isArray(b.audience) ? b.audience : []).filter((a: unknown): a is BookAudience => (ALLOWED[role] || []).includes(a as BookAudience));
  // ولي الأمر: الكتاب ليه هو بس، فبيتنشر علطول في مكتبته
  const isPublished = role === 'parent' ? true : Boolean(b.publish);

  if (!id && role !== 'admin') {
    const blocked = await checkFeature(ctx, FEATURE[role], 'month');
    if (blocked) return blocked;
  }
  const row = {
    title: book.title,
    description: book.description,
    category: book.category,
    age_range: book.age_range,
    cover_url: book.cover_url || book.pages.find((p) => p.image_url)?.image_url || null,
    art_style: book.art_style || null,
    cover_prompt: book.cover_prompt || null,
    pages: book.pages,
    audience,
    is_published: isPublished,
    updated_at: new Date().toISOString(),
  };
  const res = id
    ? await ctx.supabase.from('books').update(row).eq('id', id).select('*').maybeSingle()
    : await ctx.supabase.from('books').insert({ ...row, created_by: ctx.user.id }).select('*').single();
  if (res.error || !res.data) {
    const msg = res.error?.message || 'الكتاب مش موجود أو مش بتاعك';
    return NextResponse.json({ error: msg.includes('row-level security') ? 'مش مسموح تنشر الكتاب للجمهور ده' : msg }, { status: 400 });
  }
  if (!id && role !== 'admin') await logUsage(ctx, FEATURE[role]);
  return NextResponse.json({ book: res.data });
}
