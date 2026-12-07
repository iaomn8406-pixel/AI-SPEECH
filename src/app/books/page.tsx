'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';
import BookBuilder, { BOOK_AUDIENCE_LABELS, BOOK_CATEGORY_NAME } from '@/components/books/BookBuilder';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { bookAccess, deleteBook, listBooks, setBookPublished } from '@/lib/books';
import type { Book } from '@/types/models';
import { BookOpen, Loader2, Plus, Search, Pencil, Trash2, Eye, EyeOff, Library } from 'lucide-react';
import AdminHero from '@/components/admin/AdminHero';
import AdminNav from '@/components/admin/AdminNav';

export default function BooksPage() {
  const { ready } = useStoreVersion();
  const me = AppStore.getProfile();
  const [books, setBooks] = useState<Book[] | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Book | null>(null);
  const [locked, setLocked] = useState<string | null>(null);

  const load = useCallback(() => {
    listBooks().then(setBooks).catch(() => setBooks([]));
  }, []);
  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const access = bookAccess();
  const isAdmin = me?.role === 'admin';
  const mine = (books || []).filter((b) => b.created_by === me?.id);
  const others = (books || []).filter((b) => b.created_by !== me?.id && b.is_published);
  const match = (b: Book) => !q.trim() || `${b.title} ${b.description}`.includes(q.trim());
  // الأدمن بيشوف كل الكتب (حتى المسودات) عشان يديرها
  const library = (isAdmin ? (books || []).filter((b) => b.created_by !== me?.id) : others).filter(match);

  const startNew = () => {
    if (access.locked && access.featureKey) return setLocked(access.featureKey);
    setEditing(null);
    setOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6 pb-24 lg:pb-8">
        {isAdmin ? (
          <>
            {/* الأدمن بيفتح الكتب من لوحة الإدارة: نفس البانر والتابات بتاعة باقي الأقسام */}
            <AdminHero icon={Library} title="الكتب" description="كتب القصص المصورة على المنصة: ألّف كتاب بالذكاء الاصطناعي، وعدّل أو انشر أو اخفي أي كتاب.">
              <button
                type="button"
                onClick={startNew}
                className="shrink-0 px-5 py-3 rounded-xl bg-[#ffffff] text-[#0C6B62] text-sm font-black flex items-center justify-center gap-2 shadow active:scale-95 transition-transform"
              >
                <Plus className="w-4 h-4" /> ألّف كتاب جديد
              </button>
            </AdminHero>
            <AdminNav />
          </>
        ) : (
          <div className="relative overflow-hidden bg-gradient-to-l from-indigo-700 via-purple-700 to-pink-600 text-white rounded-3xl p-6 sm:p-10 shadow-xl flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div className="space-y-3 min-w-0">
              <span className="inline-flex items-center gap-2 bg-white/15 px-3 py-1 rounded-full text-xs font-black">
                <BookOpen className="w-4 h-4" /> مكتبة نُطق
              </span>
              <h1 className="text-2xl sm:text-4xl font-black leading-tight">كتب قصص مصورة تعلّم وتمتّع</h1>
              <p className="text-sm text-white/85 max-w-2xl">قصص بعربي سليم وصور مرسومة لكل صفحة، معمولة عشان تساعد طفلك في النطق والقراءة والمهارات.</p>
            </div>
            {me && access.canCreate && (
              <button
                type="button"
                onClick={startNew}
                className="shrink-0 px-5 py-3 rounded-xl bg-[#ffffff] text-[#0C6B62] text-sm font-black flex items-center justify-center gap-2 shadow active:scale-95 transition-transform"
              >
                <Plus className="w-4 h-4" /> ألّف كتاب جديد
              </button>
            )}
          </div>
        )}

        <div className="relative sm:w-80">
          <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن كتاب..." className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm" />
        </div>

        {books === null ? (
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
        ) : (
          <>
            {mine.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-black text-gray-900">كتبي</h2>
                <BookGrid
                  books={mine.filter(match)}
                  manage
                  onEdit={(b) => {
                    setEditing(b);
                    setOpen(true);
                  }}
                  onChanged={load}
                />
              </section>
            )}
            <section className="space-y-3">
              {mine.length > 0 && <h2 className="font-black text-gray-900">{isAdmin ? 'كل الكتب على المنصة' : 'المكتبة'}</h2>}
              {library.length === 0 ? (
                <p className="text-sm text-gray-500 bg-white rounded-3xl p-10 text-center border border-dashed">لسه مفيش كتب منشورة هنا.</p>
              ) : (
                <BookGrid books={library} manage={isAdmin} onEdit={isAdmin ? (b) => { setEditing(b); setOpen(true); } : undefined} onChanged={load} />
              )}
            </section>
          </>
        )}
      </main>

      {open && me && (
        <BookBuilder
          role={me.role === 'admin' ? 'admin' : me.role === 'specialist' ? 'specialist' : 'parent'}
          initial={editing}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
          onSaved={load}
        />
      )}
      <ApiKeyNoticeModal isOpen={Boolean(locked)} onClose={() => setLocked(null)} featureName="الكتب المصورة بالذكاء الاصطناعي" featureKey={locked || ''} />
      <Footer />
      <MobileNav />
    </div>
  );
}

function BookGrid({ books, manage, onEdit, onChanged }: { books: Book[]; manage?: boolean; onEdit?: (b: Book) => void; onChanged: () => void }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {books.map((b) => (
        <div key={b.id} className="bg-white rounded-3xl border border-gray-200 overflow-hidden flex flex-col card-lift">
          <Link href={`/books/${b.id}`} className="block">
            <div className="aspect-[3/4] bg-gradient-to-br from-amber-100 via-orange-50 to-pink-100 flex items-center justify-center overflow-hidden relative">
              {b.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.cover_url} alt="" className="w-full h-full object-cover" loading="lazy" />
              ) : (
                <BookOpen className="w-10 h-10 text-amber-400" />
              )}
              {!b.is_published && <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-slate-900/80 text-white text-[10px] font-black">مسودة</span>}
            </div>
            <div className="p-3 space-y-1">
              <h3 className="font-black text-sm text-gray-900 line-clamp-2 leading-snug">{b.title}</h3>
              <p className="text-[11px] text-gray-500 truncate">
                {b.pages.length} صفحة{b.age_range ? ` • ${b.age_range}` : ''}
                {b.category && BOOK_CATEGORY_NAME[b.category] ? ` • ${BOOK_CATEGORY_NAME[b.category]}` : ''}
              </p>
            </div>
          </Link>
          {manage && (
            <div className="mt-auto px-3 pb-3 space-y-2">
              {b.audience.length > 0 && <p className="text-[10px] font-bold text-emerald-700 truncate">{b.audience.map((a) => BOOK_AUDIENCE_LABELS[a]).join(' • ')}</p>}
              <div className="flex gap-1.5">
                {onEdit && (
                  <button type="button" onClick={() => onEdit(b)} aria-label="تعديل" className="flex-1 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                {AppStore.getProfile()?.role !== 'parent' && (
                  <button
                    type="button"
                    aria-label={b.is_published ? 'إخفاء' : 'نشر'}
                    onClick={() => setBookPublished(b.id, !b.is_published).then(onChanged).catch((e) => alert(e.message))}
                    className="flex-1 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center"
                  >
                    {b.is_published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="حذف"
                  onClick={() => {
                    if (confirm(`حذف كتاب «${b.title}»؟`)) deleteBook(b.id).then(onChanged).catch((e) => alert(e.message));
                  }}
                  className="flex-1 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
