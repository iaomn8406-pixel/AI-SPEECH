'use client';

import React, { useEffect, useState } from 'react';
import { X, Volume2, Star } from 'lucide-react';
import { MINIMAL_PAIRS, WORD_BANK, ALL_SOUNDS, type PracticeWord } from '@/lib/practice/words';
import { awardStars, logPractice, studentSettings } from '@/lib/practice/api';
import { speak, stopSpeaking, unlockAudio } from '@/lib/voice/tts';
import { AppStore } from '@/lib/store/app-store';

interface Round {
  /** الكلمة اللي سارة بتقولها أو المطلوبة */
  answer: string;
  prompt: string;
  sound: string;
  options: Array<{ word: string; emoji: string }>;
}

const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);

/** «اسمع واختار»: سارة تقول كلمة من كلمتين صوتهم قريب، والطفل يختار صورتها */
function listenRounds(n: number): Round[] {
  return shuffle(MINIMAL_PAIRS)
    .concat(shuffle(MINIMAL_PAIRS))
    .slice(0, n)
    .map((p) => {
      const pick = Math.random() < 0.5 ? p.a : p.b;
      const sound = p.sounds.split(' / ')[pick === p.a ? 0 : 1];
      return { answer: pick[0], prompt: pick[0], sound, options: shuffle([p.a, p.b]).map(([word, emoji]) => ({ word, emoji })) };
    });
}

/** «صيد الصوت»: أنهي صورة بتبدأ بحرف معين؟ */
function huntRounds(n: number, sounds: string[]): Round[] {
  const rounds: Round[] = [];
  const pool = sounds.length ? sounds : ['ر', 'س', 'ش', 'ك'];
  for (let r = 0; r < n; r++) {
    const sound = pool[r % pool.length];
    const right = shuffle(WORD_BANK[sound].filter((w) => w.pos === 'start'))[0] || WORD_BANK[sound][0];
    const others = shuffle(ALL_SOUNDS.filter((s) => s !== sound))
      .slice(0, 3)
      .map((s) => shuffle(WORD_BANK[s].filter((w: PracticeWord) => w.pos === 'start' && !w.word.startsWith(sound)))[0])
      .filter(Boolean) as PracticeWord[];
    rounds.push({ answer: right.word, prompt: `أنهي صورة بتبدأ بحرف ${sound}؟`, sound, options: shuffle([right, ...others]).map((w) => ({ word: w.word, emoji: w.emoji })) });
  }
  return rounds;
}

