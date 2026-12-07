'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { MicListener, recordOneUtterance, blobToBase64 } from '@/lib/voice/mic';
import { speak, unlockAudio } from '@/lib/voice/tts';
import type { ChildPlan } from '@/types/models';
import { ClipboardList, Mic, Loader2, CheckCircle2, XCircle, ArrowLeft, ArrowRight, Sparkles, Volume2 } from 'lucide-react';

type Q = { id: string; q: string; type: 'single' | 'multi' | 'text'; options?: string[]; minAge?: number };

const QUESTIONS: Q[] = [
  { id: 'words', q: 'طفلك بيتكلم إزاي دلوقتي؟', type: 'single', options: ['لسه مبيتكلمش', 'أقل من 10 كلمات', 'من 10 لـ 50 كلمة', 'كلمات كتير بس مفردة', 'جمل قصيرة (كلمتين-3)', 'جمل كاملة'] },
  { id: 'clarity', q: 'الغريب بيفهم كلامه؟', type: 'single', options: ['تقريباً لا', 'أحياناً', 'غالباً', 'دايماً'] },
  { id: 'understanding', q: 'بينفّذ طلبات بسيطة زي "هات الكورة" أو "اقعد"؟', type: 'single', options: ['نادراً', 'أحياناً', 'دايماً', 'وبينفّذ طلبين ورا بعض'] },
  { id: 'letters', q: 'إيه الحروف اللي بيقلبها أو بينطقها غلط؟ (اختار كل اللي ينطبق)', type: 'multi', options: ['ر', 'س', 'ش', 'ص', 'ز', 'ك', 'ق', 'ج', 'ل', 'ث', 'ذ', 'خ', 'غ', 'مفيش مشكلة واضحة'] },
  { id: 'fluency', q: 'بيتهته أو بيكرر أول الكلمة؟', type: 'single', options: ['لا', 'أحياناً لما يتوتر', 'كتير'] },
  { id: 'social', q: 'التواصل البصري واللعب مع الأطفال', type: 'single', options: ['بيبص في العين ويلعب عادي', 'تواصله قليل', 'بيفضّل يلعب لوحده', 'مش بيرد لما نناديه باسمه'] },
  { id: 'attention', q: 'التركيز في نشاط واحد', type: 'single', options: ['أكتر من 10 دقايق', '5-10 دقايق', 'أقل من 5 دقايق'] },
  { id: 'hearing', q: 'السمع', type: 'single', options: ['اتعمله فحص سمع وسليم', 'متعملش فحص', 'عنده التهابات أذن متكررة', 'فيه ضعف سمع معروف'] },
  { id: 'reading', q: 'القراءة (لو في المدرسة)', type: 'single', minAge: 5, options: ['لسه مبدأش', 'يعرف الحروف', 'بيقرا كلمات بصعوبة', 'بيخلط بين الحروف المتشابهة', 'بيقرا كويس'] },
  { id: 'screen', q: 'ساعات الشاشة يومياً (موبايل/تلفزيون)', type: 'single', options: ['أقل من ساعة', '1-3 ساعات', 'أكتر من 3 ساعات'] },
  { id: 'notes', q: 'أي حاجة تانية تحب تقولها عن طفلك؟', type: 'text' },
];

// كلمات النطق: كل كلمة بتختبر حرف مختلف (الصغيرين بياخدوا أول 3 بس)
const VOICE_WORDS = ['أرنب', 'سمكة', 'شمس', 'كلب', 'جمل', 'رمّانة'];

