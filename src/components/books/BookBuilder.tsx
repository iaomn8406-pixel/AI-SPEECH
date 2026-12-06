'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, X, Loader2, BookOpen, ImageIcon, Save, User, Eye, Check, Square } from 'lucide-react';
import { saveBook } from '@/lib/books';
import { PREBUILT_SPECIALIZATIONS } from '@/lib/demo/prebuilt-curriculum';
import type { Book, BookAudience, BookPage } from '@/types/models';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
}
type Draft = Omit<Book, 'id' | 'created_by' | 'created_at' | 'audience' | 'is_published'>;

export const BOOK_AUDIENCE_LABELS: Record<BookAudience, string> = {
  everyone: 'كل الزوار',
  students: 'الطلاب وأولياء الأمور',
  specialists: 'الأخصائيين',
  my_students: 'طلابي',
  followers: 'متابعيني',
  subscribers: 'المشتركين معايا',
};
const AUDIENCES: Record<string, BookAudience[]> = {
  admin: ['everyone', 'students', 'specialists'],
  specialist: ['my_students', 'followers', 'subscribers'],
  parent: [],
};
const STARTERS: Record<string, string[]> = {
  admin: [
    'كتاب قصة 12 صفحة عن حرف الراء لطفل 5 سنين، بطلها أرنب اسمه رامي',
    'كتاب طويل 30 صفحة يعلّم الحروف من الألف للياء، صفحة لكل حرف بكلمة وصورة',
    'قصة عن طفل خجول بيتعلم يسلّم على أصحابه في الحضانة',
  ],
  specialist: ['قصة قصيرة لتمرين حرف السين لطفل 6 سنين', 'كتاب عن مشاعر الغضب وإزاي نهدى، لطفل 7 سنين'],
  parent: ['قصة لابني عنده 4 سنين عن حرف الكاف', 'قصة قبل النوم عن طفلة بتحب تقرا'],
};

const sceneImagePrompt = (d: Draft, scene: string) =>
  `${(d.art_style || '').slice(0, 320)} Scene: ${scene}`.slice(0, 600);

