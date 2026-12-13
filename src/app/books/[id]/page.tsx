'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, Volume2, Square, Loader2, BookOpen } from 'lucide-react';
import { useStoreVersion } from '@/lib/store/use-store';
import { getBook } from '@/lib/books';
import { speak, stopSpeaking } from '@/lib/voice/tts';
import type { Book } from '@/types/models';
import { AppStore } from '@/lib/store/app-store';
import { listenAndJudge, stopListening } from '@/lib/practice/say';
import { awardStars, logPractice, studentSettings } from '@/lib/practice/api';
import { unlockAudio } from '@/lib/voice/tts';
import { Mic, Check, RotateCcw } from 'lucide-react';

/** قارئ الكتاب: صفحة صفحة بصورة كبيرة ونص واضح، وزرار يقرا الصفحة بصوت عالي */
export default function BookReaderPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-amber-50" />}>
      <BookReader />
    </Suspense>
  );
}

function BookReader() {
  const params = useParams();
  const id = String(params?.id || '');
  const { ready } = useStoreVersion();
  const [book, setBook] = useState<Book | null | undefined>(undefined);
  // 0 = الغلاف، وبعدها الصفحات
  const [idx, setIdx] = useState(0);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (ready) getBook(id).then(setBook).catch(() => setBook(null));
  }, [ready, id]);
  useEffect(() => () => stopSpeaking(), []);

  const total = (book?.pages.length || 0) + 1;
  const go = useCallback(
    (d: number) => {
      stopSpeaking();
      setReading(false);
      setIdx((i) => Math.min(total - 1, Math.max(0, i + d)));
    },
    [total]
  );

  useEffect(() => {
    // الأسهم في الكتاب العربي: يمين = السابق، شمال = التالي
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(1);
      if (e.key === 'ArrowRight') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  if (book === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50">
        <Loader2 className="w-8 h-8 animate-spin text-orange-600" />
      </div>
    );
  }
  if (!book) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-amber-50 p-6 text-center">
        <BookOpen className="w-10 h-10 text-amber-400" />
        <p className="font-black text-gray-800">الكتاب ده مش موجود أو مش متاح ليك.</p>
        <Link href="/books" className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold">
          المكتبة
        </Link>
      </div>
    );
  }

  const page = idx === 0 ? null : book.pages[idx - 1];
  const img = idx === 0 ? book.cover_url : page?.image_url;
  const text = idx === 0 ? book.title : page?.text || '';

  const toggleRead = () => {
    if (reading) {
      stopSpeaking();
      setReading(false);
      return;
    }
    setReading(true);
    speak(idx === 0 ? `${book.title}. ${book.description}` : text, { onEnd: () => setReading(false) });
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-gradient-to-b from-amber-50 via-orange-50 to-rose-50">
      <header className="flex items-center justify-between gap-3 px-4 py-3 max-w-5xl w-full mx-auto">
        <Link href="/books" className="flex items-center gap-1.5 text-sm font-bold text-gray-700 hover:text-orange-700 min-w-0">
          <ArrowRight className="w-4 h-4 shrink-0" /> <span className="truncate">{book.title}</span>
        </Link>
        <span className="text-xs font-black text-orange-700 bg-white/80 px-3 py-1 rounded-full shrink-0">
          {idx === 0 ? 'الغلاف' : `${idx.toLocaleString('ar-EG')} / ${book.pages.length.toLocaleString('ar-EG')}`}
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-3 sm:px-6 pb-4">
        <article key={idx} className="w-full max-w-5xl bg-white rounded-[2rem] shadow-xl overflow-hidden grid md:grid-cols-2 animate-fade-in">
          <div className="aspect-square md:aspect-auto md:min-h-[28rem] bg-gradient-to-br from-amber-100 to-pink-100 flex items-center justify-center overflow-hidden">
            {img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img} alt="" className="w-full h-full object-cover" />
            ) : (
              <BookOpen className="w-14 h-14 text-amber-300" />
            )}
          </div>
          <div className="p-5 sm:p-8 flex flex-col justify-center gap-4">
            {idx === 0 ? (
              <>
                <h1 className="text-2xl sm:text-4xl font-black text-gray-900 leading-tight">{book.title}</h1>
                {book.description && <p className="text-sm sm:text-base text-gray-600 leading-relaxed">{book.description}</p>}
                {book.age_range && <p className="text-xs font-bold text-orange-700">مناسب لـ {book.age_range}</p>}
              </>
            ) : (
              <ReadAlong key={idx} text={text} />
            )}
            <button
              type="button"
              onClick={toggleRead}
              className={`self-start px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 ${reading ? 'bg-rose-500 text-white' : 'bg-orange-100 text-orange-800 hover:bg-orange-200'}`}
            >
              {reading ? <Square className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {reading ? 'إيقاف' : 'اقرالي الصفحة'}
            </button>
          </div>
        </article>
      </main>

      <nav className="flex items-center justify-between gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-5xl w-full mx-auto">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={idx === 0}
          className="px-5 py-3 rounded-2xl bg-white shadow text-sm font-black text-gray-800 flex items-center gap-1.5 disabled:opacity-40"
        >
          <ChevronRight className="w-5 h-5" /> السابق
        </button>
        <div className="hidden sm:flex gap-1 overflow-hidden" aria-hidden>
          {Array.from({ length: Math.min(total, 30) }).map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === idx ? 'w-6 bg-orange-500' : 'w-1.5 bg-orange-200'}`} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={idx >= total - 1}
          className="px-5 py-3 rounded-2xl bg-orange-600 shadow text-sm font-black text-white flex items-center gap-1.5 disabled:opacity-40"
        >
          التالي <ChevronLeft className="w-5 h-5" />
        </button>
      </nav>
    </div>
  );
}

/** جمل الصفحة (عشان الطفل يقراها جملة جملة) */
function sentencesOf(text: string): string[] {
  const parts = text
    .split(/(?<=[.!؟?،\n])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  // الجمل القصيرة جداً بنضمها للي بعدها
  const out: string[] = [];
  for (const p of parts) {
    if (out.length && out[out.length - 1].split(/\s+/).length < 3) out[out.length - 1] += ` ${p}`;
    else out.push(p);
  }
  return out.length ? out : [text];
}

/**
 * «اقرا مع سارة»: الطفل يقرا الصفحة بصوته جملة جملة، وسارة تسمعه وتشجعه.
 * لو الميزة مقفولة أو مفيش طفل، النص بيظهر عادي.
 */
function ReadAlong({ text }: { text: string }) {
  const child = AppStore.getActiveChild();
  const enabled = studentSettings().read_along && studentSettings().enabled && !!child && AppStore.isLoggedIn();
  const [on, setOn] = useState(false);
  const sentences = sentencesOf(text);
  const [cur, setCur] = useState(0);
  const [state, setState] = useState<'idle' | 'listening'>('idle');
  const [marks, setMarks] = useState<Record<number, boolean>>({});
  const [msg, setMsg] = useState('');
  const [level, setLevel] = useState(0);

  useEffect(() => () => stopListening(), []);

  const listen = async () => {
    unlockAudio();
    stopSpeaking();
    setMsg('');
    setState('listening');
    const r = await listenAndJudge(sentences[cur], { onLevel: setLevel, timeoutMs: 8000 });
    setLevel(0);
    setState('idle');
    if (r.status === 'no_ai') {
      setMsg('قراية حلوة! 👏');
      return next(true, 70);
    }
    if (r.status !== 'ok') return setMsg(r.feedback || 'مسمعتش، اقرا تاني بصوت أعلى');
    setMsg(r.feedback || (r.correct ? 'برافو! 👏' : 'قربت! جرّب تاني'));
    if (r.feedback) speak(r.feedback);
    if (r.correct) next(true, r.score);
  };

  const next = (correct: boolean, score: number) => {
    setMarks((m) => ({ ...m, [cur]: correct }));
    if (child) logPractice(child.id, [{ item: sentences[cur].slice(0, 80), correct, score }], 'read');
    if (cur + 1 < sentences.length) setCur(cur + 1);
    else if (child) {
      const ok = Object.values({ ...marks, [cur]: correct }).filter(Boolean).length;
      awardStars(child.id, 'read', Math.min(5, ok), 'قرا صفحة من كتاب');
      setMsg('خلصت الصفحة! ⭐');
    }
  };

  if (!on) {
    return (
      <>
        <p className="text-xl sm:text-2xl leading-[2.2] sm:leading-[2.3] font-bold text-gray-900 whitespace-pre-wrap">{text}</p>
        {enabled && (
          <button type="button" onClick={() => setOn(true)} className="self-start px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center gap-2 hover:bg-emerald-700">
            <Mic className="w-4 h-4" /> اقرا انت وسارة تسمعك
          </button>
        )}
      </>
    );
  }

  const finished = Object.keys(marks).length >= sentences.length;
  return (
    <div className="space-y-3">
      <div className="text-xl sm:text-2xl leading-[2.2] sm:leading-[2.3] font-bold">
        {sentences.map((x, n) => (
          <span
            key={n}
            className={`rounded-lg px-1 transition-colors ${n === cur && !finished ? 'bg-amber-100 text-gray-900 ring-2 ring-amber-300' : marks[n] === true ? 'text-emerald-700' : marks[n] === false ? 'text-amber-700' : 'text-gray-400'}`}
          >
            {x}{' '}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!finished && (
          <button
            type="button"
            onClick={listen}
            disabled={state === 'listening'}
            className={`px-5 py-3 rounded-2xl text-white font-black flex items-center gap-2 shadow ${state === 'listening' ? 'bg-rose-500 animate-pulse' : 'bg-emerald-600 hover:bg-emerald-700'}`}
          >
            <Mic className="w-5 h-5" /> {state === 'listening' ? 'بسمعك...' : 'اقرا الجملة الملوّنة'}
          </button>
        )}
        {!finished && state === 'idle' && msg && !marks[cur] && (
          <button type="button" onClick={() => next(false, 30)} className="px-4 py-3 rounded-2xl bg-white border border-gray-200 text-sm font-bold text-gray-700 flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4" /> كمّل
          </button>
        )}
        {finished && (
          <span className="px-4 py-2.5 rounded-2xl bg-emerald-50 text-emerald-700 text-sm font-black flex items-center gap-1.5">
            <Check className="w-4 h-4" /> قريت الصفحة كلها
          </span>
        )}
        {state === 'listening' && (
          <span className="flex items-end gap-1 h-7" aria-hidden>
            {[0.5, 0.8, 1, 0.8, 0.5].map((m, n) => (
              <span key={n} className="w-1.5 rounded-full bg-emerald-500 transition-[height] duration-75" style={{ height: `${Math.max(20, level * 100 * m)}%` }} />
            ))}
          </span>
        )}
      </div>
      {msg && (
        <p className="text-sm font-bold text-gray-700 bg-amber-50 rounded-xl px-3 py-2" aria-live="polite">
          {msg}
        </p>
      )}
    </div>
  );
}
