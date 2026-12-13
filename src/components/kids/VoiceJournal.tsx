'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Play, Pause, Loader2, X, TrendingUp, Lock, ChevronLeft } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { listenAndJudge, stopListening } from '@/lib/practice/say';
import { awardStars, logPractice, recentPractice, studentSettings, targetSounds } from '@/lib/practice/api';
import { WORD_BANK, findWord } from '@/lib/practice/words';
import { speak, stopSpeaking, unlockAudio } from '@/lib/voice/tts';

interface Sample {
  id: string;
  word: string;
  path: string;
  score: number | null;
  created_at: string;
}

const WEEK = 6 * 86_400_000; // بنسمح بالتسجيل الجاي بعد 6 أيام
const fmt = (d: string) => new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });

/**
 * «صوتي قبل وبعد»: الطفل بيسجل نفس الكلمات كل أسبوع، وولي الأمر بيسمع أول تسجيل جنب آخر تسجيل.
 * الملفات في باكت خاص (voice-journal) ومحدش يسمعها غير ولي الأمر والأخصائي المتابع.
 */
export default function VoiceJournal() {
  const child = AppStore.getActiveChild();
  const cfg = studentSettings();
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [recording, setRecording] = useState(false);
  const [now] = useState(() => Date.now());

  const load = useCallback(() => {
    const sb = AppStore.supabase;
    if (!sb || !child) return;
    sb.from('voice_samples')
      .select('id, word, path, score, created_at')
      .eq('child_id', child.id)
      .order('created_at', { ascending: true })
      .limit(400)
      .then(({ data }) => setSamples((data as Sample[]) || []));
  }, [child]);
  useEffect(() => load(), [load]);

  if (!child) return null;
  if (samples === null) return <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />;

  const words = [...new Set(samples.map((s) => s.word))];
  const last = samples.length ? new Date(samples[samples.length - 1].created_at).getTime() : 0;
  const nextAt = last ? last + WEEK : 0;
  const canRecord = !last || now >= nextAt;
  const daysLeft = Math.max(1, Math.ceil((nextAt - now) / 86_400_000));
  const sessions = new Set(samples.map((s) => s.created_at.slice(0, 10))).size;

  return (
    <div className="space-y-4">
      {words.length === 0 ? (
        <div className="text-center space-y-2 py-2">
          <p className="text-4xl">🎙️</p>
          <p className="font-black text-gray-900">سجّل صوت {child.name} النهارده</p>
          <p className="text-sm text-gray-600 max-w-md mx-auto">
            {cfg.journal_words.toLocaleString('ar-EG')} كلمات بس. كل أسبوع هيسجلهم تاني، وانت تسمع الفرق بنفسك بين أول يوم والنهارده.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs font-bold text-gray-500">
            {sessions.toLocaleString('ar-EG')} تسجيل • أول تسجيل {fmt(samples[0].created_at)}
          </p>
          {words.map((w) => {
            const list = samples.filter((s) => s.word === w);
            const first = list[0];
            const latest = list[list.length - 1];
            const delta = list.length > 1 && first.score != null && latest.score != null ? latest.score - first.score : null;
            const emoji = findWord(w)?.emoji || '🗣️';
            return (
              <div key={w} className="rounded-2xl border border-gray-100 bg-slate-50 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-2 sm:w-36 shrink-0">
                  <span className="text-3xl">{emoji}</span>
                  <span className="font-black text-gray-900">{w}</span>
                </div>
                <div className="flex-1 grid grid-cols-2 gap-2">
                  <Clip label={`أول مرة • ${fmt(first.created_at)}`} sample={first} />
                  {list.length > 1 ? <Clip label={`آخر مرة • ${fmt(latest.created_at)}`} sample={latest} highlight /> : <div className="rounded-xl border border-dashed border-gray-200 flex items-center justify-center text-[11px] text-gray-400 p-2">التسجيل الجاي هيظهر هنا</div>}
                </div>
                {delta != null && (
                  <span className={`shrink-0 self-start sm:self-center px-2.5 py-1 rounded-full text-xs font-black flex items-center gap-1 ${delta > 0 ? 'bg-emerald-100 text-emerald-700' : delta < 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'}`}>
                    <TrendingUp className="w-3.5 h-3.5" /> {delta > 0 ? '+' : ''}
                    {delta.toLocaleString('ar-EG')}%
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canRecord ? (
        <button type="button" onClick={() => (unlockAudio(), setRecording(true))} className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-gradient-to-l from-rose-500 to-pink-500 text-white font-black flex items-center justify-center gap-2 shadow-md">
          <Mic className="w-5 h-5" /> {words.length ? 'سجّل تسجيل الأسبوع ده' : 'ابدأ أول تسجيل'}
        </button>
      ) : (
        <p className="text-sm font-bold text-gray-500 flex items-center gap-1.5">
          <Lock className="w-4 h-4" /> التسجيل الجاي بعد {daysLeft.toLocaleString('ar-EG')} {daysLeft <= 2 ? (daysLeft === 1 ? 'يوم' : 'يومين') : 'أيام'} — عشان الفرق يبان
        </p>
      )}

      {recording && <RecordFlow words={words} onClose={() => setRecording(false)} onSaved={load} />}
    </div>
  );
}

/** تشغيل تسجيل من الباكت الخاص (رابط مؤقت) */
export function Clip({ label, sample, highlight }: { label: string; sample: Sample; highlight?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  const toggle = async () => {
    if (playing) {
      audio.current?.pause();
      return setPlaying(false);
    }
    setLoading(true);
    const { data } = (await AppStore.supabase?.storage.from('voice-journal').createSignedUrl(sample.path, 3600)) || { data: null };
    setLoading(false);
    if (!data?.signedUrl) return;
    const a = new Audio(data.signedUrl);
    audio.current = a;
    a.onended = () => setPlaying(false);
    a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  return (
    <button type="button" onClick={toggle} className={`rounded-xl px-3 py-2 flex items-center gap-2 text-right border transition-colors ${highlight ? 'bg-emerald-50 border-emerald-100 hover:bg-emerald-100' : 'bg-white border-gray-100 hover:bg-gray-50'}`}>
      <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${highlight ? 'bg-emerald-500 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
      </span>
      <span className="min-w-0">
        <span className="block text-[10px] font-bold text-gray-500 truncate">{label}</span>
        {sample.score != null && <span className="block text-sm font-black text-gray-900">{sample.score.toLocaleString('ar-EG')}%</span>}
      </span>
    </button>
  );
}

/** التسجيل نفسه: كلمة كلمة */
function RecordFlow({ words: existing, onClose, onSaved }: { words: string[]; onClose: () => void; onSaved: () => void }) {
  const child = AppStore.getActiveChild()!;
  const cfg = studentSettings();
  const [list, setList] = useState<string[] | null>(existing.length ? existing : null);
  const [i, setI] = useState(0);
  const [state, setState] = useState<'idle' | 'listening' | 'saving' | 'done'>('idle');
  const [msg, setMsg] = useState('');
  const [level, setLevel] = useState(0);

  // أول مرة: كلمات من الحروف اللي الطفل محتاج يتدرب عليها
  useEffect(() => {
    if (list) return;
    recentPractice(child.id, 200).then((rows) => {
      const sounds = targetSounds(rows);
      const picked: string[] = [];
      let k = 0;
      while (picked.length < cfg.journal_words && k < 30) {
        const s = sounds[k % sounds.length];
        const w = WORD_BANK[s]?.[Math.floor(k / sounds.length)];
        if (w && !picked.includes(w.word)) picked.push(w.word);
        k++;
      }
      setList(picked);
    });
  }, [list, child.id, cfg.journal_words]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
      stopListening();
      stopSpeaking();
    };
  }, []);

  const word = list?.[i];
  useEffect(() => {
    if (word && state === 'idle') speak(`قول: ${word}`);
  }, [word, state]);

  const record = async () => {
    if (!word) return;
    setMsg('');
    setState('listening');
    const r = await listenAndJudge(word, { onLevel: setLevel });
    setLevel(0);
    if (!r.wav) {
      setMsg(r.feedback || 'مسمعتش، جرّب تاني');
      return setState('idle');
    }
    setState('saving');
    const sb = AppStore.supabase!;
    const uid = AppStore.getProfile()?.id;
    const path = `${uid}/${child.id}/${Date.now()}-${i}.wav`;
    const up = await sb.storage.from('voice-journal').upload(path, r.wav, { contentType: 'audio/wav' });
    if (up.error) {
      setMsg('تعذر حفظ التسجيل، جرّب تاني');
      return setState('idle');
    }
    const score = r.status === 'ok' ? r.score : null;
    await sb.from('voice_samples').insert({ child_id: child.id, word, path, score, heard: r.heard?.slice(0, 200) || null });
    if (r.status === 'ok') logPractice(child.id, [{ item: word, sound: findWord(word)?.sound, correct: r.correct, score: r.score }], 'voice');
    if (i + 1 < (list?.length || 0)) {
      setI(i + 1);
      setState('idle');
    } else {
      await awardStars(child.id, 'voice', 3, 'تسجيل صوتي قبل وبعد');
      setState('done');
      speak(`برافو يا ${child.name}! اتسجل صوتك`);
      onSaved();
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-gradient-to-b from-rose-50 via-pink-50 to-amber-50 flex flex-col animate-fade-in" role="dialog" aria-modal="true" aria-label="صوتي قبل وبعد">
      <header className="px-4 py-3 flex items-center gap-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} aria-label="خروج" className="w-11 h-11 rounded-2xl bg-white/90 shadow flex items-center justify-center text-gray-600">
          <X className="w-5 h-5" />
        </button>
        <p className="font-black text-gray-900">صوتي قبل وبعد 🎙️</p>
        {list && state !== 'done' && (
          <span className="mr-auto text-sm font-black text-rose-600">
            {(i + 1).toLocaleString('ar-EG')} / {list.length.toLocaleString('ar-EG')}
          </span>
        )}
      </header>
      <main className="flex-1 flex flex-col items-center justify-center gap-5 p-4 text-center pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {!list ? (
          <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
        ) : state === 'done' ? (
          <div className="bg-white rounded-[2rem] shadow-xl p-8 max-w-sm w-full space-y-4 animate-pop-in">
            <p className="text-6xl">🎉</p>
            <h2 className="text-2xl font-black text-gray-900">اتسجل صوتك!</h2>
            <p className="text-sm text-gray-600">الأسبوع الجاي هنسجل تاني ونسمع الفرق.</p>
            <button type="button" onClick={onClose} className="w-full py-4 rounded-2xl bg-indigo-600 text-white font-black flex items-center justify-center gap-1">
              شوف المقارنة <ChevronLeft className="w-5 h-5" />
            </button>
          </div>
        ) : (
          word && (
            <>
              <div key={word} className="w-44 h-44 rounded-[2.5rem] bg-white shadow-xl flex items-center justify-center text-[6.5rem] leading-none animate-pop-in">{findWord(word)?.emoji || '🗣️'}</div>
              <h2 className="text-4xl font-black text-gray-900">{word}</h2>
              <div className="h-10 flex items-end gap-1.5" aria-hidden>
                {state === 'listening' && [0.5, 0.8, 1, 0.8, 0.5].map((m, n) => <span key={n} className="w-2.5 rounded-full bg-rose-500 transition-[height] duration-75" style={{ height: `${Math.max(18, level * 100 * m)}%` }} />)}
              </div>
              {msg && <p className="text-sm font-bold text-amber-700 bg-amber-50 rounded-2xl px-4 py-2">{msg}</p>}
              <button
                type="button"
                onClick={record}
                disabled={state !== 'idle'}
                aria-label="سجّل"
                className={`w-20 h-20 rounded-full text-white flex items-center justify-center shadow-xl active:scale-95 transition-transform disabled:opacity-80 ${state === 'listening' ? 'bg-rose-600 animate-pulse' : 'bg-gradient-to-br from-rose-400 to-pink-600'}`}
              >
                {state === 'saving' ? <Loader2 className="w-8 h-8 animate-spin" /> : <Mic className="w-9 h-9" />}
              </button>
              <p className="text-xs text-gray-500">دوس وقول الكلمة بصوت واضح</p>
            </>
          )
        )}
      </main>
    </div>
  );
}