/** مهام الطفل نفسه: يسمع ويختار الصورة الصح (فهم، وظيفة الحاجة، النفي، أول صوت في الكلمة) */
type Task = { id: string; skill: 'comprehension' | 'function' | 'negation' | 'phonology'; minAge: number; prompt: string; options: string[]; answer: string };
const TASKS: Task[] = [
  { id: 'cat', skill: 'comprehension', minAge: 1, prompt: 'فين القطة؟', options: ['🐶', '🐱', '🚗', '🍎'], answer: '🐱' },
  { id: 'ball', skill: 'comprehension', minAge: 1, prompt: 'فين الكورة؟', options: ['🍌', '🐟', '👟', '⚽'], answer: '⚽' },
  { id: 'drink', skill: 'function', minAge: 2, prompt: 'إيه اللي بنشرب فيه؟', options: ['🥛', '✏️', '🧸', '🚲'], answer: '🥛' },
  { id: 'fly', skill: 'function', minAge: 3, prompt: 'إيه اللي بيطير في السما؟', options: ['🐢', '🚌', '✈️', '🐟'], answer: '✈️' },
  { id: 'not-animal', skill: 'negation', minAge: 4, prompt: 'إيه اللي مش حيوان؟', options: ['🐶', '🐰', '🐱', '🍌'], answer: '🍌' },
  { id: 'sound-s', skill: 'phonology', minAge: 5, prompt: 'إيه اللي اسمه بيبدأ بصوت «سَ»؟', options: ['🍎', '🐟', '🚗', '⚽'], answer: '🐟' },
  { id: 'sound-sh', skill: 'phonology', minAge: 5, prompt: 'إيه اللي اسمه بيبدأ بصوت «شَ»؟', options: ['🌞', '🐱', '🍌', '✈️'], answer: '🌞' },
];

