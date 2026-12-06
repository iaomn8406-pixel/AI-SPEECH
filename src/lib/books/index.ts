'use client';

import { AppStore } from '@/lib/store/app-store';
import type { Book, BookAudience } from '@/types/models';

const sb = () => {
  const c = AppStore.supabase;
  if (!c) throw new Error('غير متصل');
  return c;
};

/** كل الكتب اللي المستخدم الحالي يقدر يشوفها (RLS بيحدد) */
export async function listBooks(): Promise<Book[]> {
  const { data, error } = await sb().from('books').select('*').order('created_at', { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  return (data as Book[]) || [];
}

export async function getBook(id: string): Promise<Book | null> {
  const { data } = await sb().from('books').select('*').eq('id', id).maybeSingle();
  return (data as Book) || null;
}

export async function saveBook(book: Partial<Book>, audience: BookAudience[], publish: boolean, id?: string): Promise<Book> {
  const res = await fetch('/api/books', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, book, audience, publish }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.book) throw new Error(d.error || 'تعذر الحفظ');
  return d.book as Book;
}

export async function deleteBook(id: string) {
  const { error } = await sb().from('books').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function setBookPublished(id: string, on: boolean) {
  const { error } = await sb().from('books').update({ is_published: on, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);
}

/** مين يقدر يعمل كتب ومين يحتاج ترقية */
export function bookAccess(): { canCreate: boolean; locked: boolean; featureKey: string | null } {
  const p = AppStore.getProfile();
  if (!p) return { canCreate: false, locked: false, featureKey: null };
  if (p.role === 'admin') return { canCreate: true, locked: false, featureKey: null };
  const key = p.role === 'specialist' ? 'spec_books' : 'ai_books';
  const q = AppStore.checkFeature(key);
  return { canCreate: true, locked: !q.allowed, featureKey: key };
}
