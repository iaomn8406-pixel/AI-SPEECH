'use client';

import React, { Suspense, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import { X, Volume2, Mic, Check, Loader2, ArrowLeft, ArrowRight, ImageIcon, Trophy } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { speak, unlockAudio } from '@/lib/voice/tts';
import { MicListener, recordOneUtterance, blobToBase64 } from '@/lib/voice/mic';
import type { HomeworkItem } from '@/types/models';
import { awardStars, logPractice } from '@/lib/practice/api';
import { findWord } from '@/lib/practice/words';

/** شاشة الواجب للطفل: صورة كبيرة + تعليمات بالصوت + نطق الكلمة أو "عملتها" */
function HomeworkPlayer() {
  useStoreVersion();
  const params = useParams();
  const hw = AppStore.getHomeworkById(String(params?.id || ''));
  const [idx, setIdx] = useState(0);
  const [listening, setListening] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [finished, setFinished] = useState(false);

  if (!hw) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Link href="/parent" className="px-5 py-3 rounded-xl bg-indigo-600 text-white font-bold">
          الواجب مش موجود — رجوع
        </Link>
      </div>
    );
  }
  const child = AppStore.getChildren().find((c) => c.id === hw.child_id);
  const item = hw.items[idx];
  const canListen = AppStore.getAIStatus().audio && MicListener.isSupported();

  const markDone = async (it: HomeworkItem) => {
    const items = hw.items.map((i) => (i.id === it.id ? { ...i, done: true } : i));
    const allDone = items.every((i) => i.done);
    await AppStore.updateHomework(hw.id, { items, ...(allDone ? { status: 'done', completed_at: new Date().toISOString() } : {}) });
    if (allDone && hw.status !== 'done' && child) {
      // الواجب بيتحسب في السلسلة والنجوم
      await AppStore.addSessionResult({
        child_id: child.id,
        session_id: `homework-${hw.id}`,
        session_title_ar: `واجب: ${hw.title}`,
        score: 100,
        max_score: 100,
        accuracy_percentage: 100,
        attempts_count: items.length,
        duration_seconds: 300,
        skills_practiced: ['واجب منزلي'],
      });
      awardStars(child.id, 'session', 5, `واجب: ${hw.title}`).catch(() => undefined);
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      setFinished(true);
    } else if (idx < hw.items.length - 1) {
      setTimeout(() => {
        setIdx((i) => i + 1);
        setFeedback(null);
      }, 1200);
    }
  };

  const listen = async () => {
    unlockAudio();
    setFeedback(null);
    setListening(true);
    try {
      const { wav } = await recordOneUtterance({ timeoutMs: 7000 }).promise;
      if (!wav) return setFeedback({ ok: false, text: 'مسمعتش صوتك، قرّب من المايك وقول تاني!' });
      const res = await fetch('/api/ai/pronunciation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: await blobToBase64(wav), target: item.target_word, childName: child?.name, childId: child?.id }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error();
      setFeedback({ ok: d.correct, text: d.feedback || (d.correct ? 'برافو!' : 'قربت! جرّب تاني') });
      speak(d.feedback || (d.correct ? 'برافو عليك!' : 'قربت، جرّب تاني'));
      if (child) logPractice(child.id, [{ item: item.target_word, sound: findWord(item.target_word)?.sound, correct: Boolean(d.correct), score: Number(d.score) || null }], 'mission');
      if (d.correct) markDone(item);
    } catch {
      setFeedback({ ok: false, text: 'حصلت مشكلة، جرّب تاني.' });
    } finally {
      setListening(false);
    }
  };

  if (finished) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-amber-50 to-white flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center space-y-4 shadow-2xl animate-pop-in">
          <Trophy className="w-16 h-16 mx-auto text-amber-500" />
          <h1 className="text-2xl font-black">خلّصت الواجب يا {child?.name || 'بطل'}! 🎉</h1>
          <p className="text-sm text-gray-600">اتحسبلك في السلسلة والنجوم.</p>
          <Link href="/parent" className="inline-block px-6 py-3 rounded-2xl bg-indigo-600 text-white font-black">
            رجوع
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-50 via-amber-50/40 to-white flex flex-col p-3 sm:p-6">
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3 bg-white rounded-2xl px-4 py-3 shadow-sm">
        <Link href="/parent" aria-label="خروج" className="p-2 rounded-xl hover:bg-gray-100">
          <X className="w-5 h-5" />
        </Link>
        <p className="font-black text-sm truncate">{hw.title}</p>
        <span className="text-xs font-bold text-orange-600 shrink-0">
          {idx + 1}/{hw.items.length}
        </span>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto flex flex-col items-center justify-center gap-5 py-6 text-center">
        <div key={item.id} className="w-64 h-64 sm:w-80 sm:h-80 rounded-3xl bg-white shadow-xl border-4 border-orange-100 overflow-hidden flex items-center justify-center animate-pop-in">
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image_url} alt={item.target_word || item.instruction} className="w-full h-full object-cover" />
          ) : findWord(item.target_word) ? (
            <span className="text-[8rem] leading-none select-none">{findWord(item.target_word)!.emoji}</span>
          ) : (
            <ImageIcon className="w-16 h-16 text-orange-200" />
          )}
        </div>
        <p className="text-xl sm:text-2xl font-black text-gray-900 max-w-xl leading-relaxed">{item.instruction}</p>
        {item.target_word && <p className="text-3xl font-black text-orange-600">«{item.target_word}»</p>}
        <button type="button" onClick={() => (unlockAudio(), speak(`${item.instruction} ${item.target_word || ''}`))} className="px-5 py-2.5 rounded-2xl bg-indigo-600 text-white font-bold flex items-center gap-2">
          <Volume2 className="w-5 h-5" /> اسمع
        </button>

        {feedback && <p className={`text-sm font-black px-4 py-2 rounded-xl ${feedback.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{feedback.text}</p>}

        {item.done ? (
          <p className="text-emerald-700 font-black flex items-center gap-1">
            <Check className="w-5 h-5" /> المهمة دي خلصت
          </p>
        ) : item.type === 'say' && item.target_word && canListen ? (
          <button type="button" onClick={listen} disabled={listening} className="w-20 h-20 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-400 text-white shadow-xl flex items-center justify-center animate-pulse-soft disabled:opacity-70" aria-label="اتكلم">
            {listening ? <Loader2 className="w-8 h-8 animate-spin" /> : <Mic className="w-9 h-9" />}
          </button>
        ) : (
          <button type="button" onClick={() => markDone(item)} className="px-8 py-4 rounded-2xl bg-emerald-600 text-white text-lg font-black flex items-center gap-2 shadow-lg">
            <Check className="w-6 h-6" /> عملتها!
          </button>
        )}
      </main>

      <footer className="max-w-3xl w-full mx-auto flex justify-between">
        <button type="button" disabled={idx === 0} onClick={() => (setIdx(idx - 1), setFeedback(null))} className="px-4 py-2.5 rounded-xl bg-white shadow-sm font-bold text-sm flex items-center gap-1 disabled:opacity-40">
          <ArrowRight className="w-4 h-4" /> السابق
        </button>
        <button type="button" disabled={idx >= hw.items.length - 1} onClick={() => (setIdx(idx + 1), setFeedback(null))} className="px-4 py-2.5 rounded-xl bg-white shadow-sm font-bold text-sm flex items-center gap-1 disabled:opacity-40">
          التالي <ArrowLeft className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <HomeworkPlayer />
    </Suspense>
  );
}