export default function ChoiceGame({ kind, sounds = [], onClose }: { kind: 'listen' | 'hunt'; sounds?: string[]; onClose: () => void }) {
  const child = AppStore.getActiveChild();
  const cfg = studentSettings();
  const [rounds] = useState(() => (kind === 'listen' ? listenRounds(cfg.game_rounds) : huntRounds(cfg.game_rounds, sounds)));
  const [r, setR] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [stars, setStars] = useState(0);
  const [log, setLog] = useState<Array<{ item: string; sound: string; correct: boolean }>>([]);
  const done = r >= rounds.length;
  const round = rounds[r];
  const title = kind === 'listen' ? 'اسمع واختار 👂' : 'صيد الصوت 🔎';

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!round) return;
    const t = setTimeout(() => speak(kind === 'listen' ? `اختار: ${round.prompt}` : round.prompt), 400);
    return () => clearTimeout(t);
  }, [round, kind]);

  // آخر اللعبة: نحفظ ونوزّع النجوم
  useEffect(() => {
    if (!done || !child || !log.length) return;
    logPractice(child.id, log, 'game');
    const won = Math.min(20, score);
    if (won) awardStars(child.id, 'game', won, title).then(setStars);
    speak(score === rounds.length ? 'كله صح! إنت بطل 🎉' : `شاطر! جبت ${score} من ${rounds.length}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const choose = (word: string) => {
    if (picked || !round) return;
    unlockAudio();
    const ok = word === round.answer;
    setPicked(word);
    if (ok) setScore((s) => s + 1);
    setLog((l) => [...l, { item: round.answer, sound: round.sound, correct: ok }]);
    speak(ok ? 'برافو!' : `دي ${word}. الصح ${round.answer}`);
    setTimeout(() => {
      setPicked(null);
      setR((x) => x + 1);
    }, ok ? 1100 : 2000);
  };

  return (
    <div className="fixed inset-0 z-[90] bg-gradient-to-b from-violet-100 via-indigo-50 to-sky-50 flex flex-col animate-fade-in" role="dialog" aria-modal="true" aria-label={title}>
      <header className="px-4 py-3 sm:px-6 flex items-center gap-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} aria-label="خروج" className="w-11 h-11 rounded-2xl bg-white/90 shadow flex items-center justify-center text-gray-600 shrink-0">
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-violet-700">{title}</p>
          <div className="mt-1 h-3 rounded-full bg-white/80 overflow-hidden shadow-inner">
            <div className="h-full rounded-full bg-gradient-to-l from-violet-400 to-indigo-500 transition-[width] duration-500" style={{ width: `${(Math.min(r, rounds.length) / rounds.length) * 100}%` }} />
          </div>
        </div>
        <span className="shrink-0 px-3 py-2 rounded-2xl bg-white/90 shadow text-emerald-600 font-black text-sm">
          {score.toLocaleString('ar-EG')} / {rounds.length.toLocaleString('ar-EG')}
        </span>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 sm:px-6 flex flex-col">
        <div className="my-auto w-full flex flex-col items-center gap-6 text-center py-2">
        {done ? (
          <div className="max-w-sm w-full bg-white rounded-[2rem] shadow-xl p-6 sm:p-8 space-y-4 animate-pop-in">
            <div className="text-6xl">{score === rounds.length ? '🏆' : '🌟'}</div>
            <h2 className="text-2xl font-black text-gray-900">{score === rounds.length ? 'كله صح!' : 'شاطر!'}</h2>
            <p className="font-bold text-gray-600">
              جبت {score.toLocaleString('ar-EG')} من {rounds.length.toLocaleString('ar-EG')}
            </p>
            {stars > 0 && (
              <p className="text-3xl font-black text-amber-500 flex items-center justify-center gap-2">
                +{stars.toLocaleString('ar-EG')} <Star className="w-8 h-8 fill-amber-400 text-amber-500" />
              </p>
            )}
            <button type="button" onClick={onClose} className="w-full py-4 rounded-2xl bg-indigo-600 text-white text-lg font-black">
              تمام
            </button>
          </div>
        ) : (
          round && (
            <>
              <button
                type="button"
                onClick={() => speak(kind === 'listen' ? round.prompt : round.prompt)}
                className="px-5 py-3 rounded-3xl bg-white shadow-lg text-lg sm:text-xl font-black text-gray-900 flex items-center gap-2 active:scale-95 transition-transform"
              >
                <Volume2 className="w-6 h-6 text-indigo-600 shrink-0" /> {kind === 'listen' ? 'اسمع سارة واختار الصورة' : round.prompt}
              </button>
              <div className={`grid gap-3 sm:gap-4 w-full ${round.options.length > 2 ? 'grid-cols-2 max-w-md' : 'grid-cols-2 max-w-lg'}`}>
                {round.options.map((o) => {
                  const state = picked ? (o.word === round.answer ? 'right' : o.word === picked ? 'wrong' : 'dim') : 'idle';
                  return (
                    <button
                      key={o.word}
                      type="button"
                      onClick={() => choose(o.word)}
                      disabled={!!picked}
                      aria-label={kind === 'hunt' ? o.word : 'صورة'}
                      className={`aspect-square rounded-[2rem] bg-white shadow-lg flex flex-col items-center justify-center gap-1 border-4 transition-all active:scale-95 ${
                        state === 'right' ? 'border-emerald-400 scale-105' : state === 'wrong' ? 'border-rose-400 nutq-shake' : state === 'dim' ? 'border-transparent opacity-50' : 'border-transparent hover:-translate-y-1'
                      }`}
                    >
                      <span className="text-6xl sm:text-7xl leading-none select-none">{o.emoji}</span>
                      {(kind === 'hunt' || picked) && <span className="text-base sm:text-lg font-black text-gray-800">{o.word}</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )
        )}
        </div>
      </main>
    </div>
  );
}