export default function AssessmentPage() {
  useStoreVersion();
  const [childId, setChildId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [voice, setVoice] = useState<Array<{ word: string; heard: string; correct: boolean; score: number }>>([]);
  const [taskIdx, setTaskIdx] = useState(0);
  const [taskResults, setTaskResults] = useState<Array<{ id: string; skill: Task['skill']; correct: boolean }>>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [recording, setRecording] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ChildPlan | null>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    setChildId(new URLSearchParams(window.location.search).get('child'));
  }, []);

  const child = AppStore.getChildren().find((c) => c.id === childId) || AppStore.getActiveChild();
  const age = child ? Math.floor((Date.now() - new Date(child.date_of_birth).getTime()) / (365.25 * 86400000)) : 5;
  const questions = useMemo(() => QUESTIONS.filter((q) => !q.minAge || age >= q.minAge), [age]);
  const tasks = useMemo(() => TASKS.filter((t) => age >= t.minAge), [age]);
  const words = age <= 3 ? VOICE_WORDS.slice(0, 3) : VOICE_WORDS;
  const total = questions.length + 2; // + مهام الطفل + الخطوة الصوتية
  const audioOk = AppStore.getAIStatus().audio && typeof window !== 'undefined' && MicListener.isSupported();

  // أول ما نوصل لمهام الطفل: السؤال الأول بيتقال بصوت
  const onTasksStep = step === questions.length;
  useEffect(() => {
    if (!onTasksStep || taskIdx !== 0 || !tasks[0]) return;
    unlockAudio();
    const t = setTimeout(() => speak(tasks[0].prompt), 350);
    return () => clearTimeout(t);
  }, [onTasksStep, taskIdx, tasks]);

  if (!child) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Link href="/parent/children/new" className="px-5 py-3 rounded-xl bg-indigo-600 text-white font-bold">
          أضف طفلك أولاً
        </Link>
      </div>
    );
  }

  const q = questions[step];
  const isTasks = step === questions.length;
  const task = tasks[taskIdx];
  const chooseTask = (opt: string) => {
    if (!task || picked) return;
    setPicked(opt);
    const correct = opt === task.answer;
    if (correct) speak('برافو!');
    setTaskResults((r) => [...r.filter((x) => x.id !== task.id), { id: task.id, skill: task.skill, correct }]);
    setTimeout(() => {
      setPicked(null);
      if (taskIdx + 1 < tasks.length) {
        setTaskIdx((i) => i + 1);
        setTimeout(() => speak(tasks[taskIdx + 1].prompt), 250);
      } else setStep((st) => st + 1);
    }, 900);
  };
  const set = (id: string, v: string | string[]) => setAnswers((a) => ({ ...a, [id]: v }));

  const recordWord = async (word: string) => {
    unlockAudio();
    setError('');
    setRecording(word);
    try {
      await new Promise<void>((r) => speak(`قول: ${word}`, { onEnd: () => r() }));
      const { wav } = await recordOneUtterance({ timeoutMs: 6000 }).promise;
      if (!wav) {
        setVoice((v) => [...v.filter((x) => x.word !== word), { word, heard: '', correct: false, score: 0 }]);
        return;
      }
      const res = await fetch('/api/ai/pronunciation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: await blobToBase64(wav), target: word, childName: child.name, childId: child.id }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'فشل');
      setVoice((v) => [...v.filter((x) => x.word !== word), { word, heard: d.heard, correct: d.correct, score: d.score }]);
    } catch {
      setError('تعذر تسجيل الصوت — تقدر تكمّل من غيره.');
    } finally {
      setRecording(null);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/ai/assessment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childId: child.id, answers, voiceResults: voice, tasks: taskResults }),
      });
      const d = await res.json();
      if (!res.ok) {
        if (res.status === 402 || res.status === 429) setLocked(true);
        throw new Error(d.error || 'فشل التقييم');
      }
      AppStore.rememberPlan(d.plan);
      AppStore.noteServerUsage('ai_assessment');
      await AppStore.hydrate(true);
      setResult(d.plan);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-3xl w-full mx-auto p-4 sm:p-6 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
            <ClipboardList className="w-6 h-6" />
          </span>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-gray-900">التقييم المبدئي لـ {child.name}</h1>
            <p className="text-xs text-gray-500">أسئلة ليك، وبعدها ألعاب قصيرة لـ {child.name}، وفي الآخر خطة 4 أسابيع على مقاسه</p>
          </div>
        </div>

        {result ? (
          <PlanResult plan={result} childName={child.name} />
        ) : (
          <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-5 sm:p-8 space-y-6">
            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-l from-indigo-500 to-pink-500 transition-all" style={{ width: `${((step + 1) / total) * 100}%` }} />
            </div>

            {q ? (
              <div key={q.id} className="space-y-4 animate-fade-in">
                <h2 className="text-lg font-black text-gray-900">{q.q}</h2>
                {q.type === 'text' ? (
                  <textarea
                    rows={4}
                    value={String(answers[q.id] || '')}
                    onChange={(e) => set(q.id, e.target.value)}
                    placeholder="مثلاً: بيحب الحيوانات، بيتعصب لما محدش يفهمه..."
                    className="w-full p-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm"
                  />
                ) : (
                  <div className={`grid gap-2 ${q.type === 'multi' ? 'grid-cols-4 sm:grid-cols-7' : 'grid-cols-1 sm:grid-cols-2'}`}>
                    {q.options!.map((o) => {
                      const val = answers[q.id];
                      const on = q.type === 'multi' ? Array.isArray(val) && val.includes(o) : val === o;
                      return (
                        <button
                          key={o}
                          type="button"
                          onClick={() => {
                            if (q.type === 'multi') {
                              const arr = Array.isArray(val) ? val : [];
                              set(q.id, on ? arr.filter((x) => x !== o) : [...arr, o]);
                            } else {
                              set(q.id, o);
                              setTimeout(() => setStep((s) => Math.min(s + 1, total - 1)), 180);
                            }
                          }}
                          className={`px-4 py-3 rounded-2xl border-2 text-sm font-bold transition-all ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-gray-200 hover:border-gray-300'}`}
                        >
                          {o}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : isTasks ? (
              <div className="space-y-4 animate-fade-in">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-gray-900">دور {child.name} 🎯</h2>
                    <p className="text-sm text-gray-600">ادّي الموبايل لـ {child.name}: هيسمع السؤال ويدوس على الصورة الصح. ماتساعدوش في الإجابة.</p>
                  </div>
                  <span className="text-xs font-black text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-full shrink-0">
                    {Math.min(taskIdx + 1, tasks.length)} / {tasks.length}
                  </span>
                </div>
                {task && (
                  <div key={task.id} className="space-y-4">
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudio();
                        speak(task.prompt);
                      }}
                      className="w-full py-4 rounded-2xl bg-indigo-50 text-indigo-800 text-xl sm:text-2xl font-black flex items-center justify-center gap-2"
                    >
                      <Volume2 className="w-6 h-6" /> {task.prompt}
                    </button>
                    <div className="grid grid-cols-2 gap-3">
                      {task.options.map((o) => {
                        const state = picked === o ? (o === task.answer ? 'ok' : 'no') : null;
                        return (
                          <button
                            key={o}
                            type="button"
                            onClick={() => chooseTask(o)}
                            aria-label={`اختيار ${o}`}
                            className={`aspect-square sm:aspect-[4/3] rounded-3xl border-4 text-6xl sm:text-7xl flex items-center justify-center transition-all active:scale-95 ${
                              state === 'ok' ? 'border-emerald-500 bg-emerald-50 scale-105' : state === 'no' ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white hover:border-indigo-300'
                            }`}
                          >
                            {o}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4 animate-fade-in">
                <h2 className="text-lg font-black text-gray-900">عينة صوتية (اختياري)</h2>
                <p className="text-sm text-gray-600">
                  خلّي {child.name} يقول الكلمات دي بصوته — هنسمع النطق ونستخدمه في التقييم.
                  {!audioOk && ' (السماع الذكي غير متاح على الجهاز ده — تقدر تتخطى الخطوة.)'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {words.map((w) => {
                    const r = voice.find((x) => x.word === w);
                    return (
                      <div key={w} className="p-4 rounded-2xl border border-gray-200 text-center space-y-2">
                        <p className="text-2xl font-black">{w}</p>
                        <button
                          type="button"
                          onClick={() => speak(w)}
                          className="text-xs font-bold text-indigo-600 inline-flex items-center gap-1"
                        >
                          <Volume2 className="w-3.5 h-3.5" /> اسمعها
                        </button>
                        <button
                          type="button"
                          disabled={!audioOk || Boolean(recording)}
                          onClick={() => recordWord(w)}
                          className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
                        >
                          {recording === w ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
                          {recording === w ? 'بسمع...' : r ? 'سجّل تاني' : 'سجّل'}
                        </button>
                        {r && (
                          <p className={`text-xs font-bold flex items-center justify-center gap-1 ${r.correct ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {r.correct ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                            {r.heard ? `«${r.heard}»` : 'مسمعناش صوت'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {error && <p className="text-xs font-bold text-rose-600">{error}</p>}

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                disabled={step === 0 || busy}
                className="px-4 py-2.5 rounded-xl bg-gray-100 text-sm font-bold flex items-center gap-1 disabled:opacity-40"
              >
                <ArrowRight className="w-4 h-4" /> السابق
              </button>
              {q || isTasks ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => s + 1)}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-1"
                >
                  {isTasks ? 'تخطي' : 'التالي'} <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <button type="button" onClick={submit} disabled={busy} className="px-6 py-3 rounded-xl bg-gradient-to-l from-indigo-600 to-pink-600 text-white text-sm font-black flex items-center gap-2 disabled:opacity-60">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {busy ? 'بنحلل ونجهز الخطة...' : 'اعمل الخطة'}
                </button>
              )}
            </div>
          </div>
        )}
      </main>
      <ApiKeyNoticeModal isOpen={locked} onClose={() => setLocked(false)} featureName="التقييم المبدئي" featureKey="ai_assessment" />
      <Footer />
      <MobileNav />
    </div>
  );
}

function PlanResult({ plan, childName }: { plan: ChildPlan; childName: string }) {
  const p = plan.plan;
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-3">
        <h2 className="font-black text-lg">نتيجة التقييم</h2>
        <p className="text-sm text-gray-700 leading-relaxed">{plan.summary}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="p-3 rounded-2xl bg-emerald-50">
            <p className="font-black text-emerald-800 mb-1">نقاط القوة</p>
            {p.strengths.map((x) => (
              <p key={x}>• {x}</p>
            ))}
          </div>
          <div className="p-3 rounded-2xl bg-amber-50">
            <p className="font-black text-amber-800 mb-1">محتاج تدريب على</p>
            {p.needs.map((x) => (
              <p key={x}>• {x}</p>
            ))}
          </div>
        </div>
        {p.red_flags.length > 0 && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-sm text-rose-900">
            <p className="font-black mb-1">مهم تعرضه على أخصائي/دكتور:</p>
            {p.red_flags.map((x) => (
              <p key={x}>• {x}</p>
            ))}
          </div>
        )}
      </div>
      <div className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 space-y-3">
        <h2 className="font-black text-lg">خطة الـ 4 أسابيع</h2>
        {p.weeks.map((w) => (
          <div key={w.week} className="p-3 rounded-2xl bg-slate-50">
            <p className="font-black text-indigo-800">
              الأسبوع {w.week}: {w.focus}
            </p>
            <p className="text-xs text-gray-600 mb-1">الهدف: {w.goal}</p>
            {w.daily_activities.map((a) => (
              <p key={a} className="text-sm">
                • {a}
              </p>
            ))}
          </div>
        ))}
      </div>
      <Link href="/parent" className="block text-center py-3 rounded-2xl bg-indigo-600 text-white font-black">
        يلا نبدأ مع {childName}
      </Link>
    </div>
  );
}
