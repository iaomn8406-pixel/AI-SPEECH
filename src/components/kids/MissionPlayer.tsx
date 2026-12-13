'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, Mic, Volume2, ScanFace, Loader2, Star, ChevronLeft, RotateCcw, Check, ThumbsUp } from 'lucide-react';
import type { PracticeWord } from '@/lib/practice/words';
import { listenAndJudge, stopListening, type SayResult } from '@/lib/practice/say';
import { awardStars, cairoDay, logPractice, studentSettings, type PracticeSource, type StarSource } from '@/lib/practice/api';
import { speak, stopSpeaking, unlockAudio } from '@/lib/voice/tts';
import { AppStore } from '@/lib/store/app-store';
import MirrorView from './MirrorView';

interface Outcome {
  word: PracticeWord;
  correct: boolean;
  score: number;
  tries: number;
}

/**
 * لاعب الكلمات: الطفل يشوف الصورة، يسمع سارة، يقول الكلمة، والـ AI يقيّم.
 * بيتستخدم لمهمة اليوم و«قول وكسب». بيحفظ في سجل التدريب ويدي نجوم.
 */
export default function MissionPlayer({
  words,
  title,
  source = 'mission',
  starSource = 'mission',
  onClose,
  onFinished,
  startMirror = false,
}: {
  words: PracticeWord[];
  title: string;
  source?: PracticeSource;
  starSource?: StarSource;
  onClose: () => void;
  onFinished?: (r: { correct: number; total: number; stars: number }) => void;
  /** وضع المراية مفتوح من الأول (كل الكلمات) */
  startMirror?: boolean;
}) {
  const child = AppStore.getActiveChild();
  const cfg = studentSettings();
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<'ready' | 'listening' | 'checking' | 'result' | 'manual' | 'done'>('ready');
  const [result, setResult] = useState<SayResult | null>(null);
  const [level, setLevel] = useState(0);
  const [tries, setTries] = useState(0);
  const [mirror, setMirror] = useState(startMirror);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [starsWon, setStarsWon] = useState(0);
  const [burst, setBurst] = useState(0);
  const savedRef = useRef(false);
  const w = words[i];

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
      stopListening();
      stopSpeaking();
    };
  }, []);

  // سارة بتقول الكلمة أول ما تظهر
  useEffect(() => {
    if (phase !== 'ready' || !w) return;
    const t = setTimeout(() => speak(`قول: ${w.word}`), 350);
    return () => clearTimeout(t);
  }, [i, phase, w]);

  const record = async () => {
    if (!w) return;
    unlockAudio();
    stopSpeaking();
    setResult(null);
    setPhase('listening');
    const r = await listenAndJudge(w.word, { onLevel: setLevel });
    setLevel(0);
    if (r.status === 'no_ai') return setPhase('manual');
    if (r.status === 'silent' || r.status === 'error' || r.status === 'locked') {
      setResult(r);
      return setPhase('result');
    }
    setTries((n) => n + 1);
    setResult(r);
    setPhase('result');
    if (r.feedback) speak(r.feedback);
    if (r.correct) setBurst((b) => b + 1);
  };

  const finishWord = async (correct: boolean, score: number) => {
    if (!w || !child) return;
    const o: Outcome = { word: w, correct, score, tries: Math.max(1, tries) };
    const next = [...outcomes, o];
    setOutcomes(next);
    logPractice(child.id, [{ item: w.word, sound: w.sound, correct, score }], source);
    const stars = correct ? cfg.stars_correct : cfg.stars_try;
    if (stars) awardStars(child.id, starSource, stars, w.word).then((g) => setStarsWon((s) => s + g));
    setTries(0);
    setResult(null);
    setMirror(startMirror);
    if (i + 1 < words.length) {
      setI(i + 1);
      setPhase('ready');
    } else {
      setPhase('done');
      await saveMission(next);
    }
  };

  const saveMission = async (all: Outcome[]) => {
    if (savedRef.current || !child) return;
    savedRef.current = true;
    const correct = all.filter((o) => o.correct).length;
    const score = Math.round((correct / Math.max(1, all.length)) * 100);
    let bonus = 0;
    if (source === 'mission') {
      const sb = AppStore.supabase;
      await sb?.from('mission_days').upsert({
        child_id: child.id,
        day: cairoDay(),
        items: all.map((o) => ({ word: o.word.word, sound: o.word.sound, correct: o.correct })),
        done: all.length,
        total: words.length,
        score,
        completed_at: new Date().toISOString(),
      });
      if (cfg.mission_bonus) bonus = await awardStars(child.id, 'mission', cfg.mission_bonus, 'مهمة اليوم خلصت');
    }
    setStarsWon((s) => s + bonus);
    speak(correct === all.length ? `برافو يا ${child.name}! كله صح 🎉` : `شاطر يا ${child.name}! خلصت المهمة`);
    onFinished?.({ correct, total: all.length, stars: bonus });
  };

  const close = () => {
    stopListening();
    stopSpeaking();
    onClose();
  };

  const correctCount = outcomes.filter((o) => o.correct).length;
  const canRetry = phase === 'result' && result?.status === 'ok' && !result.correct && tries < 2;

  return (
    <div className="fixed inset-0 z-[90] bg-gradient-to-b from-sky-100 via-indigo-50 to-pink-50 flex flex-col animate-fade-in" role="dialog" aria-modal="true" aria-label={title}>
      {/* الشريط العلوي */}
      <header className="px-4 py-3 sm:px-6 flex items-center gap-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" onClick={close} aria-label="خروج" className="w-11 h-11 rounded-2xl bg-white/90 shadow flex items-center justify-center text-gray-600 shrink-0">
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-indigo-700 truncate">{title}</p>
          <div className="mt-1 h-3 rounded-full bg-white/80 overflow-hidden shadow-inner">
            <div className="h-full rounded-full bg-gradient-to-l from-emerald-400 to-teal-500 transition-[width] duration-500" style={{ width: `${((phase === 'done' ? words.length : i) / Math.max(1, words.length)) * 100}%` }} />
          </div>
        </div>
        <span className="shrink-0 px-3 py-2 rounded-2xl bg-white/90 shadow text-amber-600 font-black flex items-center gap-1 text-sm">
          <Star className="w-4 h-4 fill-amber-400 text-amber-500" /> {starsWon.toLocaleString('ar-EG')}
        </span>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 sm:px-6 flex flex-col">
        <div className="my-auto w-full flex flex-col items-center gap-4 text-center py-2">
        {phase === 'done' ? (
          <div className="max-w-sm w-full bg-white rounded-[2rem] shadow-xl p-6 sm:p-8 space-y-4 animate-pop-in">
            <div className="text-6xl">{correctCount === outcomes.length ? '🏆' : '🌟'}</div>
            <h2 className="text-2xl font-black text-gray-900">{correctCount === outcomes.length ? 'كله صح! بطل!' : 'شاطر! خلصت'}</h2>
            <p className="text-gray-600 font-bold">
              قلت {correctCount.toLocaleString('ar-EG')} من {outcomes.length.toLocaleString('ar-EG')} صح
            </p>
            <p className="text-3xl font-black text-amber-500 flex items-center justify-center gap-2">
              +{starsWon.toLocaleString('ar-EG')} <Star className="w-8 h-8 fill-amber-400 text-amber-500" />
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {outcomes.map((o) => (
                <span key={o.word.word} className={`px-2.5 py-1 rounded-full text-sm font-bold ${o.correct ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                  {o.word.emoji} {o.word.word}
                </span>
              ))}
            </div>
            <button type="button" onClick={close} className="w-full py-4 rounded-2xl bg-indigo-600 text-white text-lg font-black">
              تمام
            </button>
          </div>
        ) : w ? (
          <>
            <div key={w.word} className="relative animate-pop-in">
              <div
                className={`rounded-[2.5rem] bg-white shadow-xl flex items-center justify-center leading-none select-none transition-all ${
                  mirror ? 'w-28 h-28 sm:w-36 sm:h-36 text-[4.5rem] sm:text-[5.5rem]' : 'w-44 h-44 sm:w-56 sm:h-56 text-[6.5rem] sm:text-[8rem]'
                }`}
              >
                {w.emoji}
              </div>
              {burst > 0 && result?.correct && (
                <span key={burst} className="nutq-star-burst absolute inset-0 pointer-events-none" aria-hidden>
                  {['-90px,-90px', '90px,-80px', '-110px,30px', '110px,40px', '0px,-120px'].map((p, n) => (
                    <span key={n} className="absolute left-1/2 top-1/2 text-2xl" style={{ ['--to-x' as string]: p.split(',')[0], ['--to-y' as string]: p.split(',')[1] }}>
                      ⭐
                    </span>
                  ))}
                </span>
              )}
            </div>
            <h2 className="text-4xl sm:text-5xl font-black text-gray-900">{w.word}</h2>
            <p className="text-sm font-bold text-indigo-700">
              حرف <span className="text-xl">«{w.sound}»</span> {w.pos === 'start' ? 'في الأول' : w.pos === 'end' ? 'في الآخر' : 'في النص'}
            </p>

            {mirror && cfg.mirror && <MirrorView sound={w.sound} word={w.word} className="w-full max-w-2xl" />}

            {/* النتيجة */}
            <div className="min-h-[3.5rem] flex items-center justify-center" aria-live="polite">
              {phase === 'listening' && (
                <div className="flex items-end gap-1.5 h-12">
                  {[0.5, 0.8, 1, 0.8, 0.5].map((m, n) => (
                    <span key={n} className="w-2.5 rounded-full bg-emerald-500 transition-[height] duration-75" style={{ height: `${Math.max(18, level * 100 * m)}%` }} />
                  ))}
                </div>
              )}
              {phase === 'checking' && <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />}
              {phase === 'result' && result && (
                <p className={`text-lg font-black px-4 py-2 rounded-2xl ${result.correct ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {result.correct ? '👏 ' : ''}
                  {result.feedback || (result.correct ? 'برافو!' : 'قربت! جرّب تاني')}
                </p>
              )}
              {phase === 'manual' && <p className="text-sm font-bold text-gray-700 bg-white rounded-2xl px-4 py-2">ولي الأمر: قالها صح؟</p>}
            </div>
          </>
        ) : null}
        </div>
      </main>

      {/* الأزرار */}
      {phase !== 'done' && w && (
        <footer className="px-4 pt-2 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={() => speak(w.word)} aria-label="اسمع الكلمة" className="w-14 h-14 rounded-full bg-white shadow-lg flex items-center justify-center text-indigo-600 active:scale-95 transition-transform">
            <Volume2 className="w-6 h-6" />
          </button>

          {phase === 'manual' ? (
            <>
              <button type="button" onClick={() => finishWord(true, 80)} className="h-16 px-6 rounded-full bg-emerald-500 text-white font-black flex items-center gap-2 shadow-lg active:scale-95 transition-transform">
                <ThumbsUp className="w-6 h-6" /> صح
              </button>
              <button type="button" onClick={() => finishWord(false, 30)} className="h-16 px-6 rounded-full bg-amber-400 text-slate-900 font-black shadow-lg active:scale-95 transition-transform">
                لسه
              </button>
            </>
          ) : phase === 'result' && result?.status === 'ok' ? (
            <>
              {canRetry && (
                <button type="button" onClick={record} className="h-16 px-6 rounded-full bg-amber-400 text-slate-900 font-black flex items-center gap-2 shadow-lg active:scale-95 transition-transform">
                  <RotateCcw className="w-5 h-5" /> تاني
                </button>
              )}
              <button
                type="button"
                onClick={() => finishWord(result.correct, result.score)}
                className="h-16 px-7 rounded-full bg-indigo-600 text-white font-black flex items-center gap-2 shadow-lg active:scale-95 transition-transform"
              >
                {result.correct ? <Check className="w-6 h-6" /> : null} {i + 1 < words.length ? 'اللي بعده' : 'خلصت'} <ChevronLeft className="w-5 h-5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={record}
              disabled={phase === 'listening' || phase === 'checking'}
              className={`w-20 h-20 rounded-full text-white flex items-center justify-center shadow-xl active:scale-95 transition-transform ${phase === 'listening' ? 'bg-rose-500 animate-pulse' : 'bg-gradient-to-br from-emerald-400 to-teal-600'}`}
              aria-label="قول الكلمة"
            >
              {phase === 'listening' ? <Mic className="w-9 h-9" /> : <Mic className="w-9 h-9" />}
            </button>
          )}

          {cfg.mirror && (
            <button
              type="button"
              onClick={() => setMirror((m) => !m)}
              aria-pressed={mirror}
              aria-label="وضع المراية"
              className={`w-14 h-14 rounded-full shadow-lg flex items-center justify-center active:scale-95 transition-transform ${mirror ? 'bg-pink-500 text-white' : 'bg-white text-pink-600'}`}
            >
              <ScanFace className="w-6 h-6" />
            </button>
          )}
          {phase === 'result' && result && result.status !== 'ok' && (
            <p className="w-full text-sm font-bold text-gray-600">{result.status === 'locked' ? result.feedback : 'دوس على المايك وقول الكلمة 🎤'}</p>
          )}
        </footer>
      )}
    </div>
  );
}