/** شات مع الـ AI يألّف كتاب مصور كامل، وبعدين يرسم صفحاته ويحفظه */
export default function BookBuilder({
  role,
  initial,
  onClose,
  onSaved,
}: {
  role: 'admin' | 'specialist' | 'parent';
  initial?: Book | null;
  onClose: () => void;
  onSaved: (b: Book) => void;
}) {
  const [messages, setMessages] = useState<Msg[]>(() =>
    initial ? [{ role: 'assistant', content: `فتحت كتاب «${initial.title}». قولي عايز تعدّل إيه.` }] : []
  );
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(() => (initial ? { ...initial } : null));
  const [audience, setAudience] = useState<BookAudience[]>(() => initial?.audience || (role === 'admin' ? ['everyone'] : role === 'specialist' ? ['my_students'] : []));
  const [publish, setPublish] = useState(initial ? initial.is_published : true);
  const [imgProgress, setImgProgress] = useState<{ done: number; total: number } | null>(null);
  const stopImages = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setError('');
    const next = [...messages, { role: 'user' as const, content: text.trim() }];
    setMessages(next);
    setInput('');
    setBusy(true);
    try {
      const res = await fetch('/api/ai/book-builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: draft
            ? [...next.slice(0, -1), { role: 'user', content: `الكتاب الحالي: ${JSON.stringify({ ...draft, pages: draft.pages.map(({ text, image_prompt }) => ({ text, image_prompt })) })}\n\nالتعديل المطلوب: ${text.trim()}` }]
            : next,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل');
      setMessages((m) => [...m, { role: 'assistant', content: data.reply || (data.book ? 'جهزت الكتاب 👇' : '...') }]);
      if (data.book) {
        // نحافظ على الصور اللي اترسمت لو نص الصفحة ماتغيرش
        setDraft((prev) => {
          const b = data.book as Draft;
          if (!prev) return b;
          const pages = b.pages.map((p: BookPage, i: number) => {
            const old = prev.pages[i];
            return old?.image_url && old.image_prompt === p.image_prompt ? { ...p, image_url: old.image_url } : p;
          });
          return { ...b, pages, cover_url: b.cover_prompt === prev.cover_prompt ? prev.cover_url : null };
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };

  const drawImages = async () => {
    if (!draft) return;
    const jobs: Array<{ idx: number | 'cover'; prompt: string }> = [];
    if (!draft.cover_url && draft.cover_prompt) jobs.push({ idx: 'cover', prompt: sceneImagePrompt(draft, `Book cover illustration: ${draft.cover_prompt}`) });
    draft.pages.forEach((p, i) => {
      if (!p.image_url && p.image_prompt) jobs.push({ idx: i, prompt: sceneImagePrompt(draft, p.image_prompt) });
    });
    if (!jobs.length) return;
    stopImages.current = false;
    setImgProgress({ done: 0, total: jobs.length });
    setError('');
    for (const job of jobs) {
      if (stopImages.current) break;
      try {
        const res = await fetch('/api/ai/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: job.prompt }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error === 'no_image_ai' ? 'لا يوجد مزود صور مفعّل (Gemini أو OpenAI).' : d.error || 'تعذر الرسم');
        setDraft((cur) =>
          !cur
            ? cur
            : job.idx === 'cover'
              ? { ...cur, cover_url: d.url }
              : { ...cur, pages: cur.pages.map((p, i) => (i === job.idx ? { ...p, image_url: d.url } : p)) }
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : 'تعذر الرسم');
        break;
      } finally {
        setImgProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      }
    }
    setImgProgress(null);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      const saved = await saveBook(draft, audience, publish, initial?.id);
      onSaved(saved);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const missing = draft ? draft.pages.filter((p) => !p.image_url && p.image_prompt).length + (!draft.cover_url && draft.cover_prompt ? 1 : 0) : 0;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center sm:p-4 animate-fade-in">
      <div className="bg-white w-full sm:max-w-6xl h-full sm:h-[90dvh] sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl">
        <div className="px-4 sm:px-6 py-3 border-b flex items-center justify-between gap-3">
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-amber-600" /> تأليف كتاب مصور بالذكاء الاصطناعي
          </h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="p-2 rounded-xl hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-5">
          {/* الشات */}
          <div className={`lg:col-span-2 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-l ${draft ? 'h-[34dvh] lg:h-auto' : ''}`}>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-amber-50/40">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <p className="text-sm text-gray-600 leading-relaxed">
                    احكيلي فكرة الكتاب: سن الطفل، الهدف (حرف أو مهارة أو قيمة)، وعدد الصفحات. هألّف القصة بعربي سليم، وبعدين أرسم كل صفحة بصورة تشرحها.
                  </p>
                  {(STARTERS[role] || []).map((s) => (
                    <button key={s} type="button" onClick={() => send(s)} className="block w-full text-right text-xs bg-white border border-gray-200 hover:border-amber-300 rounded-xl px-3 py-2.5">
                      {s}
                    </button>
                  ))}
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-amber-100 text-amber-700'}`}>
                    {m.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </span>
                  <p className={`max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-200'}`}>
                    {m.content}
                  </p>
                </div>
              ))}
              {busy && (
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <Loader2 className="w-4 h-4 animate-spin" /> بيألّف... (الكتب الطويلة بتاخد دقيقة أو اتنين)
                </div>
              )}
              <div ref={endRef} />
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="p-3 border-t flex gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={draft ? 'اطلب تعديل: غيّر النهاية، زوّد صفحات...' : 'اكتب فكرة الكتاب...'}
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
              />
              <button type="submit" disabled={busy || !input.trim()} aria-label="إرسال" className="px-3 rounded-xl bg-amber-500 text-white disabled:opacity-50">
                <Send className="w-4 h-4 rotate-180" />
              </button>
            </form>
          </div>

          {/* المعاينة */}
          <div className="lg:col-span-3 flex flex-col min-h-0">
            {!draft ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-gray-400 gap-2">
                <BookOpen className="w-10 h-10" />
                <p className="text-sm">صفحات الكتاب هتظهر هنا</p>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                  <div className="flex gap-4 items-start">
                    <div className="w-24 sm:w-28 aspect-[3/4] rounded-xl bg-gradient-to-br from-amber-100 to-pink-100 overflow-hidden shrink-0 flex items-center justify-center">
                      {draft.cover_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={draft.cover_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <BookOpen className="w-8 h-8 text-amber-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xl font-black text-gray-900 leading-snug">{draft.title}</h3>
                      <p className="text-sm text-gray-600 mt-1">{draft.description}</p>
                      <p className="text-xs text-gray-400 mt-1">
                        {draft.age_range} • {draft.pages.length} صفحة
                      </p>
                    </div>
                  </div>
                  {draft.pages.map((p, i) => (
                    <div key={i} className="flex gap-3 p-3 rounded-2xl border border-gray-200">
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-amber-50 flex items-center justify-center shrink-0 overflow-hidden text-xs font-black text-amber-400">
                        {p.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          i + 1
                        )}
                      </div>
                      <p className="min-w-0 text-sm leading-loose text-gray-800 font-medium" dir="rtl">
                        {p.text}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="px-3 sm:px-4 pt-3 border-t bg-slate-50 space-y-2.5">
                  {AUDIENCES[role].length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-gray-700 flex items-center gap-1 ml-1">
                        <Eye className="w-3.5 h-3.5" /> يظهر لـ:
                      </span>
                      {AUDIENCES[role].map((a) => {
                        const on = audience.includes(a);
                        return (
                          <button
                            key={a}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setAudience((cur) => (on ? cur.filter((x) => x !== a) : [...cur, a]))}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1 transition-colors ${
                              on ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-emerald-300'
                            }`}
                          >
                            {on && <Check className="w-3 h-3" />} {BOOK_AUDIENCE_LABELS[a]}
                          </button>
                        );
                      })}
                      <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mr-auto cursor-pointer">
                        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="w-4 h-4 accent-emerald-600" />
                        منشور
                      </label>
                    </div>
                  ) : (
                    <p className="text-[11px] text-gray-500 font-bold">الكتاب هيتحفظ في مكتبتك انت بس.</p>
                  )}
                </div>
                <div className="p-3 sm:p-4 flex flex-wrap items-center gap-2 bg-slate-50">
                  {imgProgress ? (
                    <button
                      type="button"
                      onClick={() => (stopImages.current = true)}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2"
                    >
                      <Loader2 className="w-4 h-4 animate-spin" /> بيرسم {imgProgress.done}/{imgProgress.total}
                      <Square className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={drawImages}
                      disabled={missing === 0}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
                    >
                      <ImageIcon className="w-4 h-4" /> {missing ? `ارسم الصور (${missing})` : 'الصور جاهزة ✓'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={save}
                    disabled={saving || Boolean(imgProgress)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-black flex items-center gap-2 disabled:opacity-60 mr-auto"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} حفظ الكتاب
                  </button>
                </div>
              </>
            )}
            {error && <p className="px-4 pb-3 text-xs font-bold text-rose-600">{error}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

export const BOOK_CATEGORY_NAME: Record<string, string> = Object.fromEntries(PREBUILT_SPECIALIZATIONS.map((s) => [s.slug, s.title_ar]));
